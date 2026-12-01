import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { FACTORY_PATCHES } from '../src/factory/index.js';
import { benchmarkPatch, capacityPatch, environment } from './lab.mjs';
import { engineFingerprint } from './provenance.mjs';

const args = process.argv.slice(2);
let out = 'renders/benchmark-suite.json';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--help') {
    console.log('Usage: node tools/benchmark-suite.mjs [--out file.json]\nSerial: all factories for 3 seconds, capacity lanes 1/4/8/16/32 for 5 seconds, 48 kHz / 128 frames, 1 second warmup per graph.');
    process.exit(0);
  }
  if (args[i] === '--out' && args[i + 1]) out = args[++i];
  else throw new Error(`Unknown or incomplete option: ${args[i]}`);
}
mkdirSync(dirname(out), { recursive: true });
const report = {
  mission: 'PATCHBAY-GENESIS-001', generated: new Date().toISOString(), environment: environment(),
  source: engineFingerprint(),
  configuration: { sampleRate: 48000, blockSize: 128, warmupSeconds: 1, factorySeconds: 3, capacitySeconds: 5, serial: true, capacityLanes: [1, 4, 8, 16, 32] },
  method: 'Each graph is warmed for one second, reset, then measured serially in one Node process. Timings include compiled graph routing, DSP and safety processing; graph compilation, WAV encoding, analysis and UI are excluded. Other system activity and JavaScript GC/JIT can affect observations. No audio-device deadline guarantee.',
  factory: [], capacity: [],
};
function measure(patch, duration) {
  const result = benchmarkPatch(patch, { duration, sampleRate: 48000, blockSize: 128 });
  result.averageBlockMs = result.elapsedMs / result.stats.blocks;
  result.averageBudgetRatio = result.elapsedMs / (result.secondsRendered * 1000);
  result.runtimeFaultFree = result.stats.nonFinite === 0 && result.stats.nodeErrors === 0 && result.stats.droppedEvents === 0 && result.stats.boundedSamples === 0 && result.stats.limitedSamples === 0;
  return result;
}
function print(result) {
  console.log(`${result.id.padEnd(24)} ${result.speedVsRealtime.toFixed(2)}x real time | avg ${result.averageBlockMs.toFixed(3)} ms | p50 ${result.blockMs.p50.toFixed(3)} | p99 ${result.blockMs.p99.toFixed(3)} | max ${result.blockMs.max.toFixed(3)}`);
}
for (const patch of FACTORY_PATCHES) {
  const result = measure(patch, 3); report.factory.push(result); print(result);
  writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
}
for (const lanes of report.configuration.capacityLanes) {
  const result = measure(capacityPatch(lanes), 5); result.lanes = lanes;
  report.capacity.push(result); print(result);
  writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
}
const after = engineFingerprint();
report.sourceStable = after.sha256 === report.source.sha256;
if (!report.sourceStable) report.sourceAfter = after;
const all = [...report.factory, ...report.capacity];
report.completed = new Date().toISOString();
report.summary = {
  cases: all.length, sourceStable: report.sourceStable, runtimeFaultFree: all.every(r => r.runtimeFaultFree),
  factorySlowestRealtimeFactor: Math.min(...report.factory.map(r => r.speedVsRealtime)),
  factoryFastestRealtimeFactor: Math.max(...report.factory.map(r => r.speedVsRealtime)),
  factoryWorstP99Ms: Math.max(...report.factory.map(r => r.blockMs.p99)),
  factoryWorstSingleBlockMs: Math.max(...report.factory.map(r => r.blockMs.max)),
  capacityLargestTestedLanes: 32,
  capacityLargestObservedP99WithinBudgetLanes: Math.max(0, ...report.capacity.filter(r => r.p99BudgetRatio < 1).map(r => r.lanes)),
  note: 'Observed timing summaries are descriptive. A below-budget percentile is not a glitch-free or physical-performance acceptance claim.',
};
writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report.summary, null, 2));
console.log(`Evidence: ${out}`);
if (!report.sourceStable || !report.summary.runtimeFaultFree) process.exitCode = 1;
