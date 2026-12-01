# PATCHBAY editor

The editor is a dependency-free browser application built from DOM controls, SVG cables and a small Canvas waveform monitor. It uses the same versioned patch documents and node registry as the offline renderer. No remote fonts, analytics, account or hosted service are involved.

## A workspace for music

The library at the left contains factory compositions and the module browser. The central workspace contains the graph, and the inspector at the right exposes the selected module, cable or patch. Performance macros and the actual output monitor sit beneath the graph. **Glasshouse** is the initial composition on a fresh browser session.

Press **Play** to initialize browser audio. This user gesture is required by browser playback rules. Stop resets transport; the next Play recreates the composition from its saved seed. The monitor volume affects listening only, and is deliberately separate from the patch’s output gain and offline WAV export.

The design targets desktop and laptop screens. At narrow widths, the instrument retains a 760-pixel minimum workspace and scrolls horizontally rather than collapsing graph controls into inaccessible touch targets. Physical touchscreen feel and mobile audio behavior are not established by cloud qualification.

## Graph gestures

Use **Add module**, the **A** key, the Modules sidebar, or a double-click/right-click on an empty workspace area to open or use the module browser. A module is added at the workspace centre or the contextual insertion point.

Drag a module’s header or body to move it. Shift-click selects several modules; Shift-drag on the background draws a selection rectangle. Dragging the background pans; the wheel pans, and Ctrl/Command-wheel zooms around the pointer. **F** fits the full graph. The bottom-right buttons provide zoom and fit controls without keyboard gestures.

Connections can be made by dragging a socket to another socket or by clicking the two endpoints. Compatible destinations are highlighted while a cable is pending. Escape cancels. Modules and sockets retain keyboard focus; Enter or Space on a socket starts or completes a connection without triggering transport.

| Signal | Colour | Meaning |
| --- | --- | --- |
| Audio | Pale green | Sample streams, summed at inputs |
| Control | Lilac | Modulation and control signals |
| Event | Amber | Notes with pitch, velocity and duration |
| Trigger | Teal | Clocks and rhythmic impulses |

The editor previews type compatibility and uses engine validation before accepting a new cable. This rejects duplicate connections, incompatible ports and zero-delay cycles with a visible explanation. Deliberate feedback needs a **Feedback memory** or **Control memory** module.

Click a cable to inspect its source and destination or remove it. Audio/control cables expose signed gain. Parameter-modulation cables expose signed **depth in parameter units**. Cable edits rebuild the graph and restart the seeded timeline.

## Modulation and performance

Select a module to see all its parameters. Every modulatable numeric parameter has a purple input socket in the inspector. Click that socket and then a control or audio output, or begin at an output and select the destination module while the cable remains pending. The graph shows the first two numeric modulation sockets and all currently connected parameter sockets, keeping unconnected controls compact.

Modulation follows `base + source × depth`, then clamps to the parameter’s declared range. For example, a bipolar LFO at depth 1 through a cable gain of 500 moves cutoff by up to ±500 Hz. A negative cable depth reverses polarity. Input and output ports remain distinct from parameter sockets.

The diamond beside a numeric parameter pins it to the performance dock. New macros use the parameter’s range and logarithmic scale where appropriate. Factory macros can control several parameters at once; their names, targets and ranges are visible through the dock’s **Manage performance controls** button. This dialog supports renaming and removing macros. Editing multi-target mappings or custom target ranges is currently done in the inspectable patch JSON.

Parameter sliders, numeric entries and macros use live host parameter messages. Structural graph edits rebuild the engine. Undo and redo retain up to 80 patch snapshots. One continuous pointer gesture is normally a single history action. Duplicating a selection copies its internal cables, while deleting modules prunes dangling cables and affected macro targets.

## Sequencing

The Step sequencer has a dedicated motif grid in its inspector. Each cell is a scale degree; leave a cell blank for a rest. The plus and minus buttons change sequence length. Root, scale, probability, gate, velocity, direction and ratchet controls remain ordinary module parameters.

Other numeric-array parameters use editable JSON arrays. The Euclidean inspector shows the pulse distribution and rotation, using the same distribution rule as the engine.

The bar/beat display is an **estimate from processed frames and current BPM**, not a sample-accurate transport telemetry stream. A sequencer step highlight is shown only for a directly connected, unswung Clock with a deterministic traversal direction. It is disabled after live tempo edits until transport resets. Clocks behind other rhythmic processors and random directions deliberately do not show a guessed step. Audio timing remains owned by the engine and is independently tested.

## Saving and rendering

The current workspace autosaves to this browser’s local storage after a short debounce. If that storage is full or unavailable, the status bar asks you to export. A malformed saved session does not replace the working factory fallback. Autosave is a convenience, not a substitute for exported versions.

**Save** downloads a `.patchbay.json` file containing the graph, parameters, seed, transport, macros and workspace position. **Open** and file-drop onto the graph accept a valid patch JSON up to 2 MB. Validation runs before replacing the current state. Imported text is placed in DOM text nodes, never interpreted as HTML.

**Render WAV** opens a duration, sample-rate and seed dialog. Browser renders are limited to 120 seconds. The render runs in a worker using a snapshot of the patch at the instant Render is pressed, so subsequent edits cannot change its identity or audio. The file downloads when ready; the dialog also provides an audio preview and peak/RMS/finite-sample measurements. Closing the dialog does not cancel an in-flight render. Object URLs for previews are released when replaced or closed.

Rendered files use the patch output gain. Monitor volume is not included. All renders start at frame zero; this is a deterministic bounce rather than a recording of live knob movements. Use the CLI for longer renders and additional analysis.

## Keyboard reference

| Key | Action |
| --- | --- |
| Space | Play / stop, when focus is outside an interactive control |
| A | Add a module |
| F | Fit the graph |
| + / − | Zoom |
| Shift-click / Shift-drag | Extend selection / marquee selection |
| Ctrl/Command + A | Select all modules |
| Delete / Backspace | Delete selected modules or cable |
| Ctrl/Command + D | Duplicate selected modules |
| Ctrl/Command + Z | Undo |
| Ctrl/Command + Shift + Z, or Ctrl/Command + Y | Redo |
| Ctrl/Command + S | Export patch JSON |
| Ctrl/Command + O | Import patch JSON |
| Escape | Cancel a cable or clear selection |
| ? | Open the built-in guide |

Text fields keep normal text editing behavior. Space and Enter on focused buttons keep their native activation behavior. Browser-level shortcut conflicts can vary by operating system; every principal action also has a visible control.

## Engineering and qualification

`src/ui/model.js` contains browser-independent history, selection transformations, connection previews, parameter scaling and viewport geometry. Its tests cover independent undo snapshots, redo invalidation, bounded history, deletion/duplication invariants, legal signal-domain conversions, structural modulation rejection, logarithmic parameter mapping, anchored zoom and filename normalization.

`src/ui/graph.js` owns graph geometry and pointer interactions. `src/ui/app.js` owns application state, inspector controls, library, persistence, audio host messages and dialogs. `src/ui/dom.js` builds safe DOM elements and code-native icons. `style.css` contains the full responsive visual system. No third-party editor or UI framework is required.

The live waveform and stereo meters use actual host output samples. No simulated node-activity animation is presented as measured signal activity. DSP load is displayed only when the host reports a measured value; otherwise the UI shows an unavailable marker. Browser acceptance results belong in the mission’s qualification evidence. UI implementation and pure-model tests do not establish subjective sound quality, physical latency, MIDI operation or owner interaction acceptance.
