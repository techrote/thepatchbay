# Make your first PATCHBAY instrument

This guide builds a small sequenced synthesizer, adds motion, and saves a reproducible composition. Allow about 15–30 minutes. With Node.js 22 or newer installed, run `npm ci` and then `npm start` from the repository folder. Open the local URL it prints. The browser must be served through localhost or HTTPS for live AudioWorklet playback.

## First, confirm playback

Choose **Glasshouse** in the patch library and press **Play**. Raise your system playback volume gradually, then move Bloom and Space. The wave display and level meters should respond. Stop before building the new graph. Cloud qualification establishes generated audio and bounded signals; your first listen establishes the actual playback experience.

## Build the signal path

Choose **New**, then **Blank canvas**, to begin an empty patch. A **Stereo Output** module is already present. Use **Add module** or press **A** to add these four modules, then drag them into a readable left-to-right arrangement:

| Module | Start with these values |
|---|---|
| Clock | Division 4; Swing 0.10 |
| Step sequencer | Root 48; Scale minor; Gate 0.65; Velocity 0.75 |
| Poly Voice | Wave saw; Attack 0.005 s; Decay 0.15 s; Sustain 0.35; Release 0.18 s; Level 0.3 |
| State Variable Filter | Mode lowpass; Cutoff 1800 Hz; Resonance 0.25 |
| Stereo Output (already present) | Gain 0.7 |

Set the transport tempo to **110 BPM**. Select each module to edit its controls in the inspector. Other parameters can remain at their defaults.

Connect output sockets to input sockets by dragging, or click an output and then its destination. Port colours show the signal domain. Make these connections:

| Source output | Destination input | What it carries |
|---|---|---|
| Clock `out` | Step sequencer `clock` | Rhythmic triggers |
| Step sequencer `out` | Poly Voice `notes` | Pitch, velocity and duration events |
| Poly Voice `out` | State Variable Filter `in` | Audio |
| State Variable Filter `out` | Stereo Output `in` | Audio, centred in stereo |

The sequencer has a separate `pitch` output for continuous MIDI-note control. Use its **out** event socket for this voice connection.

## Write a phrase

Select the Step sequencer and set eight steps to:

```json
[0, 2, 4, null, 7, 4, 2, 1]
```

These numbers are scale degrees relative to Root; they are not MIDI note numbers. In the minor scale at Root 48, degree 0 is MIDI 48, degree 2 is MIDI 51, and degree 4 is MIDI 55. Leave a step input empty for a rest. The `null` in JSON means the same thing.

Press **Play**, or **Space** while focus is outside an interactive control. You should hear a repeating phrase. Clock Division 4 produces four steps per beat: eight steps last two quarter-note beats. Try a seven-step pattern to make it travel across the four-beat bar. Increase Gate for overlap or lower it for separation. Open the filter to reveal more harmonics.

## Add modulation

Add an **LFO**. Set Rate to **0.15 Hz**, Depth to **1**, Offset to **0**, and Wave to **sine**. This moves between -1 and +1 about once every 6.7 seconds.

Click the LFO's `out` socket. Select the filter and click the purple input socket beside **Cutoff** in the inspector. The first two numeric modulation sockets are also visible on the graph module; the inspector exposes every modulatable parameter.

Select the new cable and set its signed depth to **1200**. Its destination is the `$cutoff` parameter port. The filter will move approximately from 600 to 3000 Hz:

`1800 Hz base + LFO × 1200 Hz cable depth`

Modulation is additive in the destination parameter's units and clamped to its declared range. Negative cable depth reverses the relationship. LFO Depth sets source amplitude; cable depth sets the amount contributed to this target. The source can drive other parameters at different depths without another LFO.

Press **F** to fit the graph. Select a cable and Delete to disconnect it. Undo and Redo retain graph and parameter edits. Topology and cable-depth changes restart the audio graph; ordinary module-parameter and performance-macro adjustments stay live.

## Save, reopen and render

Click empty workspace background to open the **Patch inspector**, enter a **Patch name**, choose **Save**, and keep the downloaded `.patchbay.json` file. This is your durable editable composition. Browser autosave also remembers the current patch, but exporting gives you a portable copy.

Stop, choose **Open**, and select the saved file. The graph, parameters, seed, tempo and macros return. Press Play to begin the seeded composition from the start. A saved patch stores the composition's starting state, not an exact mid-performance audio checkpoint.

Choose **Render WAV**, select a duration such as 12 seconds and a sample rate such as 48000 Hz, then render. Browser offline rendering uses the same engine in a worker. The exported WAV captures the patch from its beginning, independently of the current playback position.

The same file works at the command line. Run these commands from the repository folder, with the saved file copied there or its actual path substituted:

```sh
node tools/patchbay.mjs validate my-first-patch.patchbay.json
node tools/patchbay.mjs render my-first-patch.patchbay.json --duration 12 --rate 48000 --out renders/my-first-patch.wav
node tools/patchbay.mjs analyze renders/my-first-patch.wav
```

Replace the filename with the file you saved. For deterministic comparison, render twice with the same patch, engine version, seed, sample rate and block size. WAV hashes should match within the same runtime.

## Take it somewhere personal

Try swapping Poly Voice for **Plucked String**, keeping the event and audio routes. Put a **Tape Delay** between the filter and output. Replace the sequencer with **Bounded walk** for a seeded melody, or place **Chord garden** before Poly Voice for harmony. Give each change a few bars before deciding whether it belongs.

For more structured examples, explore Clockwork Orchard (chords and arpeggiation), Rust Circuit (triggered filter motion), Memory Loom (musical mutation) and Tidal Garden (the instrument's measured audio influencing composition). See [Factory catalogue](FACTORY.md) and [Composition and time](COMPOSITION.md).
