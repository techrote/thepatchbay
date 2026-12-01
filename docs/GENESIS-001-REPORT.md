# PATCHBAY — GENESIS-001 mission report

**Engine:** 0.1.0 · **Mission date:** 1 December 2026 · **Environment:** cloud only

**Report status:** implementation and retained engine evidence assembled; final clean-checkout
acceptance and actual-browser CI results are **pending principal integration**. This draft does
not claim a successful browser run, a final release commit or owner listening approval. The
principal should replace the release acceptance record below with completed command results
and the final repository revision before closing the mission.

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

The product is ready for a meaningful owner evaluation once final browser/build acceptance is
recorded. Subjective sound quality, physical output, device latency, hardware controllers and
the feel of real editing remain unverified. The mission had no owner listening environment,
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
editor is an instrument workspace with a library, canvas and inspector. Actual visual and
interaction acceptance is still subject to the final browser run.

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
review support these repairs; actual browser interaction acceptance remains a separate gate.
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
| Composition regressions | 20 focused tests passed during development, including two-minute clock drift, cross-block expansions, complete 256-step motifs, seed behavior and musical bounds. | [composition tests](../tests/composition.test.mjs) |
| Schema/runtime review | Seven focused tests passed after fixes for metadata/identifier shapes, causal feedback, signed units and failure isolation. | [schema review tests](../tests/schema-review.test.mjs) |
| Serial performance suite | 20 factories plus five synthetic capacity cases; executable source stable; all runtime-fault-free. | [benchmark.json](qualification/benchmark.json) |

The final factory defaults reported zero nonfinite samples, clipping, master limiting and
internal amplitude bounding. Maximum absolute channel DC was approximately 0.0000149. RMS and
peak ranges describe these exact seeds and eight-second windows, not all possible future states.
The 90-second long-form takes also reported zero faults and exact complete-repeat equality.
Still Current's zero event count is expected for a continuous audio graph.

The complete automated suite additionally covers oscillator pitch/RMS, antialiasing error against
a finite Fourier reference, voice offsets and releases, selected physical-model tuning, filter
extremes, delay impulse timing, stereo effects, compression, patch round trips, WAV quantization,
analysis fixtures, seed independence and host state-machine races. Actual processor-class tests
cover fades, stop silence, obsolete messages and fatal fault containment. Final combined test
count and clean-checkout result belong in the acceptance record below.

Factory and benchmark reports identify executable source fingerprint
`4a3170faea65910af1bcd4f4be5ea0511db68cf6850495427ecb2e3ce292e3ca` and list individual file hashes.
The earlier long-form report is a dated retained run without that full fingerprint; it should
not be silently attributed to later source changes. The macro audit preserves its original
document hashes. Layout/description-only changes for Glasshouse and Weather Station have explicit
provenance and all 17 old/current cases were checked for exact WAV equality per affected patch.
This keeps document identity distinct from audio equivalence.

### Supported by implementation, pending broader acceptance

The shared runtime, typed compiler, bounded voice/event structures, AudioWorklet host and Worker
renderer provide strong implementation evidence for the product paths described here. Unit
tests with a mocked browser shell prove specified host transitions. They do not establish real
browser scheduling, CSS layout, focus behavior, download behavior or physical audio output.

The repository includes separate Chromium/Firefox browser harnesses and CI configuration. At
the time this draft was assembled, actual-browser CI acceptance was pending. The local cloud
environment had lost its cached browser executables and replacement downloads were blocked.
The first remote browser job stopped during dependency setup because the moving Ubuntu runner
image was incompatible with the pinned Playwright version; it did not reach application checks.
The principal is pinning the supported runner image and will record the rerun separately.
An installed test harness is not a passing test result. The principal must record the actual
browser versions and outcomes before upgrading those claims.

### Unverified by this mission

Subjective sound quality, the musical value of long autonomous performances, device-specific
dropouts, audio-interface latency, physical MIDI behavior, loudspeaker/headphone response,
Safari acceptance, mobile ergonomics and assistive-technology usability were not established.
No physical or acoustic acceptance is inferred from the numerical reports.

## Performance evidence

The serial suite ran on Node v24.22.3, Linux x64, an AMD EPYC 9V74 host with nine logical CPUs
visible to Node. DSP used a serial loop. Every case warmed for one second, reset, then measured
three seconds for factories or five seconds for capacity graphs at 48 kHz and 128 frames.
Other agents paused CPU-heavy qualification during collection, but the host was not reserved
or isolated from all external activity.

Factories processed **15.77–47.15 times real time**. The worst factory 99th-percentile callback
was **0.495 ms** against a **2.667 ms** nominal block budget. All factory p99 values were below
19% of that budget. The largest single factory callback nevertheless reached **10.788 ms**.
The run did not establish whether that outlier came from runtime, scheduling or DSP work.

| Synthetic polyphonic lanes | Nodes | Average block | p99 block | Maximum block | Throughput |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 6 | 0.050 ms | 0.117 ms | 1.158 ms | 53.02× |
| 4 | 12 | 0.162 ms | 0.292 ms | 0.721 ms | 16.48× |
| 8 | 20 | 0.317 ms | 0.523 ms | 0.813 ms | 8.40× |
| 16 | 36 | 0.632 ms | 1.015 ms | 3.514 ms | 4.22× |
| 32 | 68 | 1.506 ms | 3.245 ms | 100.666 ms | 1.77× |

Each capacity lane adds an eight-voice saw instrument and a filter to a shared clock, sequencer
and chord chain. This workload deliberately overlaps voices and releases. It is a reproducible
stress case, not a universal module-count limit. Eight lanes had substantial measured margin;
sixteen lanes retained percentile margin while exceeding a deadline in one observed block;
thirty-two lanes exceeded the budget at p99 and should remain a stress case.

Timing includes graph routing, parameter preparation, DSP, events and safety processing. It
excludes compilation, WAV encoding, analysis, UI, browser host scheduling and physical I/O.
Average throughput is therefore useful capacity evidence but insufficient for dropout-free
playback. [Performance laboratory](PERFORMANCE.md) records the complete protocol, per-factory
table, source provenance and interpretation.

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
- Native keyboard focus, responsive layout and actual browser file-download behavior require the
  final browser acceptance run. Source review and model tests cannot establish their usability.

There are no empty feature surfaces advertising the omitted systems. The initial product should
be evaluated as the completed graph instrument and deterministic composition workflow.

## Release acceptance record

The principal owns this final record because source integration and publishing can continue
after this draft. **Pending entries below are not successful test claims.**

| Final gate | Status in this draft |
| --- | --- |
| Final repository revision and published checkpoint | Pending principal record. |
| Clean checkout and `npm ci` | Pending final clean-checkout record. |
| `npm test` complete suite | Targeted suites passed during development; final combined result pending. |
| `npm run build` | Pending final build after UI integration. |
| `node tools/patchbay.mjs validate --all` | All 20 accepted by retained qualification; final command record pending. |
| `npm run qualify` | Retained all-factory report passes; final revision attribution pending. |
| Chromium and Firefox numerical/audio acceptance | Pending actual CI reports and browser versions. |
| Editor interaction, import/export and layout smoke tests | Pending actual CI/browser report and reviewed screenshots. |
| Deterministic long-form repeats | Three retained 90-second passes; final-source attribution pending. |
| Serial performance suite | Retained 25-case source-stable run passes numerical/runtime checks. |
| Repository cleanliness and documentation audit | Pending principal final inspection. |

The documented reproduction commands are:

```sh
npm ci
npm test
npm run build
node tools/patchbay.mjs validate --all
npm run qualify
npm run audit:macros
node tools/benchmark-suite.mjs --out renders/benchmark-suite.json
node tools/patchbay.mjs render glasshouse --duration 30 --rate 48000 --out renders/glasshouse.wav
node tools/patchbay.mjs analyze renders/glasshouse.wav
```

Browser qualification is optional tooling rather than an application dependency. Installation,
commands, host assumptions and output interpretation are in [Browser audio host](AUDIO-HOST.md).
CI artifacts should retain the static evaluator application, factory JSON, reference audio and
machine-readable browser/engine reports. Their actual availability and revision must be checked
when the final release record is completed.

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

1. Complete browser acceptance and owner listening across the five recommended patches. Identify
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
