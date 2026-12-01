# PATCHBAY DSP laboratory

PATCHBAY's 24 DSP and modulation nodes share one JavaScript implementation between browser
and offline render. They write preallocated buffers and maintain bounded state. These are
original implementations of established algorithms. Cloud tests establish numerical properties;
listening quality and physical latency require owner evaluation.

## Synthesis inventory

| Node | Implementation |
|---|---|
| Oscillator | Sine, corrected saw/pulse, additive triangle/organ/glass; absolute MIDI pitch, phase modulation, pulse width. |
| Noise | Seeded white, three-band pink-like or leaky brown noise. Pink is an approximation, not calibrated 1/f. |
| Poly Voice | Six waveforms, ADSR, note duration, detuned pair; up to 16 voices, quietest/oldest stealing. |
| FM Voice | Two operators, ratio, index, transient brightness and bounded feedback; up to 16 voices. |
| Plucked String | Karplus–Strong fractional delay, seeded excitation, one-pole damping; up to 16 voices. |
| Modal Matter | Six decaying sinusoidal modes; metal/wood/glass ratios; up to 12 voices. |
| Drum Voice | Kick/snare/hat/tom/clap from pitch envelopes, filtered noise and burst envelopes; eight overlapping voices. |

Saw/pulse use polynomial correction at discontinuities, following the PolyBLEP family in
[Välimäki and Huovilainen, Antialiasing Oscillators in Subtractive Synthesis](https://ieeexplore.ieee.org/document/4117934).
The finite additive timbres omit modes reaching Nyquist. Arbitrary FM, pulse-width modulation
and nonlinear processing can still alias. High FM index and folding produce digital texture.

Notes use floating MIDI pitch, including fractional semitones. Conversion is
`440 * 2 ** ((note - 69) / 12)`. Oscillator `pitch` replaces frequency with absolute MIDI pitch;
`fm` shifts phase with `fmDepth` in radians. Poly Voice/FM Voice obey note duration, then
release. Attack is linear, decay exponential, release a finite quadratic ramp. Timing controls
are sampled per block; amplitude/modulation can vary per sample. Pluck/modal decay independently
of note gate duration. Extreme voice stealing is bounded but may create discontinuities.

String damping contributes phase delay, compensated approximately by a fractional loop length.
The A3 fixture checks its fundamental within 1%; not every pitch/brightness combination is
concert-grade. Foundation: Karplus and Strong, Computer Music Journal 7(2), 1983; see
[CMU's physical modelling chapter](https://www.cs.cmu.edu/~15322/book/ch12/01.html).

## Processing inventory

| Node | Controls and design |
|---|---|
| State Variable Filter | Low/high/band/notch; cutoff/resonance/drive; trapezoidal integrators and saturated input. |
| VCA / Ring | Audio multiplied by CV, ring input and gain; missing modulation inputs are unity. |
| Four Channel Mixer | Four signed channel gains and master level. |
| Saturator | Tanh, hard clip or bit/sample reduction; drive/mix/bits/hold. |
| Wavefolder | Sine folding, bias compensation and wet/dry mix. |
| Tape Delay | Fractional read, 35 ms delay slew, damped feedback to ±0.94, nonlinear write bound. |
| Room | Stereo four-comb banks, two allpass stages/channel, mono fold-down. |
| Chorus | Delay centred at 12 ms, sine excursion up to 8 ms. |
| Compressor | Peak detector, 6 dB soft knee, smoothed gain and makeup; no lookahead. |
| Stereo Pan | Constant-power sine/cosine panning. |
| Stereo Output | Adds centred mono and independent left/right inputs before engine protection. |

The filter follows the integrator approach in
[Zavalishin, The Art of VA Filter Design](https://www.native-instruments.com/fileadmin/ni_media/downloads/pdf/VAFilterDesign_2.1.2.pdf).
Coefficients refresh on a global 16-sample cadence to reduce tangent evaluations. Resonance
is limited to 0.97, cutoff to 45% of sample rate. Cutoff modulation is therefore control-rate,
even when its source is audio-rate. This is a deliberate performance/quality choice.

Room uses the established parallel-comb/allpass Schroeder family with original delay values
and buffer management; see [Stanford's STK reference](https://chuck.stanford.edu/doc/reference/ugens-stk.html).
Delay time slews with pitch glide. Room size changes comb lengths per block and may produce a
transient when moved abruptly; use decay/damping/mix for continuous gestures. Effects' internal
feedback does not require graph feedback cables.

## Modulation inventory

| Node | Behavior |
|---|---|
| LFO | Sine, triangle, saw, square or seeded random hold; rate, signed depth, offset, initial phase. |
| Triggered Envelope | Retriggerable attack/decay from trigger value or note velocity. |
| Envelope Follower | Audio magnitude to control, independent attack/release/gain. |
| Slew | Independent rise/fall one-pole smoothing. |
| Scale + Bias | Scale/offset, optional quantization, minimum/maximum clamps. |
| Sample & Hold | Capture control on trigger, or draw seeded random values if disconnected. |

Control values have ordinary units. A normalized LFO connected to `$cutoff` with cable gain
900 moves a 1,500 Hz base cutoff approximately between 600 and 2,400 Hz. Negative gains invert.
Runtime adds modulation routes and clamps to parameter ranges. `envelope` → `vca.cv` creates
primitive articulation. `follower` → `controlDelay` → composition density creates causal
acoustic-to-compositional feedback. Ordinary zero-delay cycles are rejected.

## Real-time work and bounded state

Sample loops allocate no arrays/objects. Voice pools and delay memory are allocated on graph
compilation. Notes reuse voice slots; string excitation fills an existing buffer at note onset,
so its extra CPU cost is bounded but concentrated. Noise never uses `Math.random()`.

At 48 kHz, the maximum string pool reserves about 154 kB of delay memory, Tape Delay about
403 kB and Room about 118 kB. These are per-node reservations even when silent. Recursive
filters flush tiny values to zero. Sparse events retain exact sample offsets. The graph
runtime owns routing, output sanitation, event caps and master protection.

## Automated evidence

`node --test tests/dsp.test.mjs` checks sine pitch/RMS/DC, PolyBLEP error versus a finite
Fourier reference, waveform bounds, sample-offset articulation, finite releases, voice
stealing, deterministic seeds, A3 string pitch, selected instrument decay, filter extremes,
delay timing, stereo reverb, constant-power pan, control timing, compression and block
partition independence. All 24 node defaults and numeric extrema are checked for finiteness.

Nonzero RMS is not proof of musical usefulness. Factory qualification adds whole-composition
analysis and deterministic hashes. Same-runtime equality is tested; cross-JavaScript-engine
byte equality is not asserted.

## Honest limitations and next work

There is no sample import, granular sampler, wavetable import, oversampled nonlinearity,
lookahead limiter, plugin hosting or physical audio input. Additive timbres are not an imported
wavetable library. FM feedback is a local one-sample recurrence, not a zero-delay graph solver.
Hard clipping/folding/high FM can alias. Voice stealing can click at extreme density. Reverb
size changes may click. Factory balance should avoid reliance on the safety ceiling; it is
fault containment, not mastering.

Next work: owner listening and preset balancing, smooth stealing, optional oversampling for
nonlinear nodes, broader string intonation fixtures, calibrated noise, and profile-driven
kernel optimization where real workloads justify it.

## Measured optimization and macro audit

`dsp-optimization.json` records hoisted invariant voice increments and shared modulation reads.
Nine frozen four-second renders retained identical PCM. Alternating 16-voice microbenchmarks
measured FM median 520.37 → 297.97 ms for 2,000 blocks; saw 128.21 → 124.44 ms was noisy and
marginal. The source fingerprint precedes formatting and an independent live-LFO-phase fix.
These host measurements do not establish audio-device capacity.

`factory-macro-audit.json` covers 340 four-second 48 kHz renders: every binary macro endpoint
combination plus defaults for all 20 patches. Every case has nonzero finite output, no master
limiting, runtime faults, event overflow or internal bounding. This does not cover all macro
trajectories, seeds or long-term behavior. Weather Station's deliberate bit-reduced noise
extreme has a large adjacent-sample change; this metric alone does not establish a click defect.

The whole graph is not allocation-free. Bounded sparse event processing allocates note/event
objects and arrays; disconnected DSP event inputs may allocate small empty arrays per block.
Garbage collection, browser scheduling and graph replacement can affect deadlines. Bounded
DSP loops/storage are not a hard real-time guarantee. Polyphonic pitch/detune/envelope timing
are block-rate; level, pulse width and FM controls are signal-rate. Abrupt waveform choices,
steals and room-size changes may click.
