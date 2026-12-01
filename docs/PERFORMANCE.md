# Performance laboratory

The final GENESIS cloud run processed all 20 factory patches at **15.77–47.15 times real time**.
Their worst observed 99th-percentile block time was **0.495 ms**, against a **2.667 ms** budget
for 128 frames at 48 kHz. These short tests support a useful hosted engine margin for the
factory population. They do not establish dropout-free playback: isolated factory blocks
reached **10.788 ms**, and the dense 32-lane stress case exceeded the budget at its 99th percentile.

The machine-readable evidence is [qualification/benchmark.json](qualification/benchmark.json).
All 25 cases were free of nonfinite output, internal amplitude bounding, master limiting,
node faults and event overflow. Executable source fingerprints matched before and after the run.

## Reproduce the suite

From the repository root with the documented Node version:

```sh
node tools/benchmark-suite.mjs --out renders/benchmark-suite.json
```

The retained report was generated with:

```sh
node tools/benchmark-suite.mjs --out docs/qualification/benchmark.json
```

The suite calls `benchmarkPatch` from `tools/lab.mjs` serially in one Node process. Every graph
receives one second of warmup, resets, then runs its measurement. Each factory renders three
seconds; each capacity case renders five. All use 48,000 Hz and 128-frame blocks. The optional
`--out` changes only the report destination. `--help` describes the fixed measurement protocol.

The measured loop includes graph routing, parameter preparation, DSP, event handling and
numerical safety checks. Compilation, patch validation, WAV encoding, audio analysis, GUI work,
OS audio buffers and device I/O are outside this timing. No WAV files are allocated by this
suite. A benchmark exits nonzero for numerical/runtime faults or source changes during the
run; timing values are measurements, not a portable pass/fail performance threshold.

## Environment and provenance

| Field | Recorded value |
|---|---|
| Run start | 2026-12-01T01:01:59.592Z |
| Run end | 2026-12-01T01:02:08.902Z |
| Runtime | v24.22.3 |
| Platform | linux / x64 |
| Reported processor | AMD EPYC 9V74 80-Core Processor |
| Logical processors visible to Node | 9 |
| Engine version | 0.1.0 |
| Engine source fingerprint | `4a3170faea65910af1bcd4f4be5ea0511db68cf6850495427ecb2e3ce292e3ca` |

The source fingerprint covers executable engine, DSP, composition and factory modules; the
JSON report lists their individual hashes. The render loop is serial. The count of visible
processors is environment metadata, not a claim that DSP used all of them. Other mission
agents paused their CPU-heavy renders during collection. The host was not reserved, pinned
or isolated from external workload, and JavaScript JIT/garbage collection remained active.

## Factory measurements

Times are milliseconds per 128-frame block. Average includes measured-loop overhead; p50 and
p99 describe individual engine calls. “Real-time factor” is rendered audio duration divided by
elapsed wall time, so higher is faster. These are three-second snapshots from each factory's
stored seed and defaults, following warmup and reset.

| Factory | Nodes | Average ms | p50 ms | p99 ms | Real-time factor |
|---|---:|---:|---:|---:|---:|
| Glasshouse | 8 | 0.091 | 0.073 | 0.261 | 29.43× |
| Rust Circuit | 8 | 0.060 | 0.051 | 0.188 | 44.12× |
| Clockwork Orchard | 9 | 0.084 | 0.077 | 0.157 | 31.63× |
| Basalt Engine | 10 | 0.083 | 0.070 | 0.275 | 31.98× |
| Meridian Bells | 7 | 0.086 | 0.080 | 0.177 | 30.85× |
| Driftwood | 9 | 0.066 | 0.061 | 0.128 | 40.12× |
| Magnetic Fields | 10 | 0.118 | 0.122 | 0.236 | 22.63× |
| Oxygen Ledger | 10 | 0.169 | 0.147 | 0.308 | 15.77× |
| Memory Loom | 8 | 0.101 | 0.094 | 0.201 | 26.29× |
| Folded Copper | 8 | 0.073 | 0.066 | 0.171 | 36.49× |
| Dub Cartography | 10 | 0.098 | 0.073 | 0.220 | 27.22× |
| Small Hours | 9 | 0.057 | 0.048 | 0.113 | 47.15× |
| Weather Station | 9 | 0.080 | 0.070 | 0.182 | 33.26× |
| Tidal Garden | 9 | 0.080 | 0.070 | 0.214 | 33.51× |
| Ratchet Atlas | 8 | 0.065 | 0.055 | 0.134 | 40.73× |
| Subterranean | 10 | 0.087 | 0.079 | 0.176 | 30.61× |
| Paper Moons | 6 | 0.126 | 0.072 | 0.495 | 21.23× |
| Chromatic Moss | 8 | 0.164 | 0.157 | 0.254 | 16.22× |
| Night Transit | 15 | 0.117 | 0.102 | 0.241 | 22.73× |
| Still Current | 11 | 0.119 | 0.114 | 0.209 | 22.48× |

All factory p99 values were below 19% of the nominal block budget. This is useful evidence
about typical short-run processing cost, but not about every future state of a generative
patch. Longer release tails, different seeds, more simultaneous voices or changed macros
can change cost. Paper Moons had a 10.788 ms isolated maximum; Chromatic Moss reached 4.244 ms.
The measurements did not trace the cause of those outliers, so they are not attributed to GC,
OS scheduling or DSP work without evidence.

## Capacity experiment

Each lane adds one eight-voice saw synthesizer and one state-variable filter. A common
clock/sequencer/chord chain supplies overlapping four-note chords. All lanes sum into a
level-compensated output. The sequence uses long gates and release tails, exercising voice
pools and stealing. This is a defined synthetic workload, not a universal module-count limit.

| Polyphonic lanes | Nodes | Average ms | p50 ms | p99 ms | Maximum ms | Real-time factor |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 6 | 0.050 | 0.046 | 0.117 | 1.158 | 53.02× |
| 4 | 12 | 0.162 | 0.152 | 0.292 | 0.721 | 16.48× |
| 8 | 20 | 0.317 | 0.305 | 0.523 | 0.813 | 8.40× |
| 16 | 36 | 0.632 | 0.604 | 1.015 | 3.514 | 4.22× |
| 32 | 68 | 1.506 | 1.259 | 3.245 | 100.666 | 1.77× |

Eight lanes used a 0.317 ms average and 0.523 ms p99 in this run. Sixteen lanes used 0.632 ms
average and 1.015 ms p99, leaving nominal percentile headroom, but their maximum reached
3.514 ms. Thirty-two lanes averaged 1.506 ms while reaching 3.245 ms p99 and a 100.666 ms
maximum. Their average throughput therefore hides deadline risk.

For cloud experimentation, the factory graphs and moderate eight-lane stress workload have
substantial measured margin. Sixteen lanes are a higher-load experimental case requiring
browser/device observation. Thirty-two lanes should be treated as a stress test, not a
qualified live capacity target. Graph size alone is a poor predictor: an additive or modal
voice may cost more than several simple utility nodes, and an idle voice costs less than a
sustained one.

## Interpretation and limits

A 128-frame quantum at 48 kHz represents 2.667 ms of audio. Finishing an average block faster
than that is necessary but does not guarantee meeting every deadline. Percentiles also hide
rare stalls. The report retains maxima, CPU time and heap delta to avoid presenting throughput
as complete real-time evidence. Heap delta may be negative because GC runs; it is not a memory
leak measurement. Process CPU time can differ from wall time and include runtime helper work.

The measured Node engine excludes AudioWorklet scheduling, browser UI/compositor load,
main-thread-to-worklet messages and the temporary double-engine cost of a graph crossfade.
Live graph replacement allocates/compiles a new engine and is outside the per-block suite.
No owner Ryzen/TITAN hardware, physical audio interface, hardware MIDI, latency or acoustic
performance was available. Browser numerical acceptance is recorded separately by the
optional browser harness and CI; neither source of evidence proves subjective musical quality.

The earlier targeted FM optimization is recorded in [dsp-optimization.json](dsp-optimization.json).
It preserved nine reference PCM renders while reducing repeated parameter/frequency work.
Those microbenchmarks are narrower than this final full-graph suite. Further optimization
should follow measured browser bottlenecks and owner workload, not assumed gains from adding
WASM, worker parallelism or more abstraction.
