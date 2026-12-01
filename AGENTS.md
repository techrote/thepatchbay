# PATCHBAY engineering

Maintain a functioning instrument. The browser and CLI use the same deterministic engine.
No external runtime dependency, remote fonts, telemetry, or network service is required.
Audio and physical acceptance must not be inferred from cloud tests.
Run `npm test`, `npm run build`, and `npm run qualify` for engine changes.
Use sparse event processing and reusable buffers; avoid allocation in sample loops.
All algorithms and factory compositions must be original or explicitly attributed.
Keep source modules usable in both native browser ES modules and Node 22+.

GENESIS-001 ownership: principal owns engine compiler/runtime, tooling, integration,
qualification and top-level documentation. DSP agent owns src/audio/dsp.js and DSP tests/docs.
Composition agent owns src/composition, src/factory and composition tests/docs. Editor agent
owns index.html, src/ui, style.css and editor documentation. Shared contracts are authoritative.
Agents share one checkout and branch. Principal commits; agents do not change branches.
