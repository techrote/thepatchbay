# Performance laboratory

The complete final-source CI benchmark processed all 20 factories at **25.10–85.71 times real
time**. Its worst factory p99 was **0.480 ms** and largest factory block **0.940 ms**, below
the **2.667 ms** nominal budget for 128 frames at 48 kHz. All 25 factory/capacity cases were
numerically sound and source-stable; even the 32-lane case remained below budget in this run.

Earlier local measurements were materially less consistent. One local factory run reached
**4.612 ms p99** and **71.601 ms maximum**, and a repeat exceeded the budget at p99 for several
capacity cases. Those observations remain part of the evidence. A favorable CI snapshot does
not establish dropout-free playback on another host, browser or physical device.

The primary complete report is [qualification/benchmark.json](qualification/benchmark.json),
from [extended CI run 46554335885](https://github.com/techrote/thepatchbay/actions/runs/46554335885).
The [initial local report](qualification/benchmark-initial.json) is also preserved in full.
The [repeat local summary](qualification/benchmark-repeat-summary.json) and
[final local summary](qualification/benchmark-local-final-summary.json) are explicitly **partial
transcript summaries**. Their completed-run scalars were captured before the local execution
environment failed; the original later local JSON files were lost. No raw report arrays have
been reconstructed to fill that gap.

## Reproduce the suite

From the repository root with Node.js 22 or newer:

```sh
node tools/benchmark-suite.mjs --out renders/benchmark-suite.json
```

The accepted CI command was:

```sh
node tools/benchmark-suite.mjs --out renders/benchmark.json
```

The optional `--out` changes only the report destination. `--help` describes the fixed protocol.
The suite calls `benchmarkPatch` from `tools/lab.mjs` serially in one Node process. Every graph
receives one second of warmup, resets, then runs its measurement. Each factory renders three
seconds; each capacity case renders five. All use 48,000 Hz and 128-frame blocks.

The measured loop includes graph routing, parameter preparation, DSP, event handling and
numerical safety checks. Compilation, patch validation, WAV encoding, analysis, GUI work,
OS audio buffers and device I/O are outside this timing. No WAV files are allocated by the
suite. Its exit status checks numerical/runtime faults and source changes; timing values remain
measurements rather than a portable pass/fail performance threshold.

## Accepted CI environment and provenance

| Field | Recorded value |
| --- | --- |
| Workflow run | [46554335885](https://github.com/techrote/thepatchbay/actions/runs/46554335885) |
| Run start | 2026-12-01T01:35:31.579Z |
| Run end | 2026-12-01T01:35:37.229Z |
| Runtime | v22.23.5 |
| Platform | linux / x64 |
| Reported processor | AMD EPYC 9V45 96-Core Processor |
| Logical processors visible to Node | 4 |
| Engine version | 0.1.0 |
| Checked-out revision | `88b0c78926b442d82e02f99f68ada56196665561` |
| Engine source fingerprint | `7ced6c90f653a8db3ec45013bd73c20d2a68a1d6d41387d11ab27043e9d49dbe` |
| Worktree at acceptance | Clean; build manifest records the same source revision |

Revision `88b0c78926b442d82e02f99f68ada56196665561` adds extended qualification to the accepted application
from `dbd6336012667921a189d7782eb37e28d80641f9`; its application source is unchanged.
The fingerprint covers executable engine, DSP, composition and factory modules. Complete reports
list per-file hashes; later local partial summaries retain only the captured aggregate fingerprint.
Browser host/UI code is outside this fingerprint and outside the measured loop.

DSP processing was serial. The visible processor count is metadata, not a claim that DSP used
all processors. The earlier local host reported an AMD EPYC 9V74 and Node v24.22.3 with nine
visible logical CPUs. The CI runner reported an EPYC 9V45 and Node v22.23.5 with four. These are
different environments, and neither run isolates the effects of CPU, runtime, JIT, GC or other
workload. Individual stalls and between-run differences have no proven causal attribution.

## All completed measurements

Times below are milliseconds. The last column is the largest tested lane count whose p99 was
below 2.667 ms in that particular run. Every completed run reported 25 runtime-fault-free cases
and stable measured source; timing overruns are assessed separately.

| Evidence | Environment | Factory throughput | Worst factory p99 | Worst factory block | Largest below-budget p99 lane case |
| --- | --- | ---: | ---: | ---: | ---: |
| [Initial local — full JSON](qualification/benchmark-initial.json) | 9V74 / Node 24 | 15.77–47.15× | 0.495 | 10.788 | 16 |
| [Repeat local — partial summary](qualification/benchmark-repeat-summary.json) | 9V74 / Node 24 | 5.39–45.61× | 4.534 | 35.607 | 4 |
| [Final local — partial summary](qualification/benchmark-local-final-summary.json) | 9V74 / Node 24 | 8.94–50.42× | 4.612 | 71.601 | 16 |
| [Extended CI — full JSON](qualification/benchmark.json) | 9V45 / Node 22 | 25.10–85.71× | 0.480 | 0.940 | 32 |

The initial local factory p99 values were below budget, although isolated blocks exceeded it.
The local repeat crossed the p99 budget for Glasshouse (4.534 ms) and Tidal Garden (3.058 ms).
The final local run crossed it for Ratchet Atlas (4.612 ms). The accepted CI run stayed below
the nominal budget for all measured factory blocks. These remain distinct observations; the
later successful run does not invalidate the earlier overrun evidence.

The local snapshots also differ in source identity, including a 256-step schema-boundary repair
and layout-only changes. They were not a controlled performance experiment. The reports support
environment-dependent variability and further profiling; they do not identify a cause or prove
a speedup from any particular source change.

## Final CI factory measurements

Times are milliseconds per 128-frame block. Average includes measured-loop overhead; p50 and
p99 describe individual engine calls. Real-time factor is rendered duration divided by elapsed
wall time, so higher is faster. These are three-second snapshots from each stored seed and
defaults, following warmup and reset.

| Factory | Nodes | Average ms | p50 ms | p99 ms | Maximum ms | Real-time factor |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Glasshouse | 8 | 0.067 | 0.052 | 0.480 | 0.940 | 39.69× |
| Rust Circuit | 8 | 0.045 | 0.036 | 0.126 | 0.399 | 59.43× |
| Clockwork Orchard | 9 | 0.055 | 0.054 | 0.081 | 0.185 | 48.21× |
| Basalt Engine | 10 | 0.060 | 0.050 | 0.339 | 0.477 | 44.67× |
| Meridian Bells | 7 | 0.058 | 0.057 | 0.092 | 0.140 | 46.32× |
| Driftwood | 9 | 0.044 | 0.043 | 0.076 | 0.176 | 60.81× |
| Magnetic Fields | 10 | 0.080 | 0.086 | 0.153 | 0.248 | 33.28× |
| Oxygen Ledger | 10 | 0.106 | 0.100 | 0.271 | 0.727 | 25.10× |
| Memory Loom | 8 | 0.070 | 0.066 | 0.122 | 0.252 | 38.17× |
| Folded Copper | 8 | 0.046 | 0.043 | 0.083 | 0.206 | 57.77× |
| Dub Cartography | 10 | 0.055 | 0.047 | 0.083 | 0.206 | 48.73× |
| Small Hours | 9 | 0.031 | 0.031 | 0.042 | 0.148 | 85.71× |
| Weather Station | 9 | 0.053 | 0.051 | 0.099 | 0.195 | 50.20× |
| Tidal Garden | 9 | 0.048 | 0.047 | 0.128 | 0.322 | 55.34× |
| Ratchet Atlas | 8 | 0.041 | 0.036 | 0.179 | 0.267 | 64.75× |
| Subterranean | 10 | 0.055 | 0.055 | 0.083 | 0.130 | 48.86× |
| Paper Moons | 6 | 0.050 | 0.051 | 0.069 | 0.165 | 53.42× |
| Chromatic Moss | 8 | 0.089 | 0.089 | 0.122 | 0.289 | 29.96× |
| Night Transit | 15 | 0.070 | 0.069 | 0.114 | 0.206 | 37.85× |
| Still Current | 11 | 0.087 | 0.085 | 0.139 | 0.181 | 30.64× |

Glasshouse produced the largest observed CI factory p99 (0.480 ms) and maximum (0.940 ms).
Oxygen Ledger had the lowest throughput at 25.10×. Neither ranking is a universal module-cost
ordering: voice density, envelopes, seeds and later compositional states can change the work.

The earlier final local Ratchet Atlas median was 0.084 ms while p99 reached 4.612 ms and maximum
71.601 ms. Glasshouse's local maximum reached 20.449 ms despite a 0.489 ms p99. Those captured
values show why averages and a single favorable run are insufficient for real-time acceptance.

## Capacity experiment

Each lane adds one eight-voice saw synthesizer and one state-variable filter. A shared
clock/sequencer/chord chain supplies overlapping four-note chords. Lanes sum into a
level-compensated output. Long gates and release tails exercise voice pools and stealing.
This is a defined synthetic workload rather than a universal module-count limit.

| Polyphonic lanes | Nodes | Average ms | p50 ms | p99 ms | Maximum ms | Real-time factor |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 0.033 | 0.030 | 0.074 | 0.147 | 81.25× |
| 4 | 12 | 0.110 | 0.104 | 0.171 | 0.248 | 24.31× |
| 8 | 20 | 0.212 | 0.202 | 0.286 | 0.488 | 12.60× |
| 16 | 36 | 0.433 | 0.407 | 0.792 | 1.420 | 6.16× |
| 32 | 68 | 0.835 | 0.811 | 1.094 | 2.124 | 3.19× |

In CI, 32 lanes used 0.835 ms average, 1.094 ms p99 and 2.124 ms maximum, all below the nominal
block budget in this short observation. The same lane count exceeded p99 budget in every earlier
local run. The local eight-lane maximum was 34.153 ms even when its p99 was below budget, and
the local sixteen-lane tail could be smaller than eight lanes. This non-monotonic behavior is
evidence to retain and investigate; it does not show that adding voices improves predictability.

The following table compares p99. **Bold values exceed the 2.667 ms nominal budget.**

| Lanes | Initial local p99 ms | Repeat local p99 ms | Final local p99 ms | Extended CI p99 ms |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.117 | 0.142 | 0.185 | 0.074 |
| 4 | 0.292 | 0.467 | 0.352 | 0.171 |
| 8 | 0.523 | **8.728** | 1.947 | 0.286 |
| 16 | 1.015 | **11.463** | 1.120 | 0.792 |
| 32 | **3.245** | **11.729** | **3.789** | 1.094 |

Four lanes were the largest tested lane count with p99 below budget in all four observations.
That is a conservative comparison point, not a qualified owner-device limit. Eight and sixteen
lanes showed substantial variability locally; 32 lanes have one favorable CI measurement and
three unfavorable local p99 measurements. Evaluate actual workload and host behavior rather
than extrapolating a portable maximum from node count.

## Interpretation and limits

A 128-frame quantum at 48 kHz represents 2.667 ms of audio. Finishing average work inside that
budget does not ensure every deadline, and percentiles hide rare stalls. Maxima remain visible
for that reason. Heap delta can be negative because GC runs and is not a memory-leak measurement.
CPU time can differ from elapsed wall time and include runtime helper work.

The Node suite excludes AudioWorklet scheduling, UI/compositor load, main-thread messages and
the temporary double-engine cost of a graph crossfade. Live graph replacement allocates and
compiles a new engine outside the measured loop. No owner computer, physical audio interface,
hardware MIDI, physical latency or acoustic performance was available. Chromium and Firefox
numerical/product acceptance is separately recorded and also does not prove subjective sound
quality or glitch-free physical-device playback.

The earlier FM optimization is recorded in [dsp-optimization.json](dsp-optimization.json).
Nine reference renders retained identical PCM while repeated parameter/frequency work was
reduced. Those paired microbenchmarks have narrower scope than this whole-graph suite. Further
optimization should address measured browser and owner-workload bottlenecks. The retained
callback overruns warrant investigation even though the complete final CI run is favorable.
