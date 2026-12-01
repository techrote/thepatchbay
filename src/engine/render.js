import { GraphEngine } from './runtime.js';
import { normalizePatch } from './patch.js';
import { analyzeAudio } from './analysis.js';
import { encodeWav } from './wav.js';

export function renderPatch(document,{duration=10,sampleRate=48000,seed,blockSize=128,analyze=true}={}) {
  if(!Number.isFinite(duration)||duration<0.01||duration>300)throw new Error('Render duration must be 0.01–300 seconds.');
  if(duration*sampleRate>28_800_000)throw new Error('Render exceeds the 28.8 million frame memory limit.');
  const patch=normalizePatch(document);if(seed!==undefined)patch.seed=seed;
  const engine=new GraphEngine(patch,{sampleRate,blockSize});
  const frames=Math.round(duration*sampleRate),left=new Float32Array(frames),right=new Float32Array(frames);
  const l=new Float32Array(blockSize),r=new Float32Array(blockSize);
  for(let offset=0;offset<frames;offset+=blockSize){const length=Math.min(blockSize,frames-offset);engine.process(length===blockSize?l:l.subarray(0,length),length===blockSize?r:r.subarray(0,length));left.set(l.subarray(0,length),offset);right.set(r.subarray(0,length),offset);}
  const analysis=analyze?analyzeAudio(left,right,sampleRate):null;
  return {left,right,sampleRate,analysis,stats:{...engine.stats},wav:()=>encodeWav(left,right,sampleRate)};
}
