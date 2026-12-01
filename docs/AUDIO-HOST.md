# Browser audio host

The editor uses `AudioHost` to own an AudioContext, AudioWorkletNode and master gain. The
worklet runs the same graph engine as the CLI. Live playback requires localhost or HTTPS.
The editor requests playback from an explicit Play action.

## Transport and resource ownership

Initialization is shared by concurrent requests. Every Play, Stop or patch load advances a
transport generation. Only the latest generation may publish a playing state. Superseded
operations resolve as cancelled, preventing late initialization from undoing Stop. A patch
selected while Play initializes inherits the latest intended playback state.

Stop immediately clears UI meters and ignores queued telemetry. The worklet fades to silence
in 12 ms; graph replacement fades/crossfades over 15 ms. Numeric parameter changes update the
current engine. Topology replacement restarts transport at frame zero; musical state does not
transfer between compilations.

Initialization failures close partial resources. Fatal processor failures remove the node and
permit a new Play to rebuild resources. Graph node faults are isolated; processor diagnostics
are bounded and deduplicated. Disposal cancels requests, closes resources and prevents late
initialization from resurrecting them.

Browser WAV rendering uses an independent module Worker. One render may run at a time, up
to 120 seconds. Worker failure rejects the render and permits recreation on a later request.

## State-machine tests

`node --test tests/audio-host.test.mjs` covers concurrent initialization, Stop before ready,
latest-load ordering, cleanup/retry, disposal, fatal recovery, stale telemetry, actual worklet
fade equivalence, sustained stop silence, obsolete commands, bounded errors and fatal silence.
The host uses a small browser-shell mock; worklet tests run the actual processor class.
These tests prove their state transitions, not actual browser acceptance or device output.

## Optional browser qualification

The normal build/test requires no npm dependencies. Browser qualification additionally needs
Playwright and its matching browser:

```sh
npm install --no-save --package-lock=false playwright@1.56.1
npx playwright install firefox
npm start
```

Then, in another terminal:

```sh
node tools/verify-audio-browser.mjs --browser firefox --out renders/browser-firefox.json
```

`--browser chromium` is also supported with the matching browser installed. Existing tools
can be selected using absolute file paths in `PATCHBAY_PLAYWRIGHT_MODULE` and
`PATCHBAY_BROWSER_EXECUTABLE`. `--url` selects another PATCHBAY server; `--help` lists options.

The harness processes Glasshouse, Rust Circuit and Clockwork Orchard through a real
AudioWorklet inside OfflineAudioContext. Both channels are compared to browser-main-thread
GraphEngine after the deliberate 720-frame fade at 48 kHz, with maximum error 1e-6. Optional
constructor patch configuration uses the same validated load path, avoiding asynchronous
initialization ambiguity in the offline context.

It also checks host cancellation, live finite nonzero meters, stale-meter suppression,
last-request ordering and Worker WAV generation. JSON records browser version/results/errors;
failed checks return a nonzero exit status. Automation relaxes autoplay policy, so permission
prompt behavior is not qualified.

The cloud environment lost its cached browsers and replacement downloads were blocked. Local
mock/worklet tests passed; actual browser qualification must be established by the retained
harness in GitHub Actions or another browser installation. Do not infer browser acceptance
from local mock tests. Even a passing browser report establishes numerical behavior, not
subjective sound quality, physical output, hardware latency or owner acoustic acceptance.
