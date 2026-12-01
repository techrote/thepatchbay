import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {cpus} from 'node:os';
import {FACTORY_PATCHES} from '../src/factory/index.js';
import {applyMacro} from '../src/engine/patch.js';
import {renderPatch} from '../src/engine/render.js';
const report={date:'2026-12-01',engine:'0.1.0',sampleRate:48000,duration:4,scope:'Every 0/1 endpoint combination of the four performance macros, plus defaults. Technical checks only; no listening or physical acceptance.',runtime:process.version,cpu:cpus()[0].model,patches:[],summary:{patches:0,cases:0,failures:0,limitedCases:0,silentCases:0,highStepCases:0}};
for(const factory of FACTORY_PATCHES){
 const entry={id:factory.metadata.id,name:factory.metadata.name,patchSHA256:createHash('sha256').update(JSON.stringify(factory)).digest('hex'),cases:[]};
 const n=factory.macros.length;
 for(let mask=-1;mask<(1<<n);mask++){
  let patch=structuredClone(factory);
  if(mask>=0)for(let i=0;i<n;i++)patch=applyMacro(patch,patch.macros[i].id,(mask>>i)&1);
  const result=renderPatch(patch,{duration:4,sampleRate:48000}),a=result.analysis,s=result.stats;
  const silent=a.rms<.00005,finite=a.nonFinite===0&&s.nonFinite===0,runaway=s.boundedSamples>0,clipping=a.clippingRatio>=.01,dc=Math.max(Math.abs(a.dc.left),Math.abs(a.dc.right));
  const failure=!finite||runaway||s.nodeErrors>0||s.droppedEvents>0||clipping||dc>=.03;
  entry.cases.push({label:mask<0?'default':mask.toString(2).padStart(n,'0'),macros:Object.fromEntries(patch.macros.map(m=>[m.id,m.value])),failure,silent,finite,peak:a.peak,rms:a.rms,rmsDb:a.rmsDb,clippingRatio:a.clippingRatio,silenceRatio:a.silenceRatio,dc,maxSampleStep:a.maxSampleStep,limitedSamples:s.limitedSamples,boundedSamples:s.boundedSamples,nodeErrors:s.nodeErrors,droppedEvents:s.droppedEvents,eventCount:s.events});
  report.summary.cases++;if(failure)report.summary.failures++;if(silent)report.summary.silentCases++;if(s.limitedSamples)report.summary.limitedCases++;if(a.maxSampleStep>.8)report.summary.highStepCases++;
 }
 entry.summary={failureCases:entry.cases.filter(c=>c.failure).map(c=>c.label),silentCases:entry.cases.filter(c=>c.silent).map(c=>c.label),limitedCases:entry.cases.filter(c=>c.limitedSamples).map(c=>c.label),maxPeak:Math.max(...entry.cases.map(c=>c.peak)),minRmsDb:Math.min(...entry.cases.map(c=>c.rmsDb)),maxRmsDb:Math.max(...entry.cases.map(c=>c.rmsDb)),maxSampleStep:Math.max(...entry.cases.map(c=>c.maxSampleStep))};
 report.patches.push(entry);report.summary.patches++;
 console.log(JSON.stringify({id:entry.id,...entry.summary}));
 writeFileSync('docs/factory-macro-audit.json',JSON.stringify(report,null,2)+'\n');
}
console.log('SUMMARY',JSON.stringify(report.summary));
