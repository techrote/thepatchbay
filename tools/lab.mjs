import { performance } from 'node:perf_hooks';
import { cpus, platform, arch } from 'node:os';
import { createHash } from 'node:crypto';
import { GraphEngine } from '../src/engine/runtime.js';
import { makeNode } from '../src/engine/patch.js';
import { renderPatch } from '../src/engine/render.js';

export const sha256=data=>createHash('sha256').update(new Uint8Array(data.buffer??data,data.byteOffset??0,data.byteLength)).digest('hex');
export const environment=()=>({node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model??'unknown',logicalCpus:cpus().length,engine:'0.1.0',note:'Hosted CPU measurements; not owner hardware or audio-device latency.'});
export function benchmarkPatch(patch,{duration=3,sampleRate=48000,blockSize=128}={}) {
  const engine=new GraphEngine(patch,{sampleRate,blockSize}),left=new Float32Array(blockSize),right=new Float32Array(blockSize);
  const warmupBlocks=Math.ceil(sampleRate/blockSize);
  for(let i=0;i<warmupBlocks;i++)engine.process(left,right);engine.reset();
  const blocks=Math.ceil(duration*sampleRate/blockSize),times=new Float64Array(blocks),start=performance.now(),cpuStart=process.cpuUsage(),memoryBefore=process.memoryUsage().heapUsed;
  for(let i=0;i<blocks;i++){const t=performance.now();engine.process(left,right);times[i]=performance.now()-t;}
  const elapsed=performance.now()-start,cpu=process.cpuUsage(cpuStart),memoryAfter=process.memoryUsage().heapUsed;times.sort();
  const at=p=>times[Math.min(blocks-1,Math.floor((blocks-1)*p))],budget=blockSize/sampleRate*1000;
  return {id:patch.metadata.id,name:patch.metadata.name,nodes:patch.nodes.length,cables:patch.connections.length,sampleRate,blockSize,secondsRendered:blocks*blockSize/sampleRate,elapsedMs:elapsed,speedVsRealtime:blocks*budget/elapsed,
    blockMs:{p50:at(.5),p95:at(.95),p99:at(.99),max:times[blocks-1]},budgetMs:budget,p99BudgetRatio:at(.99)/budget,cpuMs:(cpu.user+cpu.system)/1000,warmupSeconds:warmupBlocks*blockSize/sampleRate,heapDeltaBytes:memoryAfter-memoryBefore,stats:{...engine.stats}};
}
export function capacityPatch(lanes=1) {
  const nodes=[makeNode('clock','clock',0,0),makeNode('sequencer','seq',200,0),makeNode('chord','chord',400,0),makeNode('output','out',1200,0)];
  nodes[1].params.pattern=[0,2,4,1];nodes[1].params.gate=2;nodes[1].params.root=48;
  nodes[2].params.quality='minor7';nodes[3].params.gain=0.2/lanes;
  const connections=[{id:'clock-seq',from:{node:'clock',port:'out'},to:{node:'seq',port:'clock'},gain:1},{id:'seq-chord',from:{node:'seq',port:'out'},to:{node:'chord',port:'in'},gain:1}];
  for(let i=0;i<lanes;i++){
    const voice=makeNode('voice',`voice-${i}`,600,200*i),filter=makeNode('filter',`filter-${i}`,900,200*i);
    voice.params.wave='saw';voice.params.level=.12;voice.params.voices=8;voice.params.release=.5;voice.params.transpose=i%3*12;
    nodes.push(voice,filter);connections.push({id:`notes-${i}`,from:{node:'chord',port:'out'},to:{node:voice.id,port:'notes'},gain:1},{id:`filter-${i}`,from:{node:voice.id,port:'out'},to:{node:filter.id,port:'in'},gain:1},{id:`mix-${i}`,from:{node:filter.id,port:'out'},to:{node:'out',port:'in'},gain:1});
  }
  return {format:'patchbay',version:1,metadata:{id:`capacity-${lanes}`,name:`${lanes} polyphonic lanes`},seed:42,transport:{bpm:120,beatsPerBar:4},nodes,connections,macros:[]};
}
export function qualifyPatch(patch,{duration=6,sampleRate=48000}={}) {
  const start=performance.now(),first=renderPatch(patch,{duration,sampleRate}),second=renderPatch(patch,{duration,sampleRate});
  const reproduced=first.left.subarray(0,second.left.length),reproducedR=first.right.subarray(0,second.right.length);
  const deterministic=sha256(reproduced)===sha256(second.left)&&sha256(reproducedR)===sha256(second.right);
  const a=first.analysis,s=first.stats,checks={finite:a.nonFinite===0&&s.nonFinite===0,noNodeErrors:s.nodeErrors===0,noEventOverflow:s.droppedEvents===0,noInternalRunaway:s.boundedSamples===0,audibleEnergy:a.rms>0.00005,outputBounded:a.peak<=0.980001,dcBounded:Math.abs(a.dc.left)<0.03&&Math.abs(a.dc.right)<0.03,clippingBounded:a.clippingRatio<0.01,deterministic};
  return {id:patch.metadata.id,name:patch.metadata.name,nodes:patch.nodes.length,cables:patch.connections.length,seed:patch.seed,duration,reproducedSeconds:duration,sampleRate,pass:Object.values(checks).every(Boolean),checks,analysis:a,stats:s,sha256:{left:sha256(first.left),right:sha256(first.right),wav:sha256(first.wav())},elapsedMs:performance.now()-start};
}
