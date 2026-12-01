# Qualification evidence

The complete extended qualification passed in [GitHub Actions run 46554335885](https://github.com/techrote/thepatchbay/actions/runs/46554335885) on 1 December 2026. The tested revision is `88b0c78926b442d82e02f99f68ada56196665561`; application files are unchanged from `dbd6336012667921a189d7782eb37e28d80641f9`. Later report and screenshot commits do not alter that application source.

## Recorded results

| Evidence | Scope and result |
| --- | --- |
| [acceptance.json](acceptance.json) | Overall record: three successful jobs, 87/87 tests, clean checkout/build, source fingerprint, browser results and limits. |
| [ci-record.json](ci-record.json) | Exact checkout revision, Node version, 46-file build manifest, individual file hashes and clean working-tree observation. |
| [factory.json](factory.json) | All 20 defaults rendered for eight seconds at 48 kHz and reproduced in full. All technical checks passed. |
| [longform.json](longform.json) | Tidal Garden, Night Transit and Still Current: 90 seconds each, each complete take reproduced exactly. |
| [Factory macro audit](../factory-macro-audit.json) | 340 four-second cases: all 16 endpoint combinations and defaults for each patch. Zero failures, limiting or silent cases. |
| [benchmark.json](benchmark.json) | Complete 25-case serial CI benchmark on EPYC 9V45 / Node 22.23.5. All cases runtime-fault-free; timing remains environment-specific. |
| [benchmark-initial.json](benchmark-initial.json) | Intact earlier EPYC 9V74 measurement. Later local timing summaries and their preservation limits are identified in the performance guide. |
| [Chromium audio](browser/audio-chromium.json) / [Firefox audio](browser/audio-firefox.json) | Three actual AudioWorklet/reference comparisons per browser, zero maximum error after the intentional startup fade; host and Worker checks passed. |
| [Chromium editor](browser/product-chromium.json) / [Firefox editor](browser/product-firefox.json) | Thirteen product checks per browser, including live transport, graph edits, undo, JSON and WAV downloads, sequencing and autosave. |
| [Initial browser acceptance](browser/acceptance-initial.json) | Provenance of the first fully passing dual-browser run at `dbd6336`, retained separately from the extended run. |
| [Reference audio analysis](reference-audio/) | Signal measurements and SHA-256 hashes for the three 20-second evaluator recordings. WAV files are distributed in the CI artifact. |

The engine source fingerprint for the extended run is `7ced6c90f653a8db3ec45013bd73c20d2a68a1d6d41387d11ab27043e9d49dbe`. Reports list constituent source hashes. Macro reports also identify their exact factory documents. Browser records identify Chromium 141.0.7390.37 and Firefox 142.0.1; CI supplied a stereo, clocked PulseAudio null sink. No physical audio device was used.

## Exact instrument commands

The workflow began with a fresh checkout and Node 22:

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

Both build and qualification validate every factory. The separate `node tools/patchbay.mjs validate --all` command also passed during the fresh local checkout. Rendering computes analysis and writes a JSON sidecar; `node tools/patchbay.mjs analyze renders/glasshouse.wav` reanalyses a saved PCM WAV independently.

Browser commands, Playwright installation and virtual-output preparation are recorded in [Audio host](../AUDIO-HOST.md) and the [workflow](../../.github/workflows/qualification.yml). The evidence emitter places bounded Base64 records in CI logs as a recovery path in addition to normal artifacts; it does not alter audio or qualify a failed report as successful.

## Owner package and retention

The [evaluator artifact](https://github.com/techrote/thepatchbay/actions/runs/46554335885/artifacts/15442752757) contains the static application and launchers in `dist/`, 20 editable factory JSON documents, the three reference WAVs in `renders/`, and complete reports. Extract the whole archive. Install Node.js 22 or newer, open `dist/`, and run its launcher or `node tools/serve.mjs`.

Artifacts have 30-day retention and this package is scheduled to expire on 31 December 2026. The repository retains the reports, source and [reviewed screenshots](../screenshots/); another workflow run regenerates the package.

## Interpretation and unsuccessful attempts

Numerical evidence establishes bounds, determinism and specified interactions. It does not establish subjective music quality, device latency, acoustic output, unlimited capacity or dropout-free performance. The [performance guide](../PERFORMANCE.md) retains both faster and more jittered measurements rather than pooling different hosts into a universal capacity claim.

An earlier browser setup failed on an incompatible moving Ubuntu image; pinning Ubuntu 24.04 resolved installation. Firefox initially passed offline DSP but stalled without a real-time audio backend; the clocked virtual sink resolved the tests, and the application gained a bounded startup deadline. During final local qualification, one long-form process was terminated after two passing patches, and a standalone retry ended with SIGKILL without stderr. The cause was not established. The same complete long-form command subsequently passed in extended CI. These unsuccessful attempts are retained in the acceptance record rather than counted as passes.
