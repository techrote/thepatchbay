# Composition and musical time

PATCHBAY uses one graph for timing, note events, continuous control and sound. Clock modules emit impulses with exact sample offsets. Composition modules turn those impulses into notes; voices interpret each note as pitch, velocity and duration. Audio and control buffers share the block schedule, so a note can excite a voice and a triggered filter envelope at the same sample.

## Time and events

Tempo is measured in quarter notes per minute. Clock **Division** is pulses per quarter note. At 120 BPM, Division 4 emits eight pulses per second. Division 0.25 emits once per four quarter notes. Fractional divisions are valid: Small Hours uses 4 and 4.02 to create gradual phase displacement. Different step counts produce polymeter without separate transport timelines.

Each pulse contains `offset`, `index`, `beat`, `value` and `interval`. Offset is an integer sample within the block. Interval is the unswung spacing in seconds, retained by rhythm filters. Value carries a downbeat accent (1 on the bar boundary; 0.85 otherwise). Every second pulse is delayed by Swing times one pulse interval. A pair retains its total duration.

Constant-tempo tick positions use an anchored beat/frame relationship rather than accumulated rounded intervals. A tempo change anchors the current beat at the new sample position. This preserves phase while upcoming spacing changes. Tests compare every tick over two minutes to its closed-form position, compare 37-frame and 128-frame processing, and check a tempo change mid-beat.

Notes contain fractional MIDI pitch, velocity in 0–1, and duration in seconds. Note durations are capped at 120 seconds, including very slow clocks with long gates. A sequencer's **Gate** is a ratio of its incoming clock's nominal interval. Gate 0.5 leaves a gap; Gate above 1 permits overlap. Euclidean gates retain the original interval, so thinning a rhythm does not silently lengthen its notes.

Ratchets and strums schedule absolute sample frames in bounded pending queues. Notes landing in a later block are retained and emitted with correct local offsets. Outputs are sorted after combining new and pending notes. Tests place these expansions at block ends and verify all later onsets.

## Module vocabulary

| Module | Inputs and outputs | Musical role |
|---|---|---|
| Clock | Trigger out; phase control | Precise pulses, swing, fractional divisions, phase offset |
| Euclidean rhythm | Clock → trigger; value control | Evenly spaced pulses, rotation, probability |
| Step sequencer | Clock → notes; pitch control | Scale-degree pattern, rests, direction, probability, ratchets |
| Bounded walk | Clock, bias → notes and pitch | Reflecting walk, gravity, eight-slot memory |
| Tonal orbit | Clock, tension → notes, pitch, state | Weighted motif transitions and phrase cadences |
| Memory loom | Clock → notes, pitch, voltage | Seeded rotating bit register with mutation |
| Probability gate | Triggers/notes, density → matching streams | Seeded thinning scaled by density |
| Chord garden | Notes → notes | Quality, inversion, spread, voice leading, strumming |
| Arpeggiator | Chord notes and clock → notes and pitch | Chord traversal, 1–4 octaves, four directions |
| Pitch quantizer | Notes/pitch → quantized equivalents | Built-in/custom scales with fractional MIDI |
| Motif prism | Notes → transformed notes | Phrase-level octave displacement and reflection |
| Arc conductor | Clock, energy → density, tension, transpose, transition trigger | Musical state trajectory with acoustic feedback |
| Macro voltage | Control out | Constant voltage for control relationships |

### Step editing

The `pattern` parameter contains scale degrees. `[0,2,4,null,7,4,2,1]` plays a tonic–third–fifth shape, a rest, then a higher continuation. Intervals come from the selected scale. Negative degrees are valid; `null` is a rest. Pattern length sets the repeating meter. Directions are forward, reverse, pendulum and seeded random. Pendulum avoids duplicate endpoints. The `pitch` output holds the most recent played note.

The editor provides a step grid; saved patch JSON exposes the same pattern array. The schema and engine support up to 256 entries, and every imported entry participates in playback. The editor's add-step control builds sequences up to 64 entries; larger imported arrays remain visible and editable. Event routes connect to voice `notes` inputs. Continuous `pitch` uses MIDI-note units; direct frequency parameters use Hz.

The Arpeggiator captures notes sharing an onset as one chord. Feed unstrummed Chord garden events into it; a strummed stream is captured one onset at a time. Its Root parameter controls the starting minor triad until an incoming chord replaces that fallback.

### Harmonic fields

Built-in scales include major, natural and harmonic minor, Dorian, Phrygian, Lydian, Mixolydian, major/minor pentatonic, whole tone, chromatic and just major. Utilities handle negative degrees and fractional values. Chord qualities include triads, suspended chords, fifths, sixths, sevenths and quartal stacks. Voice-leading searches inversions and octave shifts to minimize displacement from the previous chord. This is a local movement heuristic; harmonic taste remains an owner judgement.

Custom scales are comma-separated cents from the root, excluding the repeating endpoint. **Period** gives that endpoint in cents. `0,150,350,700,1050` with Period 1200 creates a five-note octave scale. Paper Moons uses seven equal divisions of a 1901.955-cent tritave. Fractional MIDI events preserve these pitches through synthesis. Changing Period on a named scale stretches its interval positions proportionally; named scales use their standard tuning at Period 1200. Conventional chord intervals, inversion and arpeggiator octave expansion remain twelve-semitone operations; use scale-degree sequencing or quantization for a fully custom tuning composition.

## Structured generative behaviour

Each processor has a random stream derived from the patch seed and stable node ID. One module cannot consume another's sequence. Reordering independent nodes does not alter their choices. Restart reconstructs the streams. Saving preserves the starting seed and composition parameters, rather than a mid-performance random cursor; reload and Play begins the composition again.

**Bounded walk** combines local motion with a centre of gravity. Its eight-slot memory periodically repeats remembered notes. A live bound change clamps old memories into the new range; a regression covers this edge case.

**Tonal orbit** keeps a finite motif-state index. Continuity favors the next state, Tension controls the reach of alternatives, and Cadence controls tonic selection at phrase boundaries. The normalized `state` control exposes the current state.

**Memory loom** rotates a 4–24-bit register. Mutation zero repeats the register cycle. Seeded bit flips gradually alter it; the low eight bits map to a scale-degree field. Density controls whether a pitch becomes a note. The voltage remains available for timbral motion. The Memory Loom factory routes it to a wavefolder, coupling musical memory to timbre.

**Motif prism** chooses reflection and octave displacement once per phrase. Notes in the phrase share a transformation. Register bounds fold displaced notes back by octaves. Chromatic Moss follows it with a quantizer so the changed phrase returns to its chosen scale.

**Arc conductor** has four states with distinct density, tension and register. Normal transitions visit growth, activity, intensity and retreat; Variation permits bounded alternatives. Measured energy above a threshold can favor retreat according to Response. Tidal Garden closes `voice → follower → controlDelay → conductor`. Explicit memory breaks the cycle; state changes remain clocked and bounded. This is an amplitude-informed process. Spectral scene understanding and autonomous aesthetic evaluation are not implemented.

## Determinism, limits and qualification

Reproduction requires the same patch, seed, engine version, sample rate and block size. Clock positions are block-size invariant; explicit one-block feedback intentionally depends on that size. Floating-point identity across JavaScript engines is not guaranteed. Source events are read-only. Each event output and pending expansion queue is capped at 256 entries. Dense expansion drops later notes instead of growing without bound; normal factory renders should report zero dropped events.

Run `node --test tests/composition.test.mjs` for musical-time and generator properties. Full qualification adds graph validation, audio rendering and signal analysis. Timbral quality, phrasing, perceived loudness and musical value still require listening. Factory descriptions state design intent.

Potential next work includes automation lanes, explicit live note-off streams, learned transition matrices, performance snapshots, subpatches and non-octave chord intervals. Dynamic graph mutation was not added: retained experiments alter bounded musical state while routing stays stable.

## Research and attribution

The pulse module is an original modular-arithmetic implementation of maximally even spacing, with rotation exposed explicitly. Mathematical and musical context: Godfried Toussaint, [The Euclidean Algorithm Generates Traditional Musical Rhythms](https://archive.bridgesmathart.org/2005/bridges2005-47.html), BRIDGES 2005, pp. 47–56; [author-hosted paper](https://www-cgrl.cs.mcgill.ca/~godfried/publications/banff.pdf). Tests check pulse counts and cyclic gap balance. No named traditional rhythm is claimed for a particular rotation. Other composition processes and all twenty factory compositions were implemented for PATCHBAY in this mission.
