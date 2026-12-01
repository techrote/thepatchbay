/** Preserve CI reports in artifacts and bounded, machine-readable log records. */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { engineFingerprint } from './provenance.mjs';
const args=process.argv.slice(2),browser=args.includes('--browser')?args[args.indexOf('--browser')+1]:null;
const git=(...args)=>spawnSync('git',args,{encoding:'utf8'}).stdout.trim();
mkdirSync('renders',{recursive:true});
const record={generated:new Date().toISOString(),sourceRevision:git('rev-parse','HEAD'),worktreeClean:git('status','--porcelain')==='',runtime:process.version,source:engineFingerprint(),workflowRun:process.env.GITHUB_RUN_ID??null,job:process.env.GITHUB_JOB??null,browser};
if(!browser&&existsSync('renders/tests.log')){
  const log=readFileSync('renders/tests.log','utf8'),number=key=>Number(log.match(new RegExp('(?:#|ℹ) '+key+' (\\d+)'))?.[1]);
  record.tests={count:number('tests'),pass:number('pass'),fail:number('fail')};
}
if(!browser&&existsSync('dist/build-manifest.json'))record.build=JSON.parse(readFileSync('dist/build-manifest.json','utf8'));
const recordPath=browser?'renders/ci-'+browser+'.json':'renders/ci-record.json';
writeFileSync(recordPath,JSON.stringify(record,null,2)+'\n');
const files=browser
  ?[recordPath,'renders/audio-'+browser+'.json','renders/product-'+browser+'.json',...(browser==='chromium'?['renders/chromium-welcome-1920.png','renders/chromium-clockwork-orchard.png','renders/chromium-sequencer.png']:[])]
  :[recordPath,'renders/qualification.json','renders/longform.json','renders/macro-audit.json','renders/benchmark.json','renders/glasshouse.wav.json','renders/rust-circuit.wav.json','renders/clockwork-orchard.wav.json'];
for(const path of files){
  if(!existsSync(path))continue;
  const data=readFileSync(path).toString('base64');
  console.log('PATCHBAY_EVIDENCE_BEGIN '+path);
  for(let i=0;i<data.length;i+=4096)console.log(data.slice(i,i+4096));
  console.log('PATCHBAY_EVIDENCE_END '+path);
}
