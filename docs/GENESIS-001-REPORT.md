# PATCHBAY — GENESIS-001 mission report

**Engine:** 0.1.0 · **Mission date:** 1 December 2026 · **Environment:** cloud only

**Report status:** core and extended technical qualification passed. The accepted application is
`dbd6336012667921a189d7782eb37e28d80641f9`; extended evidence comes from clean revision
`88b0c78926b442d82e02f99f68ada56196665561`, whose application source is unchanged.
[Run 46554335885](https://github.com/techrote/thepatchbay/actions/runs/46554335885) records
87 tests, build, Chromium/Firefox acceptance, full factory and long-form qualification, macro
extremes and benchmarks. The release record below identifies the accepted source, retained evidence
and evaluator package.
Physical listening, device latency and owner interaction acceptance remain unverified.

## Contents

- [Executive summary](#executive-summary) — what the empty repository became and what is ready to evaluate.
- [Delivered instrument](#delivered-instrument) — the musical and editing workflows implemented.
- [Architecture and decisions](#architecture-and-decisions) — one engine, explicit rates, reproducible state and bounded failure.
- [Implementation inventory](#implementation-inventory) — synthesis, processing, composition and tooling surfaces.
- [Factory population](#factory-population) — twenty original musical systems and the best entry points.
- [Experiments and outcomes](#experiments-and-outcomes) — retained inventions and the limits discovered while developing them.
- [Qualification evidence](#qualification-evidence) — exactly what automated measurements establish.
- [Performance evidence](#performance-evidence) — measured throughput, callback tails and capacity boundaries.
- [Known limitations](#known-limitations) — unfinished capabilities and practical first-release constraints.
- [Release acceptance record](#release-acceptance-record) — final integration checks and evidence ownership.
- [Owner evaluation](#owner-evaluation) — the shortest path from checkout to a useful creative session.
- [Next engineering work](#next-engineering-work) — priorities after the first owner evaluation.

## Executive summary

GENESIS-001 implements PATCHBAY as a modular browser instrument and a headless composition
laboratory. The graph contains musical time, sparse note events, continuous control, synthesis,
effects and output. A saved patch describes the complete composition rather than merely a
collection of oscillator settings. The browser host and offline renderer execute the same DSP
and composition source.

The first implementation contains **39 working module types, 20 original factory instruments,
80 factory performance controls, a graphical editor, versioned JSON persistence, browser and
command-line WAV export, signal analysis, automated tests and a performance laboratory**. Each
factory has four named controls. The source has no runtime package dependencies. Node.js 22 or
newer provides the local server, test runner and headless tools; the musical UI runs in a modern
browser.

The retained cloud evidence is substantial. Every factory passed an eight-second render and
complete deterministic repeat at 48 kHz. All 340 four-second factory macro endpoint/default
cases had finite, nonzero output without runtime faults, internal amplitude bounding, master
limiting or clipping. Three contrasting compositions passed complete 90-second repeat renders.
Additional one-second checks covered all factories at 44.1 and 96 kHz. These observations
establish specific technical properties, not aesthetic quality or flawless live playback.
The complete CI benchmark was favorable, while earlier hosted runs contained substantial
callback-time overruns. Both remain in the performance evidence; no portable deadline or
physical-device reliability guarantee follows from these measurements.

The product is ready for a meaningful owner evaluation: its build, numerical engine and scripted
Chromium/Firefox workflows passed. Subjective sound quality, physical output, device latency,
hardware controllers and the feel of real editing remain unverified. The mission had no owner listening environment,
MIDI controller or audio interface.

## Delivered instrument

The application opens a curated patch, exposes its graph, and lets the user start its seeded
composition. Typed cables separate audio, control, notes and triggers. A parameter can receive
modulation directly, with a signed cable depth expressed in that parameter's own units.
Performance macros can change several base parameters together.

The editor implements searchable patch and module libraries, click/drag connections, compatible
port highlighting, node and cable inspection, parameter controls, a scale-degree step grid,
Euclidean rhythm previews, group selection and movement, duplication, deletion, pan/zoom,
undo/redo, local autosave and portable JSON import/export. A waveform snapshot, stereo meters,
transport position and available worklet timing provide decimated visual feedback. The graph
editor is an instrument workspace with a library, canvas and inspector. Scripted Chromium and
Firefox interaction checks passed; their scope does not establish every screen size, keyboard
sequence or owner usability judgement.

Ordinary parameter and macro edits update the running engine. Topology changes compile a new
graph and restart its musical time, with a short host crossfade. Stop followed by Play restarts
the composition from its seed. Saving preserves its starting configuration; it does not freeze
a playing voice, random cursor, delay tail or running transport position.

Browser export renders from frame zero in a separate Worker. It produces a stereo PCM WAV,
offers a preview and reports basic signal measurements. The headless tool adds patch validation,
inspection, factory export, standalone analysis and benchmarks. Browser monitor volume is
excluded from exported audio; gains stored inside the patch are included.

The exact construction walkthrough is [Make your first patch](FIRST-PATCH.md). The broader
workflow and acceptance questions are in [Owner evaluation](OWNER-EVALUATION.md), and the
interaction reference is [Editor guide](EDITOR.md).

## Architecture and decisions

### One implementation across live and offline use

PATCHBAY uses native ECMAScript modules. The main thread owns document state, history and drawing;
an AudioWorklet owns live graph processing; a Worker performs browser offline exports. Node calls
the same graph renderer directly. There is no separate simplified offline synthesizer and no
framework-specific transformation of the DSP source.

This choice favored a substantial portable implementation, rapid integration and direct
qualification within one session. Its accepted cost is JavaScript runtime variability. The
engine is bounded and avoids allocating in sample loops, but the complete system is neither
allocation-free nor a hard real-time implementation. Sparse events, graph replacement and
telemetry still allocate. A future WASM kernel should answer measured bottlenecks rather than
introduce a second engine speculatively.

### A compiled graph with explicit meanings

Validation runs before processor allocation. The compiler resolves routes, prepares reusable
buffers and produces a stable topological schedule. Audio and control use sample-indexed
Float32 buffers. Notes and triggers are sparse, sample-offset event arrays. Event modules do
their musical work on incoming events; held control values fill the intervening buffer region.
Some expensive DSP coefficients update at a documented sub-rate.

Parameter modulation follows `base + sum(source × cable depth)`, then clamps to the parameter's
declared range. A bipolar LFO and a cutoff depth of 1200 therefore mean ±1200 Hz. Macros have a
different role: their normalized 0–1 position rewrites saved parameter values through declared
linear or logarithmic mappings. These two mechanisms are visible and inspectable separately.

Zero-delay cycles are rejected. Explicit Feedback memory and Control memory nodes emit the
previous block before capturing the completed current block. Their incoming dependency edges
are removed during scheduling, making loops causal and independent of node array order.
Feedback therefore has one block of delay; block size belongs to its reproduction configuration.

### Musical time and reproducible state

Clocks calculate sample positions from tempo anchors rather than adding rounded pulse lengths.
Tempo changes preserve phase at the block boundary. Ratchets and strums retain bounded pending
events across blocks. Notes include velocity and duration; polyphonic voices own release and
stealing state internally.

A patch seed and stable node ID determine each node's independent random stream. Adding an
unrelated node does not consume randomness from an existing melodic or noise process. The
same patch, seed, engine source, sample rate and block size reproduce samples within the same
JavaScript runtime. Exact transcendental-function equality between different browser engines
is not guaranteed. Live manual message timing and host fades are outside a static offline take.

### Failure boundaries

Patch v1 checks module and cable identities, parameter types/ranges, metadata shapes, registered
ports, macro targets, duplicates, unsupported versions and cycles. Limits are 256 nodes,
1024 cables, 32 macros and 256 events per output or merged input per block. These are resource
guards, not promises that every maximum-size graph will meet a real-time deadline.

Processor failures are isolated and diagnosed. Nonfinite signals are sanitized; audio outputs
are bounded to ±64 and control outputs to ±1,000,000. Final stereo output passes an 8 Hz DC
blocker and a ±0.98 emergency ceiling. These boundaries are measurable fault containment.
They are not transparent mastering, and the qualified factory defaults did not invoke them.

The fuller reasoning, extension contract and serialization rules are in
[Architecture](ARCHITECTURE.md), [Engine contract](ENGINE-CONTRACT.md) and
[Patch format](PATCH-FORMAT.md).

## Implementation inventory

| Surface | Delivered scope |
| --- | --- |
| Synthesis | Seven node types: oscillator, seeded noise, polyphonic subtractive voice, two-operator FM voice, Karplus–Strong string, modal voice and synthesized drums. |
| Processing | Eleven node types: state-variable filter, VCA/ring, mixer, saturation/reduction, wavefolder, delay, stereo room, chorus, compressor, pan and output. |
| Modulation | Six DSP node types: LFO, triggered envelope, envelope follower, slew, scale/bias and sample-and-hold. |
| Musical graph | Thirteen node types: clock, Euclidean rhythm, step sequencer, bounded walk, tonal orbit, memory loom, probability gate, chord garden, arpeggiator, pitch quantizer, motif prism, arc conductor and macro voltage. |
| Deliberate feedback | Two memory node types for audio and control. |
| Harmony | Named scales, custom cents, fractional MIDI, configurable repetition period, negative scale degrees, chords, inversions and bounded minimal-motion voice leading. |
| Editor | Typed graph construction, modulation sockets, inspection, sequence editing, macros, undo/redo, autosave, portable JSON, visual feedback and Worker export. |
| Headless tools | `list`, `modules`, `inspect`, `validate`, `export`, `render`, `analyze` and `benchmark`; additional whole-library and long-form scripts. |
| Analysis | Peak, RMS, crest factor, channel DC, zero crossings, silence/clipping ratios, sample-step changes, transient density, stereo correlation and sampled spectral measurements. |

The DSP implementation includes bounded voice pools, corrected saw/pulse discontinuities,
additive timbres, fractional string delays, state-variable filtering, slewed delay reads and
original stereo reverb delay arrangements. It does not claim perfect antialiasing or physical
instrument accuracy. Exact algorithms, controls, references and limitations are documented in
[DSP laboratory](DSP.md); musical event behavior is documented in [Composition](COMPOSITION.md).

Analysis is deliberately explanatory. Spectral measurements use sampled Hann-windowed FFTs;
they are not a full-duration perceptual loudness or musical-quality assessment. Event counts
describe routed runtime events, not unique musical notes. A continuous drone can correctly
have zero events and nonzero audio.

## Factory population

The factory library contains twenty original editable compositions. Every patch has a seed,
tempo, layout, descriptive intent and four macros. The patches use implemented modules and
generated sound only; no third-party sample assets are required. Their catalogue, detailed
musical notes and macro descriptions are in [Factory instruments](FACTORY.md).

| Patch | Main idea |
| --- | --- |
| Glasshouse | Remembered pentatonic plucks, moving filter, echo and room; the compact welcome graph. |
| Rust Circuit | Syncopated minor bass with a triggered resonant filter contour. |
| Clockwork Orchard | Slow voice-led harmony feeding an independent swinging arpeggiator. |
| Basalt Engine | Independent Euclidean kick, snare and hat cycles with shared dynamics. |
| Meridian Bells | Phrase-aware tonal transitions articulated by two-operator FM. |
| Driftwood | An uneven rhythm, bounded string melody and occasional strummed fifths. |
| Magnetic Fields | Two modal percussion cycles whose coincidences recur across different lengths. |
| Oxygen Ledger | Slow major-seventh organ harmony with independent timbral motion. |
| Memory Loom | A repeating bit register that can gradually rewrite its own melodic material. |
| Folded Copper | A sparse FM voice shaped by folding and triggered brightness. |
| Dub Cartography | Chord stabs and a sub line sharing a bounded delay corridor. |
| Small Hours | Related motifs on clocks differing by half a percent. |
| Weather Station | Filtered noise, sample-and-hold motion and deliberate bit/sample reduction. |
| Tidal Garden | Measured amplitude influencing a delayed compositional state loop. |
| Ratchet Atlas | Sample-positioned repeated attacks and probabilistic metallic percussion. |
| Subterranean | A shaped bass instrument with exposed edge, depth and articulation. |
| Paper Moons | Seven equal divisions of a tritave, expressed as fractional MIDI. |
| Chromatic Moss | Bounded motif transformation followed by a musical pitch constraint. |
| Night Transit | A complete sequenced bass and drum system with separate bass echoes. |
| Still Current | A continuous oscillator texture with beating, filtering and spatial effects. |

For evaluation, begin with Glasshouse, then contrast Rust Circuit, Clockwork Orchard, Night
Transit and Tidal Garden. This selection demonstrates physical-model excitation, deliberate
sequencing, harmony, multiple rhythmic lanes and composition influenced by sound.

## Experiments and outcomes

### Sound-informed composition survived qualification

Tidal Garden closes an explicit loop from voice audio through an envelope follower and Control
memory into Arc conductor. Its four compositional states change density, tension and register;
measured energy can favor a retreat at a transition. This is a causal interaction between the
acoustic and compositional domains, not a claim of spectral listening or aesthetic intelligence.
The retained 90-second test reproduced the complete output exactly and reported no numerical
fault or runaway condition. Longer musical usefulness remains a listening question.

### Variation retains musical identity

Bounded walk adds gravity and a short remembered sequence to constrained movement. Tonal orbit
combines weighted transitions with phrase cadences. Memory loom exposes a useful continuum
between a locked repeating register and mutation. Motif prism transforms phrases through
bounded reflection, displacement and transposition. These processes are seeded and small
enough to explain in the inspector. The invention is their coherent use within one editable
instrument, rather than a claim that the underlying musical techniques are unprecedented.

Tests discovered and corrected several edge cases: remembered walk notes could escape newly
edited bounds; short registers used too little of their advertised pitch range; a resized
transition motif could retain an invalid state; an arpeggiator's fallback root did not update;
and very slow clock gates could exceed runtime duration limits. Focused regression tests now
cover these cases alongside cross-block ratchets and strums.

Independent interaction review found WAV filenames could follow a newly selected patch after
an earlier render had started, closed render dialogs could leak preview URLs, Space could activate
both a port and transport, and dense duplication could exceed the cable limit. The editor now
freezes render identity, owns preview lifetimes, preserves native keyboard activation, and
validates duplicate candidates. Pointer-cancel cleanup was also corrected. Model tests and code
review support these repairs. Subsequent Chromium and Firefox qualification adds actual browser
coverage for the documented product paths.
A final cross-review corrected a hidden 128-entry sequencer cap so all 256 schema-valid motif
entries play before repetition; the new regression failed before the fix and passes afterward.

### Non-octave tuning works within a defined boundary

Paper Moons demonstrates seven equal divisions of a 3:1 period. Scale mapping and quantization
accept custom cents and non-octave periods, and the audio engine accepts fractional MIDI.
Built-in scales stretch proportionally with the selected period. Conventional chord templates,
chord spread and arpeggiator octave expansion still use twelve-semitone operations. Therefore
the system supports useful alternative tuning without claiming every harmony operation is
tuning-neutral.

### Long-form behavior is implemented, with limited observation

Small Hours uses independent clock rates rather than random timing. Arc conductor and phrase
mutation operate on longer structures than a single note. Ninety-second tests cover three
representative autonomous systems, but the short factory and endpoint suites do not establish
hours-long musical variety. Dynamic topology mutation, evolutionary patch search and spectral
state control were not implemented. They remain research directions, not advertised features.

### Measurement changed engineering decisions

Early renders showed that the welcome instrument and some slow textures were much quieter than
the rhythmic presets. Source/output gains were rebalanced while preserving headroom; normalization
was not added to conceal the discrepancy. The final eight-second defaults span −31.84 to
−22.70 dBFS RMS, with a maximum peak of −3.94 dBFS. These values support an evaluation starting
point, while perceived loudness still needs owner listening.

A targeted FM optimization moved repeated invariant work out of inner loops. Nine frozen
renders retained exact PCM. Alternating microbenchmarks showed a meaningful FM improvement;
the saw-voice change was noisy and marginal, so it is not presented as a broad performance win.
The detailed paired results and source hashes remain in [DSP optimization data](dsp-optimization.json).

One extreme Weather Station configuration has a large adjacent-sample change. Its deliberate
four-bit/three-sample noise reduction explains why a generic discontinuity metric flags the
case. The observation is retained rather than hidden or automatically labeled a musical defect.
Abrupt room-size changes, extreme voice stealing and high nonlinear/FM settings also remain
listening and refinement targets.

## Qualification evidence

### Proven by retained cloud execution

| Scope | Configuration and result | Evidence |
| --- | --- | --- |
| All factory defaults | 20 patches; eight seconds at 48 kHz; each complete take reproduced; all pass. | [factory.json](qualification/factory.json) |
| Long-form autonomous systems | Tidal Garden, Night Transit and Still Current; 90 seconds each, full repeat equality; all pass. | [longform.json](qualification/longform.json) |
| Factory macro extremes | 16 binary combinations plus defaults for each of 20 patches; 340 four-second 48 kHz renders; no failures or silent cases. | [factory-macro-audit.json](factory-macro-audit.json) |
| Additional sample rates | All 20 defaults at 44.1 and 96 kHz; 40 one-second checks; finite nonzero output and no runtime faults. | [factory-sample-rates.json](factory-sample-rates.json) |
| Complete automated suite | 87/87 pass, zero failures, clean checked-out source and clean build manifest. | [CI record](qualification/ci-record.json) |
| Browser product paths | 13 product checks pass in each browser, alongside actual AudioWorklet/Worker acceptance. | [Chromium](qualification/browser/product-chromium.json), [Firefox](qualification/browser/product-firefox.json) |
| Composition regressions | 20 focused tests passed during development, including two-minute clock drift, cross-block expansions, complete 256-step motifs, seed behavior and musical bounds. | [composition tests](../tests/composition.test.mjs) |
| Schema/runtime review | Seven focused tests passed after fixes for metadata/identifier shapes, causal feedback, signed units and failure isolation. | [schema review tests](../tests/schema-review.test.mjs) |
| Serial performance suite | Complete final CI run: 20 factories plus five capacity cases, source stable and runtime-fault-free. Earlier callback overruns remain separately recorded. | [benchmark.json](qualification/benchmark.json), [performance comparison](PERFORMANCE.md) |

The final factory defaults reported zero nonfinite samples, clipping, master limiting and
internal amplitude bounding. Maximum absolute channel DC was approximately 0.0000149. RMS and
peak ranges describe these exact seeds and eight-second windows, not all possible future states.
The 90-second long-form takes also reported zero faults and exact complete-repeat equality.
Still Current's zero event count is expected for a continuous audio graph.

The complete automated suite additionally covers oscillator pitch/RMS, antialiasing error against
a finite Fourier reference, voice offsets and releases, selected physical-model tuning, filter
extremes, delay impulse timing, stereo effects, compression, patch round trips, WAV quantization,
analysis fixtures, seed independence and host state-machine races. Actual processor-class tests
cover fades, stop silence, obsolete messages, startup deadlines and fatal fault containment.
The complete CI record confirms 87/87 tests and a clean build of 46 static files from the accepted
source. The release record below identifies the accepted revisions and reproducible evidence.

The intact final CI factory, long-form and benchmark records identify engine fingerprint
`7ced6c90f653a8db3ec45013bd73c20d2a68a1d6d41387d11ab27043e9d49dbe`. The CI record binds that
fingerprint to clean source `88b0c78926b442d82e02f99f68ada56196665561`; application code is unchanged
from `dbd6336012667921a189d7782eb37e28d80641f9`. Individual hashes are retained, and the final macro
audit records the current factory document identities. The 340-case audit and three complete
90-second repeat renders passed again on this accepted source.

Earlier evidence remains separately identified. The original local benchmark survives in full;
two later local benchmark files were lost when the execution environment failed. Captured scalar
results are labeled partial transcript summaries, with no reconstructed raw report arrays.
During layout cleanup, Glasshouse and Weather Station each passed all 17 old/current WAV
comparisons. Rust Circuit and Clockwork Orchard then received coordinate-only changes; a deep
comparison of all 20 patches after removing node x/y confirmed all musical fields and ordering
were unchanged. The final CI audit subsequently evaluated the current documents directly.

Two final-source local long-form attempts ended before a complete report. The first ended
without an exit code after two passing case messages. A retry received SIGKILL/-9 after
3,100 ms, with maximum RSS of 103,180 KiB and no stderr. These observations establish termination,
not its cause; an out-of-memory explanation was not proven. The complete CI rerun passed all
three 90-second cases and retained their full JSON. Its success is separate from, and does not
erase, the failed local execution attempts.

### Browser acceptance and its limits

Chromium **141.0.7390.37** and Firefox **142.0.1** passed the actual audio-host and product harnesses.
For Glasshouse, Rust Circuit and Clockwork Orchard, each AudioWorklet rendered 96,000 frames at
48 kHz. Excluding the deliberate first 720 fade frames, its output matched the browser's reference
GraphEngine with maximum absolute error **0** in the tested takes. Host cancellation, live finite
meters, stale telemetry suppression, latest-intent ordering and Worker WAV generation also passed.
See [Chromium audio evidence](qualification/browser/audio-chromium.json) and
[Firefox audio evidence](qualification/browser/audio-firefox.json).

Both browsers passed all 13 product checks: welcome/library loading, 1440-pixel layout, transport,
live macros/undo, keyboard Space behavior, all factory graphs, typed cable construction and
history, JSON round trips, malformed import preservation, sequence editing, downloadable WAVs
and autosave restoration. Chromium's live context used 44.1 kHz and Firefox's 48 kHz in these
product runs. These are actual observed browser paths, not conclusions drawn from mock tests.

The initial accepted core run was
[46553067522](https://github.com/techrote/thepatchbay/actions/runs/46553067522); extended run
[46554335885](https://github.com/techrote/thepatchbay/actions/runs/46554335885) repeated browser
acceptance and added the complete long-form, macro and benchmark suites. An earlier browser
attempt had stopped during dependency setup because the moving Ubuntu runner image conflicted
with the pinned Playwright version. Pinning a compatible runner resolved that setup issue.

Automation relaxes autoplay restrictions and uses virtual audio output. It does not involve the
owner's audio interface or establish subjective sound quality, all possible editing sequences,
assistive-technology behavior or hours of live playback without a dropout.

### Unverified by this mission

Subjective sound quality, the musical value of long autonomous performances, device-specific
dropouts, audio-interface latency, physical MIDI behavior, loudspeaker/headphone response,
Safari acceptance, mobile ergonomics and assistive-technology usability were not established.
No physical or acoustic acceptance is inferred from the numerical reports.

## Performance evidence

The complete accepted CI benchmark ran on **Node v22.23.5**, Linux x64, an **AMD EPYC 9V45
96-Core Processor**, with **four logical CPUs** visible to Node. DSP ran serially. Every case
warmed for one second, reset, then measured three seconds for factories or five seconds for
capacity graphs at 48 kHz and 128 frames. The source remained unchanged throughout measurement.

Factories processed **25.10–85.71 times real time**. The worst factory p99 was **0.480 ms** and
the largest factory block **0.940 ms**, both below the **2.667 ms** nominal block budget in
this run. All 25 factory/capacity cases were numerically sound and source-stable. The final
CI capacity results are:

| Synthetic polyphonic lanes | Nodes | Average block | p99 block | Maximum block | Throughput |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 0.033 ms | 0.074 ms | 0.147 ms | 81.25× |
| 4 | 12 | 0.110 ms | 0.171 ms | 0.248 ms | 24.31× |
| 8 | 20 | 0.212 ms | 0.286 ms | 0.488 ms | 12.60× |
| 16 | 36 | 0.433 ms | 0.792 ms | 1.420 ms | 6.16× |
| 32 | 68 | 0.835 ms | 1.094 ms | 2.124 ms | 3.19× |

Each lane adds an eight-voice saw instrument and filter to a shared clock, sequencer and chord
chain. Gates and releases overlap to exercise bounded voices and stealing. Thirty-two lanes
used 0.835 ms average, 1.094 ms p99 and 2.124 ms maximum in CI. This is a defined workload and
a short observed capacity envelope, not a universal module-count or owner-device guarantee.

Earlier local measurements varied materially and remain visible:

| Measurement and preservation | Environment | Factory throughput | Worst factory p99 | Worst factory block |
| --- | --- | ---: | ---: | ---: |
| [Initial local, full JSON](qualification/benchmark-initial.json) | 9V74 / Node 24 | 15.77–47.15× | 0.495 ms | 10.788 ms |
| [Repeat local, partial summary](qualification/benchmark-repeat-summary.json) | 9V74 / Node 24 | 5.39–45.61× | 4.534 ms | 35.607 ms |
| [Final local, partial summary](qualification/benchmark-local-final-summary.json) | 9V74 / Node 24 | 8.94–50.42× | 4.612 ms | 71.601 ms |
| [Extended CI, full JSON](qualification/benchmark.json) | 9V45 / Node 22 | 25.10–85.71× | 0.480 ms | 0.940 ms |

The original local report survives in full. The later two local runs survive as clearly labeled
partial transcript summaries because their original JSON files were lost with the execution
environment. Captured timings are retained without reconstructing unavailable raw arrays.

The local repeat crossed p99 budget for Glasshouse and Tidal Garden; the final local run crossed
it for Ratchet Atlas, whose 0.084 ms median coexisted with 4.612 ms p99 and 71.601 ms maximum.
Local eight/sixteen-lane p99 values reached 8.728/11.463 ms in the repeat. Thirty-two lanes
exceeded p99 budget in all three local runs, despite remaining below budget in the accepted CI
run. Four lanes were the largest count with p99 below budget in all four observations.

These runs differ in host CPU, Node version and source snapshot, as well as uncontrolled runtime
conditions. The data does not isolate a cause. No particular code change, garbage collection,
JIT behavior or host contention is credited or blamed without evidence. The favorable CI run
does not invalidate the earlier deadline overruns; numerical success is also distinct from
meeting every audio deadline.

Timing includes routing, parameter preparation, DSP, events and safety processing. It excludes
compilation, WAV encoding, analysis, UI, browser scheduling and physical I/O.
[Performance laboratory](PERFORMANCE.md) retains the full protocol, complete CI factory table,
all four capacity comparisons, source identities and preservation limits. These measurements
support technical evaluation while leaving physical playback acceptance to the owner's system.

## Known limitations

The following are explicit first-release boundaries:

- Live graph replacement restarts musical time and allocates a new engine. A short crossfade
  reduces abrupt transitions, but state-preserving hot patching is not implemented.
- Sparse event processing allocates bounded objects/arrays. JavaScript GC and browser scheduling
  can affect deadlines; no hard real-time guarantee is made.
- Filter coefficients refresh every 16 samples. Voice pitch/detune/envelope timing are block-rate;
  not every numeric parameter has sample-rate response even when a signal can modulate it.
- High FM, folding, hard clipping and reduction can alias. Extreme stealing, abrupt timbre changes
  and reverb size changes can produce discontinuities. The emergency ceiling is a hard clamp.
- String intonation has a focused A3 fixture, not a complete pitch/brightness acceptance map.
  Noise coloration is approximate, and there is no calibrated loudness normalization.
- Arpeggiators capture notes sharing one onset as a chord. Use an unstrummed chord input when
  a complete chord should be traversed; separated strum onsets are separate captured groups.
- Alternative scale periods do not change conventional chord interval or octave-spread semantics.
- Browser export retains full output in memory and is limited to 120 seconds. The CLI supports
  longer duration within its declared bounds; streaming export and stems are absent.
- Saved patches contain composition configuration, not runtime snapshots or recorded automation.
- MIDI/MPE, OSC, Link, plugin hosting, live audio input, sample/granular import, automation recording,
  subpatches, collaborative editing and native desktop packaging are outside this release.
- Transport position is an estimate; sequence highlights are suppressed for unsupported timing
  cases, including swing and live tempo changes. They are not event-level telemetry.
- A brief ready toast can temporarily cover part of the performance dock after loading a patch.
  It clears automatically.
- Browser focus, layout and file workflows have scripted acceptance coverage. That coverage
  does not establish all keyboard sequences, assistive technology or owner usability.

There are no empty feature surfaces advertising the omitted systems. The initial product should
be evaluated as the completed graph instrument and deterministic composition workflow.

## Release acceptance record

The accepted application revision is
[`dbd6336012667921a189d7782eb37e28d80641f9`](https://github.com/techrote/thepatchbay/commit/dbd6336012667921a189d7782eb37e28d80641f9).
Its core qualification passed in
[run 46553067522](https://github.com/techrote/thepatchbay/actions/runs/46553067522).
Extended qualification passed in all three jobs of
[run 46554335885](https://github.com/techrote/thepatchbay/actions/runs/46554335885), from clean
revision [`88b0c78926b442d82e02f99f68ada56196665561`](https://github.com/techrote/thepatchbay/commit/88b0c78926b442d82e02f99f68ada56196665561).
That revision adds the extended workflow; its application source is unchanged from the accepted
application. The final documentation delivery changes only `README.md` and `docs/`.

| Release gate | Recorded result |
| --- | --- |
| Fresh checkout and dependency installation | `npm ci --ignore-scripts` succeeded; the CI record reports a clean worktree. |
| Complete automated suite | 87 tests passed, zero failed. |
| Application build | 46 static files; build manifest records the clean qualification revision. |
| Factory graph validation and default renders | All 20 factories valid; each rendered for 8 seconds at 48 kHz and reproduced exactly in a complete repeat. All technical checks passed. |
| Macro endpoint qualification | All 340 cases passed: 16 endpoint combinations and one default configuration for each of 20 patches, 4 seconds each at 48 kHz. |
| Long-form seeded reproduction | Tidal Garden, Night Transit and Still Current each passed a full 90-second render and exact complete repeat. |
| Serial performance qualification | All 25 cases completed with stable source and no runtime faults: 20 factory patches plus 1/4/8/16/32-lane capacity graphs. Earlier timing variability remains recorded in the performance section. |
| Chromium audio and product checks | Chromium 141.0.7390.37 passed actual AudioWorklet comparisons, host lifecycle checks, worker export, and all 13 product checks. |
| Firefox audio and product checks | Firefox 142.0.1 passed the same audio, lifecycle, worker and 13 product checks. |
| AudioWorklet-to-shared-engine comparison | Glasshouse, Rust Circuit and Clockwork Orchard each matched that browser's main-thread GraphEngine exactly after the documented startup fade: 95,280 compared frames per 96,000-frame render, maximum absolute difference zero. |
| Visual inspection | Glasshouse, Rust Circuit, Clockwork Orchard and render-dialog captures were reviewed. Compact factory layouts are legible in the tested desktop viewport; the brief ready-toast overlap is recorded as a minor limitation. |
| Evidence retention and evaluator | Machine-readable results are retained in the repository, with the built application and three 20-second reference WAVs in the evaluator artifact below. |

The machine-readable [CI record](qualification/ci-record.json) binds the clean checkout, tests,
build and engine fingerprint. [Factory qualification](qualification/factory.json),
[long-form qualification](qualification/longform.json), [macro audit](factory-macro-audit.json)
and [benchmark](qualification/benchmark.json) retain full case data. Browser results retain the
numerical checks and individual product checks for
[Chromium audio](qualification/browser/audio-chromium.json),
[Firefox audio](qualification/browser/audio-firefox.json),
[Chromium product behavior](qualification/browser/product-chromium.json) and
[Firefox product behavior](qualification/browser/product-firefox.json).

The instrument job executed these commands from the fresh checkout; the test log and CI record
were also retained:

```sh
npm ci --ignore-scripts
npm test
npm run build
node tools/qualify.mjs --duration 8 --out renders/qualification.json
node tools/longform.mjs --out renders/longform.json
node tools/audit-macros.mjs --out renders/macro-audit.json
node tools/benchmark-suite.mjs --out renders/benchmark.json
node tools/patchbay.mjs render glasshouse --duration 20 --out renders/glasshouse.wav
node tools/patchbay.mjs render rust-circuit --duration 20 --out renders/rust-circuit.wav
node tools/patchbay.mjs render clockwork-orchard --duration 20 --out renders/clockwork-orchard.wav
node tools/ci-record.mjs
```

Each browser job installed the documented optional Playwright tooling, started the local server,
then executed the corresponding audio and product scripts. For Chromium, the commands are:

```sh
node tools/verify-audio-browser.mjs --browser chromium --out renders/audio-chromium.json
node tools/browser-smoke.mjs --browser chromium --out renders/product-chromium.json
node tools/ci-record.mjs --browser chromium
```

Use `firefox` and the matching output filenames for the Firefox job. Installation, server setup,
host assumptions and result interpretation are documented in [Browser audio host](AUDIO-HOST.md).
These checks exercise virtual browser output with the CI autoplay policy; they do not establish
speaker output, physical latency, audio-interface behavior or subjective musical quality.

The [evaluator artifact, ID 15442752757](https://github.com/techrote/thepatchbay/actions/runs/46554335885/artifacts/15442752757),
contains `dist/` for the complete static application and `renders/` with the qualification data
and three 20-second WAVs: Glasshouse, Rust Circuit and Clockwork Orchard.
Its recorded expiry is **31 December 2026**. Preserve a downloaded copy if evaluation will occur
after that date. The repository keeps the source, reconstruction commands and qualification
records independently of artifact retention.

The exact documentation revision is recorded by [this report's Git history](https://github.com/techrote/thepatchbay/commits/main/docs/GENESIS-001-REPORT.md).
From a checkout, retrieve the commit that last changed this report with:

```sh
git log -1 --format=%H -- docs/GENESIS-001-REPORT.md
```

That documentation identifier is separate from the immutable application and qualification
revisions above; it does not claim an additional executable change or unrecorded test run.

## Owner evaluation

Run `npm ci` and `npm start`, then open **http://127.0.0.1:4173**. A local server or HTTPS is
required; opening the HTML file directly is insufficient. Press Play explicitly to enable audio.
The Windows launcher is available for a checkout or the complete extracted static package.

**Five minutes:** load Glasshouse, start playback, check the meters, move Bloom/Space/Motion/Sustain,
inspect a module and press F to fit the graph. Stop and restart to hear the same seeded opening.
Contrast Rust Circuit and Clockwork Orchard.

**Fifteen minutes:** compare a rhythm, harmonic system, physical-model voice and continuous texture.
Change a parameter, disconnect/reconnect a route, use Undo, move a group and inspect a modulation
depth. Evaluate whether the connection types and units remain understandable.

**Thirty minutes:** follow [First patch](FIRST-PATCH.md). Construct clock → sequencer → voice →
filter → output, add an LFO to cutoff, save JSON, switch patches, reopen the saved instrument
and render a WAV. This path tests the core creation workflow rather than only browsing presets.

**Generative evaluation:** run Tidal Garden or Memory Loom for several minutes. Render two takes
with identical patch, seed and configuration and compare hashes. Change one seed and listen for
variation that preserves the composition's identity. Save the exact patch if reporting an issue.

**Technical evaluation:** run the documented tests, qualification, render/analysis and benchmark
commands on the owner's computer. Record browser/version, OS, device, sample rate, patch ID,
seed and reproduction steps. Physical latency and listening findings should be recorded alongside
the cloud results rather than inferred from them. The complete procedure is
[Owner evaluation](OWNER-EVALUATION.md).

## Next engineering work

The highest-value next work starts with evidence from using the instrument:

1. Complete owner listening and broaden browser usability evaluation across the five recommended patches. Identify
   audible defects, confusing controls, balance differences and editing friction before expanding
   the module catalogue.
2. Refine the concrete DSP discontinuities: smooth voice stealing, safer abrupt room-size changes,
   wider string intonation fixtures and optional oversampling where measured aliasing matters.
3. Profile real browser workloads, especially graph replacement, sparse event allocation and
   long releases. Improve measured callback tails before claiming larger live capacity.
4. Improve musical state continuity: state-preserving graph edits, reliable event-derived visual
   playheads, longer composition tests and explicit transport/automation semantics.
5. Add external interaction only after the core acceptance baseline is stable. MIDI note lifecycle,
   sample import and reusable subpatches have clear creative value but require deliberate schema,
   resource and timing work.
6. Extend the strongest compositional ideas through bounded experiments: additional analysis-driven
   state transitions, tuning-aware harmony and inspectable phrase variation. Preserve reproducible
   seeds and explainable constraints as those systems become more capable.

GENESIS-001 leaves a coherent instrument to evaluate and extend: generated structure reaches
sound through the same inspectable graph, and its saved configuration can be rendered and
measured without a browser or physical studio.
