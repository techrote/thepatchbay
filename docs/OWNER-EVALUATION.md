# PATCHBAY owner evaluation

This guide separates a useful listening session from automated qualification. Cloud tests prove
specific numerical properties. They do not establish subjective musical quality, audio-device
latency, glitch-free operation on your computer or the feel of editing a patch.

## Open the instrument

Install **Node.js 22 or newer** if necessary. From a repository checkout, run `npm ci`, then
`npm start`. On Windows, `start-patchbay.cmd` also starts the server directly. Open
**http://127.0.0.1:4173** in Firefox, Chrome or Edge. Keep the terminal open while using PATCHBAY.
Stop the server with Ctrl+C. The app needs a local server or HTTPS; opening `index.html` by itself
does not provide the required module/audio context.

If evaluating a GitHub Actions artifact, extract its complete `dist` folder, run the launcher
inside that folder, and open the same address. The source checkout includes the command-line tools;
the static application package includes its small launch server.

Start at a comfortable monitor volume, press **Play**, and use **Stop** before changing your audio
output device. Monitor volume affects playback only; exported WAV levels come from patch gains.

## Five-minute smoke test

- Begin with **Glasshouse**. Press Play and check that the scope and stereo level meters move.
- Move its four performance controls slowly. Changes should remain responsive and the engine
  should continue playing.
- Select a module to inspect its parameters and port types. Press **F** to fit the graph.
- Stop and play again. The same patch seed starts the same composition from the beginning.
- Load **Rust Circuit** for an immediate sequenced bass contrast, then **Clockwork Orchard** for
  voice-led chords and an independently clocked FM arpeggio.

Record any audible clicks, bursts, dropouts, uncomfortable resonances or controls whose names do
not match their apparent effect. Audio quality remains a listening judgement even when all meters
and automated checks are green.

## Fifteen-minute instrument test

Explore the factory browser by category. Choose a rhythmic patch, a harmonic patch, a continuous
texture and a patch with physical-model voices. The [factory catalogue](FACTORY.md) explains the
musical intent and performance controls of each.

For each patch, inspect a voice and an effect, change a parameter, mute a route by setting its
gain to zero where applicable, disconnect and reconnect an audio cable, and use Undo to recover.
Try dragging several Shift-selected modules together and zooming around the mouse position.
Switch patches while playing and check that the transition is bounded and the new patch restarts.

For a graph with many cables, select a node or cable to isolate the relevant route visually.
Check that incompatible ports are explained and a direct feedback loop is rejected. A deliberate
loop must cross an explicit Feedback memory or Control memory module.

## Thirty-minute creative test

Follow [Make your first patch](FIRST-PATCH.md). Build a clock, step sequencer, polyphonic voice,
filter and output chain. Add an LFO to the filter cutoff parameter and adjust the cable depth.
Choose a root and scale, edit the motif, and try a second clock division for a contrasting rhythm.

Save the patch to JSON. Load a different factory instrument, then reopen your saved file. Confirm
the graph, parameters, macro mappings, tempo, seed and node positions return. Render ten seconds
to WAV in the browser and open it in your normal audio player. The browser render runs in a worker;
it should not lock up the editor.

The local autosave restores your most recent workspace in that browser. Exported JSON is the
portable source of truth; browser storage can be cleared or unavailable.

## Generative comparison

**Tidal Garden** demonstrates bounded acoustic/compositional feedback. **Memory Loom** exposes a
seeded evolving register. **Meridian Bells** and **Glasshouse** use remembered or constrained melodic
processes. Run a patch for at least two minutes: a four-second test cannot reveal a long-form arc.

From the same checkout and runtime, render this factory example twice with identical settings:

```sh
node tools/patchbay.mjs render glasshouse --duration 20 --rate 48000 --seed 4242 --out renders/take-a.wav
node tools/patchbay.mjs render glasshouse --duration 20 --rate 48000 --seed 4242 --out renders/take-b.wav
```

To compare your edited composition, export it and replace `glasshouse` in both commands with
the saved JSON path. The printed SHA-256 values should match. Change the seed and repeat for a generative patch; its
structure should remain recognizable while event choices or stochastic timbres change. For a
fully deterministic oscillator-only patch, changing an unused seed need not change the audio.

Saving during playback stores the composition's starting configuration, not the current sample,
random cursor or reverb tail. Manual edits made at different wall-clock moments will produce
different live performances. Offline reproducibility does not include those unsaved performances.

## Technical test

```sh
npm test
npm run build
node tools/patchbay.mjs validate --all
npm run qualify
node tools/patchbay.mjs benchmark --seconds 8 --out renders/my-benchmark.json
node tools/patchbay.mjs render rust-circuit --duration 20 --out renders/rust-circuit.wav
node tools/patchbay.mjs analyze renders/rust-circuit.wav
```

Qualification checks for finite output, nonzero energy, DC, clipping, graph bounds, event overflows,
node failures and identical repeated renders. The benchmark command above measures synthetic
1/4/8/16-lane graphs; supply a factory ID after `benchmark` to measure one instrument. Benchmarks
measure the machine running Node, with
a warm-up period and callback percentiles. They do not measure browser/device round-trip latency.

## Useful evaluation notes

Record the patch ID, seed, exported JSON, browser/version, OS, audio output device, sample rate,
approximate listening level and steps that reproduced a problem. A ten-second WAV of the same
patch helps separate a deterministic engine defect from browser or device playback behavior.

Useful first-release questions: Which factory patches are immediately musical? Which macro
ranges need narrowing? Are ports and modulation units understandable? Does constructing a new
instrument feel direct? Which sounds deserve deeper synthesis rather than more module types?

External MIDI, MPE, plugin hosting, live audio input, sample import, automation recording and saved
running-state snapshots are not implemented in GENESIS-001. The current evaluation should focus
on the completed graph instrument and seeded composition workflow.
