import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { FACTORY_PATCHES } from "../src/factory/index.js";
import { applyMacro } from "../src/engine/patch.js";
import { renderPatch } from "../src/engine/render.js";
import { ENGINE_VERSION } from "../src/engine/registry.js";
const args = process.argv.slice(2);
let out = "renders/macro-audit.json",
  duration = 4;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--help") {
    console.log(
      "Usage: node tools/audit-macros.mjs [--out file.json] [--duration seconds]\nDuration: 0.25–30 seconds per endpoint combination; default 4.",
    );
    process.exit(0);
  }
  if (args[i] === "--out" && args[i + 1]) out = args[++i];
  else if (args[i] === "--duration" && args[i + 1])
    duration = Number(args[++i]);
  else throw new Error(`Unknown or incomplete option: ${args[i]}`);
}
if (!Number.isFinite(duration) || duration < 0.25 || duration > 30)
  throw new Error("Duration must be finite and between 0.25 and 30 seconds.");
mkdirSync(dirname(out), { recursive: true });
const report = {
  generatedAt: new Date().toISOString(),
  engine: ENGINE_VERSION,
  sampleRate: 48000,
  duration,
  scope:
    "Every 0/1 endpoint combination of the four performance macros, plus defaults. Technical checks only; no listening or physical acceptance.",
  runtime: process.version,
  cpu: cpus()[0].model,
  patches: [],
  summary: {
    patches: 0,
    cases: 0,
    failures: 0,
    limitedCases: 0,
    silentCases: 0,
    highStepCases: 0,
  },
};
for (const factory of FACTORY_PATCHES) {
  const entry = {
    id: factory.metadata.id,
    name: factory.metadata.name,
    patchSHA256: createHash("sha256")
      .update(JSON.stringify(factory))
      .digest("hex"),
    cases: [],
  };
  const n = factory.macros.length;
  for (let mask = -1; mask < 1 << n; mask++) {
    let patch = structuredClone(factory);
    if (mask >= 0)
      for (let i = 0; i < n; i++)
        patch = applyMacro(patch, patch.macros[i].id, (mask >> i) & 1);
    const result = renderPatch(patch, { duration, sampleRate: 48000 }),
      a = result.analysis,
      s = result.stats;
    const silent = a.rms < 0.00005,
      finite = a.nonFinite === 0 && s.nonFinite === 0,
      runaway = s.boundedSamples > 0,
      clipping = a.clippingRatio >= 0.01,
      dc = Math.max(Math.abs(a.dc.left), Math.abs(a.dc.right));
    const failure =
      silent ||
      !finite ||
      runaway ||
      s.limitedSamples > 0 ||
      s.nodeErrors > 0 ||
      s.droppedEvents > 0 ||
      clipping ||
      dc >= 0.03;
    entry.cases.push({
      label: mask < 0 ? "default" : mask.toString(2).padStart(n, "0"),
      macros: Object.fromEntries(patch.macros.map((m) => [m.id, m.value])),
      failure,
      silent,
      finite,
      peak: a.peak,
      rms: a.rms,
      rmsDb: a.rmsDb,
      clippingRatio: a.clippingRatio,
      silenceRatio: a.silenceRatio,
      dc,
      maxSampleStep: a.maxSampleStep,
      limitedSamples: s.limitedSamples,
      boundedSamples: s.boundedSamples,
      nodeErrors: s.nodeErrors,
      droppedEvents: s.droppedEvents,
      eventCount: s.events,
    });
    report.summary.cases++;
    if (failure) report.summary.failures++;
    if (silent) report.summary.silentCases++;
    if (s.limitedSamples) report.summary.limitedCases++;
    if (a.maxSampleStep > 0.8) report.summary.highStepCases++;
  }
  entry.summary = {
    failureCases: entry.cases.filter((c) => c.failure).map((c) => c.label),
    silentCases: entry.cases.filter((c) => c.silent).map((c) => c.label),
    limitedCases: entry.cases
      .filter((c) => c.limitedSamples)
      .map((c) => c.label),
    maxPeak: Math.max(...entry.cases.map((c) => c.peak)),
    minRmsDb: Math.min(...entry.cases.map((c) => c.rmsDb)),
    maxRmsDb: Math.max(...entry.cases.map((c) => c.rmsDb)),
    maxSampleStep: Math.max(...entry.cases.map((c) => c.maxSampleStep)),
  };
  report.patches.push(entry);
  report.summary.patches++;
  console.log(JSON.stringify({ id: entry.id, ...entry.summary }));
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
}
report.findings = [
  {
    severity: report.summary.failures ? "failure" : "pass",
    subject: "Factory macro endpoints",
    detail: `${report.summary.cases} renders; ${report.summary.failures} cases fail strict finite, audible-energy, no-limiting, DC, fault, event or internal-bound checks.`,
  },
  {
    severity: "interpretation",
    subject: "Adjacent-sample changes",
    detail:
      "Large sample steps are recorded, not universally failed: intentional noise, bit reduction and high-frequency content can create large steps without a DSP fault. The retained GENESIS audit observed Weather Station altitude/pressure/particles=1, sky=0 at .895645 maximum step versus .527271 with particles=0; its deliberate four-bit/three-sample reduction had no limiting or faults.",
  },
  {
    severity: "limitation",
    subject: "Coverage",
    detail:
      "One factory seed and 48 kHz per case. Binary endpoint combinations do not establish every intermediate trajectory, other seeds, long-term behavior, physical latency or subjective musical quality. Very short requested duration can fail sparse or slow-attack instruments.",
  },
];
writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
console.log("SUMMARY", JSON.stringify(report.summary));
console.log(`Report: ${out}`);
if (report.summary.failures) process.exitCode = 1;
