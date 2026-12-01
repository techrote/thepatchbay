import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyPatch, makeNode, validatePatch, normalizePatch, serializePatch, applyMacro, LIMITS } from '../src/engine/patch.js';
import { GraphEngine } from '../src/engine/runtime.js';
import { renderPatch } from '../src/engine/render.js';
import { encodeWav, decodeWav } from '../src/engine/wav.js';
import { analyzeAudio } from '../src/engine/analysis.js';
import { createRandom, midiToHz, hzToMidi } from '../src/engine/math.js';
import { getFactoryPatch, FACTORY_PATCHES } from '../src/factory/index.js';

const wire=(id,from,port,to,input,gain=1)=>({id,from:{node:from,port},to:{node:to,port:input},gain});
function tone(type='oscillator') {const p=createEmptyPatch();p.nodes.unshift(makeNode(type,'source',0,0));p.connections=[wire('audio','source','out','output','in')];if(type==='oscillator')p.nodes[0].params.wave='sine';return p;}
test('patch validation explains corrupt graphs and unsupported versions without throwing',()=>{
  for(const bad of [null,[],{}, {format:'patchbay',version:99}, {...tone(),nodes:[null]}, {...tone(),nodes:'no'}, {...tone(),connections:[null]}])assert.equal(validatePatch(bad).ok,false);
  const p=tone();p.connections.push(wire('missing','ghost','out','output','in'));assert.match(validatePatch(p).errors.join(' '),/missing module/);
  p.connections=[wire('bad','source','out','output','nonexistent')];assert.match(validatePatch(p).errors.join(' '),/cannot connect/);
  assert.throws(()=>normalizePatch('{oops'),/valid JSON/);
  assert.throws(()=>normalizePatch({...tone(),version:2}),/version/);
});
test('graph rejects zero-delay cycles and accepts explicit one-block feedback',()=>{
  const p=tone();p.nodes.push(makeNode('vca','a'),makeNode('vca','b'));
  p.connections.push(wire('ab','a','out','b','in'),wire('ba','b','out','a','in'));
  assert.match(validatePatch(p).errors.join(' '),/Zero-delay/);
  p.nodes.push(makeNode('feedback','memory'));p.connections.pop();p.connections.push(wire('bm','b','out','memory','in'),wire('ma','memory','out','a','in'));
  assert.equal(validatePatch(p).ok,true);assert.equal(renderPatch(p,{duration:.1}).stats.nonFinite,0);
});
test('node limits and type compatibility are enforced before DSP allocation',()=>{
  const p=tone();p.nodes.push(makeNode('sequencer','seq'));p.connections.push(wire('bad','source','out','seq','clock'));
  assert.equal(validatePatch(p).ok,false);
  p.connections.pop();p.nodes=Array.from({length:LIMITS.nodes+1},(_,i)=>makeNode('macro',`m${i}`));assert.match(validatePatch(p).errors.join(' '),/at most 256/);
  assert.throws(()=>new GraphEngine(tone(),{sampleRate:1}),/Sample rate/);
  assert.throws(()=>new GraphEngine(tone(),{blockSize:8192}),/Block size/);
});
test('same patch, seed and render configuration produce identical samples and WAV bytes',()=>{
  const p=tone('noise'),a=renderPatch(p,{duration:.25}),b=renderPatch(p,{duration:.25});
  assert.deepEqual(a.left,b.left);assert.deepEqual(a.right,b.right);assert.deepEqual(new Uint8Array(a.wav()),new Uint8Array(b.wav()));
  p.seed++;assert.notDeepEqual(a.left,renderPatch(p,{duration:.25}).left);
});
test('random streams survive unrelated node additions and topological input order changes',()=>{
  const p=tone('noise'),a=renderPatch(p,{duration:.25});
  p.nodes.unshift(makeNode('noise','unused'));p.nodes.reverse();
  assert.deepEqual(a.left,renderPatch(p,{duration:.25}).left);
});
test('JSON round trips preserve seeded factory audio and nullable rests',()=>{
  const p=getFactoryPatch('rust-circuit');assert.ok(p);
  const a=renderPatch(p,{duration:.5}),b=renderPatch(normalizePatch(serializePatch(p)),{duration:.5});
  assert.deepEqual(a.left,b.left);assert.deepEqual(a.right,b.right);
});
test('all current factories are valid versioned documents',()=>{
  assert.ok(FACTORY_PATCHES.length>=3);const ids=new Set();
  for(const p of FACTORY_PATCHES){const v=validatePatch(p);assert.equal(v.ok,true,`${p.metadata.id}: ${v.errors}`);assert.ok(!ids.has(p.metadata.id));ids.add(p.metadata.id);}
});
test('control voltage retains MIDI pitches above 64 and parameter cable gain uses parameter units',()=>{
  const p=tone();const lfo=makeNode('lfo','pitch');lfo.params.depth=0;lfo.params.offset=81;p.nodes.push(lfo);p.connections.push(wire('cv','pitch','out','source','pitch'));
  const a=renderPatch(p,{duration:.1});p.connections.pop();p.nodes[0].params.frequency=880;
  assert.deepEqual(a.left,renderPatch(p,{duration:.1}).left);
  p.nodes[0].params.frequency=440;lfo.params.offset=1;p.connections.push(wire('mod','pitch','out','source','$frequency',440));
  assert.deepEqual(a.left,renderPatch(p,{duration:.1}).left);
});
test('memory nodes create an explicit causal one-block delay',()=>{
  const p=createEmptyPatch(),cv=makeNode('macro','cv'),delay=makeNode('controlDelay','memory');cv.params.value=1;delay.params.gain=.5;
  p.nodes.push(cv,delay);p.connections.push(wire('cv-memory','cv','out','memory','in'));
  const e=new GraphEngine(p),l=new Float32Array(128),r=new Float32Array(128);e.process(l,r);
  assert.ok(e.byId.get('memory').outputs.out.every(v=>v===0));e.process(l,r);assert.ok(e.byId.get('memory').outputs.out.every(v=>v===.5));
});
test('runtime reset reproduces initial state and parameter edits remain bounded',()=>{
  const e=new GraphEngine(tone('noise')),l=new Float32Array(128),r=new Float32Array(128);e.process(l,r);const original=l.slice();
  e.process(l,r);e.reset();e.process(l,r);assert.deepEqual(l,original);
  e.setParam('source','level',1e9);e.process(l,r);assert.equal(e.stats.nonFinite,0);assert.ok(l.every(v=>Math.abs(v)<=.980001));
  assert.throws(()=>e.setParam('source','level',NaN),/finite/);assert.throws(()=>e.setParam('source','madeUp',1),/Unknown/);
});
test('factory macros update complete mappings without mutating the saved source',()=>{
  const p=getFactoryPatch('glasshouse'),m=p.macros[0],before=serializePatch(p),a=applyMacro(p,m.id,1);
  assert.equal(serializePatch(p),before);assert.equal(a.macros[0].value,1);
  for(const target of m.targets)assert.equal(a.nodes.find(n=>n.id===target.node).params[target.param],target.max);
});
test('WAV encoding has correct dimensions and quantization-bounded roundtrip error',()=>{
  const a=renderPatch(tone(),{duration:.05}),decoded=decodeWav(encodeWav(a.left,a.right,48000));
  assert.equal(decoded.sampleRate,48000);assert.equal(decoded.left.length,2400);
  for(let i=0;i<a.left.length;i++)assert.ok(Math.abs(decoded.left[i]-a.left[i])<.00006);
  assert.throws(()=>decodeWav(new Uint8Array(10)),/RIFF/);
  const bytes=new Uint8Array(a.wav());assert.throws(()=>decodeWav(bytes.slice(0,bytes.length-2)),/Truncated/);
});
test('analysis identifies a known sinusoid and reports silence honestly',()=>{
  const sampleRate=48000,l=new Float32Array(sampleRate),r=new Float32Array(sampleRate);
  for(let i=0;i<l.length;i++)l[i]=r[i]=.4*Math.sin(2*Math.PI*440*i/sampleRate);
  const a=analyzeAudio(l,r,sampleRate);assert.ok(Math.abs(a.rms-.4/Math.sqrt(2))<1e-5);assert.ok(Math.abs(a.spectralCentroid-440)<2);assert.ok(Math.abs(a.stereoCorrelation-1)<1e-6);assert.equal(a.nonFinite,0);
  l.fill(0);r.fill(0);const s=analyzeAudio(l,r,sampleRate);assert.equal(s.silenceRatio,1);assert.equal(s.rms,0);assert.equal(s.spectralCentroid,0);
});
test('sample rate pitch conversion and seeded random distribution have coherent units',()=>{
  assert.equal(midiToHz(69),440);assert.ok(Math.abs(hzToMidi(midiToHz(60.123))-60.123)<1e-10);
  const random=createRandom(42);let sum=0;for(let i=0;i<10000;i++){const x=random();assert.ok(x>=0&&x<1);sum+=x;}assert.ok(Math.abs(sum/10000-.5)<.02);
});
