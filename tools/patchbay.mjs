import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { FACTORY_PATCHES, getFactoryPatch } from '../src/factory/index.js';
import { normalizePatch, validatePatch, serializePatch } from '../src/engine/patch.js';
import { NODE_DEFINITIONS } from '../src/engine/registry.js';
import { renderPatch } from '../src/engine/render.js';
import { decodeWav } from '../src/engine/wav.js';
import { analyzeAudio } from '../src/engine/analysis.js';
import { benchmarkPatch, capacityPatch, environment, sha256 } from './lab.mjs';

const args=process.argv.slice(2),command=args.shift()??'help',options={},positional=[];
const known=new Set(['duration','rate','seed','out','all','seconds','block']);
for(let i=0;i<args.length;i++){const arg=args[i];if(arg.startsWith('--')){const key=arg.slice(2);if(!known.has(key))throw new Error(`Unknown option ${arg}`);if(key==='all')options.all=true;else{const value=args[++i];if(!value||value.startsWith('--'))throw new Error(`Missing value for ${arg}`);options[key]=value;}}else positional.push(arg);}
const number=(key,fallback)=>options[key]===undefined?fallback:Number(options[key]);
async function load(name){if(!name)throw new Error('Specify a factory ID or patch.json path.');const factory=FACTORY_PATCHES.find(p=>p.metadata.id===name);return factory?getFactoryPatch(name):normalizePatch(await readFile(name,'utf8'));}
async function save(path,data){await mkdir(dirname(resolve(path)),{recursive:true});await writeFile(path,data);}
const json=data=>JSON.stringify(data,null,2)+'\n';
try {
  if(command==='help'||command==='--help')console.log(`PATCHBAY — modular music laboratory\n\nnode tools/patchbay.mjs <command>\n  list                             Factory patch catalogue\n  modules                          Module/port inventory\n  inspect <id|patch.json>           Patch metadata and graph summary\n  validate <id|patch.json>          Validate a patch\n  validate --all                   Validate the entire factory library\n  export <id> --out patch.json      Save an editable patch document\n  render <id|patch.json> --duration 20 --rate 48000 --seed 42 --out renders/take.wav\n  analyze <take.wav>                Measure PCM16 or float32 mono/stereo WAV\n  benchmark [id] --seconds 3 --out results.json\n\nRender duration: 0.01–300 seconds; rate: 8000–96000 Hz. Defaults: 10 s, 48000 Hz.\nBenchmark with no ID measures 1/4/8/16 polyphonic lanes. No hardware latency claim.`);
  else if(command==='list')for(const p of FACTORY_PATCHES)console.log(`${p.metadata.id.padEnd(24)} ${p.metadata.name} · ${p.metadata.category} · ${p.transport.bpm} BPM\n  ${p.metadata.description}`);
  else if(command==='modules')console.log(json(NODE_DEFINITIONS));
  else if(command==='inspect'){const p=await load(positional[0]);console.log(json({metadata:p.metadata,seed:p.seed,transport:p.transport,nodes:p.nodes.map(n=>({id:n.id,type:n.type})),connections:p.connections.length,macros:p.macros,validation:validatePatch(p)}));}
  else if(command==='validate'){const patches=options.all?FACTORY_PATCHES:[await load(positional[0])];let bad=0;for(const p of patches){const r=validatePatch(p);if(!r.ok)bad++;console.log(`${r.ok?'PASS':'FAIL'} ${p.metadata.name}${r.errors.length?'\n  '+r.errors.join('\n  '):''}${r.warnings.length?'\n  '+r.warnings.join('\n  '):''}`);}if(bad)process.exitCode=1;else console.log(`Validated ${patches.length} patches.`);}
  else if(command==='export'){const p=await load(positional[0]),out=options.out??`${p.metadata.id}.patch.json`;await save(out,serializePatch(p));console.log(`Saved ${out}`);}
  else if(command==='render'){const p=await load(positional[0]),out=options.out??`renders/${p.metadata.id}.wav`;const r=renderPatch(p,{duration:number('duration',10),sampleRate:number('rate',48000),seed:number('seed',undefined),blockSize:number('block',128)}),wav=r.wav();await save(out,new Uint8Array(wav));await save(out+'.json',json({patch:p.metadata.id,seed:options.seed===undefined?p.seed:Number(options.seed),engine:'0.1.0',sha256:sha256(wav),analysis:r.analysis,stats:r.stats}));console.log(`Rendered ${out}\n${json(r.analysis)}SHA-256 ${sha256(wav)}`);if(r.stats.nodeErrors||r.stats.nonFinite)process.exitCode=1;}
  else if(command==='analyze'||command==='analyse'){const r=decodeWav(await readFile(positional[0]));console.log(json(analyzeAudio(r.left,r.right,r.sampleRate)));}
  else if(command==='benchmark'){const seconds=number('seconds',3);if(!Number.isFinite(seconds)||seconds<=0||seconds>60)throw new Error('Benchmark seconds must be 0–60.');const patches=positional[0]?[await load(positional[0])]:[1,4,8,16].map(capacityPatch);const report={environment:environment(),results:patches.map(p=>benchmarkPatch(p,{duration:seconds,sampleRate:number('rate',48000),blockSize:number('block',128)}))};if(options.out)await save(options.out,json(report));console.log(json(report));}
  else throw new Error(`Unknown command "${command}". Run node tools/patchbay.mjs help.`);
}catch(error){console.error(`PATCHBAY: ${error.message}`);process.exitCode=1;}
