# PATCHBAY architecture

## Contents

- Product boundary — one portable musical instrument, with one shared engine.
- Threads and timing — AudioWorklet playback, worker export and sample-positioned events.
- Compilation — validation, topological scheduling, routing and deliberate feedback.
- State and determinism — per-node seeds, note lifetimes and reproducible renders.
- DSP and allocation — reusable buffers, bounded events and practical real-time limits.
- Fault containment — reject invalid graphs before allocating their processors.
- Extension — how to add a module without splitting live and offline implementations.
- Decisions — the alternatives considered and why this implementation was selected.

## Product boundary

The application is a static browser instrument with native ECMAScript modules. Node provides the
local server, renderer, analyser, test runner and build tool. The UI does not generate audio itself.
Every source, processor, event generator and musical transformer belongs to the same typed graph.

The source has no runtime package dependency. `npm ci` checks the locked package definition; it
does not download a framework. `npm run build` validates factory patches, checks module syntax,
copies the application into `dist/`, and records SHA-256 hashes for its files. There is no bundling
step whose transformed output can silently diverge from the headless engine.

## Threads and timing

The main browser thread owns editing, patch state, undo history and drawing. `AudioHost` loads the
same graph runtime into an AudioWorklet. UI parameter messages update existing processor targets;
topology or factory changes compile a new graph and crossfade over 15 milliseconds. A patch change
restarts that patch's musical time. Stop fades over 12 milliseconds; Play begins a fresh run.

A dedicated Web Worker runs offline exports so a longer WAV render does not block editor interaction.
Node calls the same `renderPatch` entry point directly. Offline playback has no dependence on wall
clock timers, the browser audio device, `Date.now`, or `Math.random`.

The default quantum is 128 frames. AudioWorklet is defined to run custom audio processing in the
audio rendering thread, and the Web Audio default render quantum is 128 frames. It requires a
secure context; localhost is suitable. See the [Web Audio specification](https://www.w3.org/TR/webaudio/)
and [Secure Contexts specification](https://www.w3.org/TR/secure-contexts/).

Each graph block has an absolute frame index. Trigger and note messages carry a sample offset
within that block. Clocks calculate pulse positions from tempo anchors instead of accumulating
rounded inter-pulse frame counts. Tempo changes preserve beat phase at their block boundary.
Ratchets and strums keep bounded pending events until the required future block.

Audio modules process each sample. Event modules do their musical work only when an input event
arrives; held control outputs are filled between those positions. Expensive filter coefficients
are refreshed at a documented sub-rate. Control streams still have sample-indexed buffers so
audio-rate parameter modulation and exact event/control alignment remain possible.

## Compilation and graph semantics

`normalizePatch` fills defaults and validates before the runtime allocates signal buffers or voices.
The compiler resolves every cable to a source buffer, groups summed inputs, prepares numeric
parameter targets, and topologically sorts the graph. The order remains stable for a given patch.

| Cable | Representation | Meaning |
| --- | --- | --- |
| Audio | Float32Array | Mono signed samples; multiple inputs sum with cable gains. |
| Control | Float32Array | Numeric values in the receiving port's units. |
| Note | Sparse array | Sample offset, MIDI-note float, velocity and duration in seconds. |
| Trigger | Sparse array | Sample offset plus clock/beat/index/value information. |
| Parameter | Numeric buffer or scalar | Base parameter plus source × cable depth, clamped to descriptor limits. |

Audio/control are separate types. Control may feed an audio input; ordinary audio-to-control
conversion requires an explicit follower. Parameter ports accept either audio or control.
Events only connect to their own event type. Multiple event inputs merge in stable sample order.
Disconnected inputs are `null`; each module defines the meaningful fallback, such as unity for an
unconnected VCA control or silence for an audio input.

Parameter modulation is additive in native units. An LFO ranging from −1 to +1 connected to
`$cutoff` with depth 1200 moves the cutoff by ±1200 Hz around the saved base. Negative cable depth
reverses polarity. This is different from a macro: a macro rewrites several saved base parameters
from its normalized 0–1 position, optionally using logarithmic mapping.

All graph cycles are rejected unless they cross `feedback` or `controlDelay`. Those nodes emit
their stored previous-block signal before the graph runs, then capture the completed current
block. The compiler therefore removes their incoming dependency edges. Feedback memory imposes
one block of delay and has a gain constrained to ±0.98. A user can still build a high-gain loop
around it; finite-value and amplitude boundaries remain necessary. Feedback sound depends on
block size, so block size is part of its reproduction configuration.

## State and determinism

A patch seed is an unsigned 32-bit integer. Each stable node ID hashes to a separate Mulberry32
stream. Adding an unrelated node does not perturb existing noise or generative streams. Random
state and DSP buffers belong to processor instances, not global singletons. Reset recompiles the
initial saved state and restores those streams.

Notes are note-on events with intrinsic durations. Polyphonic sources retain voice state and
release timing internally. Voice pools and voice stealing are bounded. Saving stores the initial
instrument/composition, parameters, seeds, topology, macros, positions and transport settings;
it does not snapshot an in-progress delay tail, currently held voice or random cursor.

Reproducibility means the same patch, seed, engine source, sample rate and block size reproduce
samples within one JS runtime. Exact cross-engine transcendental math is not guaranteed. Live
playback also includes the host's start/stop fades, manual message arrival times, monitor gain
and device sample rate. Use offline renders to compare deterministic takes.

## DSP cost and allocation

Signal outputs and summed input buffers are allocated once at compilation. Direct single cables
reuse the upstream output buffer; multiple cables sum into a reused buffer. Numeric modulation
uses preallocated arrays. Per-sample DSP loops avoid creating arrays or objects. Voices, delay
lines, resonator state and reverb buffers are bounded and allocated at creation.

Sparse note/trigger events still allocate small objects, as do musical harmony calculations at
events. This is **not a hard real-time or allocation-free engine**. Graph construction on a worklet
message and telemetry serialization also cost audio-thread time. Telemetry is decimated to about
20 updates per second; the scope is a short waveform snapshot, not a full-rate analyser.

The renderer reports wall-time speed and callback percentiles on the current hosted CPU. Average
speed greater than real time is insufficient to prove glitch-free live playback; tail latency,
browser scheduling, hardware drivers, GC, competing work and device buffers all matter.

## Fault containment

Validation checks versions, IDs, parameter types/ranges, registered ports, cable compatibility,
unknown node types, missing endpoints, duplicate cables, macro targets and zero-delay cycles.
The engine admits at most 256 nodes and 1024 cables. Each event output/input merge is capped at
256 events per block. Capacity limits are resource guards, not live-performance guarantees.

Every processor output is checked for nonfinite values. Audio is bounded to ±64 before downstream
processing; control is bounded to ±1,000,000 to preserve native parameter units. These boundaries
increment diagnostic counters. A throwing processor is silenced and identified by module ID.
Final stereo output passes through an 8 Hz DC blocker and a ±0.98 peak ceiling. The ceiling is a
last-resort hard clamp; it is not transparent mastering or a substitute for sensible patch gain.

## Adding a node

1. Add a descriptor to `DSP_DEFINITIONS` or `COMPOSITION_DEFINITIONS`.
2. Implement a factory case returning `process(inputs, outputs, params, ctx)`.
3. Use `param(params, key, sampleOffset)` for numbers: a live target may be a scalar or a buffer.
4. Reuse provided outputs; do not mutate inputs or upstream event objects.
5. Add focused tests for units, silence/impulse behavior, extreme values, timing or determinism.
6. Add a useful factory example and document limitations.

The editor discovers ports, controls, ranges, enum choices and parameter ports from the descriptor.
No separate UI implementation is needed for a conventional new module. Follow
[the integration contract](ENGINE-CONTRACT.md) for exact interfaces.

## Architectural decisions

| Decision | Reason | Cost accepted |
| --- | --- | --- |
| Shared JavaScript DSP | Fast portable delivery; live/offline implementation identity. | Less predictable hard real-time behavior than native/WASM DSP. |
| Native ESM, no framework | No runtime dependency install and direct source debugging. | More editor infrastructure maintained locally. |
| Block graph with sparse events | Explicit rate semantics and low event-processing cost. | Audio/control outputs occupy per-sample buffers. |
| Fixed-duration note events | Simple deterministic sequencing and bounded voice lifecycle. | No external MIDI note-off/MPE representation yet. |
| Explicit feedback memory | Safe scheduling and understandable causal loops. | One-block latency, block-size-dependent feedback sound. |
| JSON patch v1 | Diffable, inspectable and portable. | Runtime state snapshots need a future separate format. |
| Offline worker export | Responsive browser editing during renders. | WAV export currently retains full output in memory. |
| Conservative global ceiling | Pathological graphs cannot emit unbounded final floats. | Heavy clipping can sound poor and is reported. |

WASM/native audio, MIDI, plugin hosting, sample import, subpatches and automation recording were
deferred because the implemented instrument benefits more from one trustworthy core than from
unqualified adapters. No stubs advertise those features.
