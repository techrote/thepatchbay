import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { FACTORY_PATCHES } from '../src/factory/index.js';
import { validatePatch } from '../src/engine/patch.js';
import { qualifyPatch, environment } from './lab.mjs';
import { engineFingerprint } from './provenance.mjs';

const args=process.argv.slice(2),option=(key,fallback)=>args.includes(key)?args[args.indexOf(key)+1]:fallback;
const duration=Number(option('--duration','6')),out=option('--out','renders/qualification.json');
const report={mission:'PATCHBAY-GENESIS-001',generated:new Date().toISOString(),environment:environment(),source:engineFingerprint(),duration,results:[]};
for(const patch of FACTORY_PATCHES) {
  const validation=validatePatch(patch);
  if(!validation.ok){report.results.push({id:patch.metadata.id,pass:false,errors:validation.errors});console.log(`FAIL ${patch.metadata.id}: ${validation.errors.join('; ')}`);continue;}
  const result=qualifyPatch(patch,{duration});report.results.push(result);
  console.log(`${result.pass?'PASS':'FAIL'} ${result.id.padEnd(24)} peak ${result.analysis.peak.toFixed(3)} · RMS ${result.analysis.rms.toFixed(4)} · DC ${result.analysis.dc.left.toFixed(5)} · ${result.stats.events} routed events`);
}
report.pass=report.results.length>0&&report.results.every(r=>r.pass);report.patches=report.results.length;
await mkdir(dirname(resolve(out)),{recursive:true});await writeFile(out,JSON.stringify(report,null,2)+'\n');
console.log(`${report.pass?'PASS':'FAIL'} ${report.patches} patches; evidence → ${out}`);
if(!report.pass)process.exitCode=1;
