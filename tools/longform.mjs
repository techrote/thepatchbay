import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { getFactoryPatch } from '../src/factory/index.js';
import { qualifyPatch, environment } from './lab.mjs';
import { engineFingerprint } from './provenance.mjs';
const args=process.argv.slice(2),out=args.includes('--out')?args[args.indexOf('--out')+1]:'renders/longform.json';
const report={generated:new Date().toISOString(),environment:environment(),source:engineFingerprint(),scope:'Three 90-second autonomous patches, each reproduced in full. Technical evidence; no listening or physical claims.',results:[]};
for(const id of ['tidal-garden','night-transit','still-current']){const result=qualifyPatch(getFactoryPatch(id),{duration:90});report.results.push(result);console.log(`${result.pass?'PASS':'FAIL'} ${id}:90 seconds, full PCM reproduction ${result.checks.deterministic}`);}
report.pass=report.results.every(r=>r.pass);mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify(report,null,2)+'\n');if(!report.pass)process.exitCode=1;
