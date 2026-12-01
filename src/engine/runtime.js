import { createDSPNode } from '../audio/dsp.js';
import { createCompositionNode } from '../composition/nodes.js';
import { getDefinition, isHistoryNode, ENGINE_VERSION } from './registry.js';
import { normalizePatch, LIMITS } from './patch.js';
import { clamp, param, createRandom, seedForNode } from './math.js';

const eventDomain = domain => domain === 'event' || domain === 'trigger';
const eventOrder = (a,b) => a.offset - b.offset;
function memoryProcessor(blockSize) {
  const memory = new Float32Array(blockSize);
  return {
    process(inputs, outputs, params, ctx) {
      for (let i=0; i<ctx.length; i++) outputs.out[i] = memory[i] * param(params,'gain',i);
    },
    capture(inputs, length) {
      if (inputs.in) { for (let i=0; i<length; i++) memory[i] = inputs.in[i]; }
      else memory.fill(0);
    },
  };
}

/** Deterministic, precompiled block graph shared by Node and AudioWorklet. */
export class GraphEngine {
  constructor(document, { sampleRate = 48000, blockSize = 128 } = {}) {
    if (!Number.isInteger(sampleRate) || sampleRate < 8000 || sampleRate > 96000) throw new Error('Sample rate must be an integer from 8000 to 96000 Hz.');
    if (!Number.isInteger(blockSize) || blockSize < 16 || blockSize > 2048) throw new Error('Block size must be an integer from 16 to 2048 frames.');
    this.patch = normalizePatch(document);
    this.sampleRate = sampleRate; this.blockSize = blockSize; this.version = ENGINE_VERSION;
    this.bpm = this.patch.transport.bpm;
    this.frame = 0;
    this.stats = { blocks:0, frames:0, events:0, droppedEvents:0, nonFinite:0, limitedSamples:0, boundedSamples:0, nodeErrors:0, lastError:null, peak:0, rms:0 };
    this.ctx = { frame:0, length:blockSize, sampleRate, bpm:this.bpm, beatsPerBar:this.patch.transport.beatsPerBar, playing:true };
    this.smoothing = Math.exp(-1/(0.008*sampleRate));
    this.dcPole = Math.exp(-2*Math.PI*8/sampleRate);
    this.dc = new Float64Array(4);
    this.compile();
  }

  compile() {
    const env = { sampleRate:this.sampleRate, blockSize:this.blockSize };
    this.records = this.patch.nodes.map(node => {
      const def = getDefinition(node.type), seed = seedForNode(this.patch.seed,node.id);
      const localEnv = { ...env, seed, id:node.id, random:createRandom(seed) };
      const processor = isHistoryNode(node.type) ? memoryProcessor(this.blockSize) :
        createDSPNode(node.type,node.params,localEnv) ?? createCompositionNode(node.type,node.params,localEnv);
      if (!processor) throw new Error(`No processor for ${node.type}`);
      const outputs = Object.fromEntries(Object.entries(def.outputs).map(([port,domain]) =>
        [port,eventDomain(domain) ? [] : new Float32Array(this.blockSize)]));
      const inputs = Object.fromEntries(Object.keys(def.inputs).map(port => [port,null]));
      const parameters = { ...node.params };
      const numeric = Object.entries(def.params).filter(([,p])=>typeof p.default==='number').map(([name,p])=>({
        name, definition:p, current:node.params[name], target:node.params[name],
        routes:[], buffer:new Float32Array(this.blockSize),
      }));
      return { id:node.id, node, def, processor, outputs, inputs, parameters, numeric, groups:[], history:isHistoryNode(node.type),
        outputEntries:Object.entries(def.outputs).map(([port,domain])=>({port,domain,buffer:outputs[port]})), failed:false };
    });
    this.byId = new Map(this.records.map(record=>[record.id,record]));
    const degree = new Map(this.records.map(r=>[r.id,0])), adjacency = new Map(this.records.map(r=>[r.id,[]]));
    for (const c of this.patch.connections) {
      const source = this.byId.get(c.from.node), target = this.byId.get(c.to.node);
      const route = { buffer:source.outputs[c.from.port], gain:c.gain ?? 1 };
      if (c.to.port.startsWith('$')) {
        target.numeric.find(p=>p.name===c.to.port.slice(1)).routes.push(route);
      } else {
        let group = target.groups.find(g=>g.port===c.to.port);
        if (!group) { group = {port:c.to.port,domain:target.def.inputs[c.to.port],routes:[]}; target.groups.push(group); }
        group.routes.push(route);
      }
      if (!target.history) { degree.set(target.id,degree.get(target.id)+1); adjacency.get(source.id).push(target.id); }
    }
    for (const record of this.records) {
      for (const group of record.groups) {
        group.direct = group.routes.length === 1 && group.routes[0].gain === 1;
        group.buffer = group.direct ? group.routes[0].buffer : eventDomain(group.domain) ? [] : new Float32Array(this.blockSize);
        record.inputs[group.port] = group.buffer;
      }
    }
    const ready = this.records.filter(r=>degree.get(r.id)===0);
    this.order = [];
    for (let i=0;i<ready.length;i++) {
      const record = ready[i]; this.order.push(record);
      for (const id of adjacency.get(record.id)) { degree.set(id,degree.get(id)-1); if(degree.get(id)===0)ready.push(this.byId.get(id)); }
    }
    if (this.order.length !== this.records.length) throw new Error('Graph contains an unschedulable cycle.');
    this.history = this.records.filter(r=>r.history);
    this.sinks = this.records.filter(r=>r.node.type==='output');
  }

  setParam(nodeId, name, value) {
    const record = this.byId.get(nodeId), definition = record&&Object.hasOwn(record.def.params,name)?record.def.params[name]:undefined;
    if (!record || !definition) throw new Error(`Unknown parameter ${nodeId}.${name}.`);
    if (typeof definition.default === 'number') {
      if (!Number.isFinite(value)) throw new Error('Parameter value must be finite.');
      value = clamp(value, definition.min ?? -Infinity, definition.max ?? Infinity);
      if (definition.integer) value = Math.round(value);
      const entry = record.numeric.find(p=>p.name===name); entry.target = value;
      if (definition.modulatable === false || definition.integer) entry.current = value;
    } else {
      if (definition.type === 'enum' && !definition.values.includes(value)) throw new Error(`Invalid ${name}.`);
      if (Array.isArray(definition.default) && (!Array.isArray(value) || value.length > 256 || value.some(v=>!(v===null&&definition.allowNull)&&!Number.isFinite(v)))) throw new Error(`Invalid array ${name}.`);
      if (!Array.isArray(definition.default) && (typeof value !== typeof definition.default || (typeof value==='string'&&value.length>4096))) throw new Error(`Invalid ${name}.`);
      record.parameters[name] = value;
    }
    record.node.params[name] = value;
  }
  setBpm(bpm) {
    if (!Number.isFinite(bpm) || bpm < 20 || bpm > 300) throw new Error('Tempo must be 20–300 BPM.');
    this.bpm = bpm; this.patch.transport.bpm = bpm;
  }
  reset() {
    this.frame=0; this.dc.fill(0);
    for (const key of Object.keys(this.stats)) this.stats[key] = key==='lastError' ? null : 0;
    this.compile();
  }
  mixInputs(record,length) {
    for (const g of record.groups) {
      if (g.direct) continue;
      if (eventDomain(g.domain)) {
        g.buffer.length=0;
        for (const route of g.routes) for (const event of route.buffer) {
          if (g.buffer.length < LIMITS.events) g.buffer.push(event); else this.stats.droppedEvents++;
        }
        g.buffer.sort(eventOrder);
      } else {
        g.buffer.fill(0,0,length);
        for (const route of g.routes) for (let i=0;i<length;i++) g.buffer[i] += route.buffer[i]*route.gain;
        const bound=g.domain==='control'?1e6:64;
        for(let i=0;i<length;i++){
          const value=g.buffer[i];
          if(!Number.isFinite(value)){g.buffer[i]=0;this.stats.nonFinite++;}
          else if(Math.abs(value)>bound){g.buffer[i]=clamp(value,-bound,bound);this.stats.boundedSamples++;}
        }
      }
    }
  }
  prepareParameters(record,length) {
    for (const p of record.numeric) {
      if (!p.routes.length && Math.abs(p.current-p.target)<1e-7) { p.current=p.target; record.parameters[p.name]=p.target; continue; }
      const min=p.definition.min ?? -1e9, max=p.definition.max ?? 1e9;
      for(let i=0;i<length;i++) {
        p.current = p.target + this.smoothing*(p.current-p.target);
        let value=p.current;
        for(const route of p.routes)value += route.buffer[i]*route.gain;
        p.buffer[i]=p.definition.integer ? Math.round(clamp(value,min,max)) : clamp(value,min,max);
      }
      record.parameters[p.name]=p.buffer;
    }
  }
  sanitize(record,length) {
    for(const output of record.outputEntries) {
      const buffer=output.buffer;
      if(eventDomain(output.domain)) {
        if(buffer.length>LIMITS.events) {this.stats.droppedEvents+=buffer.length-LIMITS.events;buffer.length=LIMITS.events;}
        let kept=0;
        for(let i=0;i<buffer.length;i++) {
          const e=buffer[i];
          if (!e || !Number.isInteger(e.offset) || e.offset<0 || e.offset>=length ||
            (output.domain==='event' && (!Number.isFinite(e.note) || e.note < -128 || e.note > 256 || !Number.isFinite(e.velocity) || e.velocity<0 || e.velocity>1 || !Number.isFinite(e.duration) || e.duration<=0 || e.duration>120))) {this.stats.droppedEvents++;continue;}
          buffer[kept++]=e;
        }
        buffer.length=kept; buffer.sort(eventOrder); this.stats.events+=kept;
      } else {
        const bound=output.domain==='control'?1e6:64;
        for(let i=0;i<length;i++) {
          const value=buffer[i];
          if(!Number.isFinite(value)){buffer[i]=0;this.stats.nonFinite++;}
          else if(value>bound || value < -bound){buffer[i]=clamp(value,-bound,bound);this.stats.boundedSamples++;}
          else if(Math.abs(value)<1e-25)buffer[i]=0;
        }
      }
    }
  }
  process(left,right) {
    const length=left.length;
    if(length!==right.length || length>this.blockSize || length<1)throw new Error('Output buffers must have equal positive lengths no greater than blockSize.');
    const ctx=this.ctx;ctx.frame=this.frame;ctx.length=length;ctx.bpm=this.bpm;
    for(const record of this.order) {
      for(const output of record.outputEntries) {if(eventDomain(output.domain))output.buffer.length=0;else output.buffer.fill(0,0,length);}
      if(record.failed)continue;
      this.mixInputs(record,length);this.prepareParameters(record,length);
      try {record.processor.process(record.inputs,record.outputs,record.parameters,ctx);}
      catch(error) {
        record.failed=true;this.stats.nodeErrors++;this.stats.lastError=`${record.id}: ${error.message}`;
        for(const output of record.outputEntries){if(eventDomain(output.domain))output.buffer.length=0;else output.buffer.fill(0,0,length);}
      }
      this.sanitize(record,length);
    }
    // Capture history only after the complete current graph has rendered.
    for(const record of this.history){this.mixInputs(record,length);record.processor.capture(record.inputs,length);}
    let sum=0,peak=0;
    for(let i=0;i<length;i++) {
      let l=0,r=0;
      for(const sink of this.sinks){l+=sink.outputs.left?.[i]??sink.outputs.out?.[i]??0;r+=sink.outputs.right?.[i]??sink.outputs.out?.[i]??0;}
      let dl=l-this.dc[0]+this.dcPole*this.dc[1],dr=r-this.dc[2]+this.dcPole*this.dc[3];
      this.dc[0]=l;this.dc[1]=Math.abs(dl)<1e-25?0:dl;this.dc[2]=r;this.dc[3]=Math.abs(dr)<1e-25?0:dr;
      if(!Number.isFinite(dl)||!Number.isFinite(dr)){dl=0;dr=0;this.dc.fill(0);this.stats.nonFinite++;}
      if(Math.abs(dl)>0.98 || Math.abs(dr)>0.98)this.stats.limitedSamples++;
      left[i]=clamp(dl,-0.98,0.98);right[i]=clamp(dr,-0.98,0.98);
      peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));sum+=(left[i]**2+right[i]**2)*0.5;
    }
    this.frame+=length;this.stats.frames=this.frame;this.stats.blocks++;this.stats.peak=peak;this.stats.rms=Math.sqrt(sum/length);
    return this.stats;
  }
}
