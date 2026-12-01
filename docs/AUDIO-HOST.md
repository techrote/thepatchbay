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

Initialization failures close partial resources. Context resume and worklet-module readiness
share a ten-second deadline: a stalled browser/audio backend produces an actionable error,
closes the incomplete context and permits Play to retry. A late response from that failed
initialization cannot replace the new resources. Fatal processor failures remove the node and
permit a new Play to rebuild resources. Graph node faults are isolated; processor diagnostics
are bounded and deduplicated. Disposal cancels requests, closes resources and prevents late
initialization from resurrecting them.

Browser WAV rendering uses an independent module Worker. One render may run at a time, up
to 120 seconds. Worker failure rejects the render and permits recreation on a later request.

## State-machine tests

`node --test tests/audio-host.test.mjs` covers concurrent initialization, Stop before ready,
latest-load ordering, cleanup/retry, a never-resolving resume deadline, disposal, fatal recovery,
stale telemetry, actual worklet fade equivalence, sustained stop silence, obsolete commands,
bounded errors and fatal silence.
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
prompt behavior is not qualified. Failed live checks record the transport phase, context
state/time, initialization state and processor presence to distinguish startup failures from
numerical processing failures.

Headless Linux runners need a functioning audio backend for real-time context scheduling.
The workflow supplies a PulseAudio virtual output; on an Ubuntu runner this can be prepared
with:

```sh
sudo apt-get install -y pulseaudio pulseaudio-utils
pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=patchbay rate=48000 channels=2
pactl set-default-sink patchbay
```

PulseAudio's [null sink documentation](https://www.freedesktop.org/wiki/Software/PulseAudio/Documentation/User/Modules/#module-null-sink)
specifies system-time clocking and discarded output. This supplies a real scheduling clock
without a physical device. It does not establish that a person heard the output.

## Recorded browser acceptance

On 2026-12-01, the actual audio and product harnesses passed in Chromium **141.0.7390.37**
and Firefox **142.0.1** at source commit `88b0c78926b442d82e02f99f68ada56196665561`.
The GitHub Actions Ubuntu 24.04 jobs used Playwright 1.56.1 and PulseAudio 16.1 with a stereo
48 kHz `patchbay` null sink. Both browser jobs and the instrument job succeeded in
[qualification run 46554335885](https://github.com/techrote/thepatchbay/actions/runs/46554335885).

| Browser | Retained audio report | Job log | Product report and screenshots |
| --- | --- | --- | --- |
| Chromium 141.0.7390.37 | [JSON](qualification/browser/audio-chromium.json) | [142325473694](https://github.com/techrote/thepatchbay/actions/runs/46554335885/job/142325473694) | [CI artifact](https://github.com/techrote/thepatchbay/actions/runs/46554335885/artifacts/15441649783) |
| Firefox 142.0.1 | [JSON](qualification/browser/audio-firefox.json) | [142325473402](https://github.com/techrote/thepatchbay/actions/runs/46554335885/job/142325473402) | [CI artifact](https://github.com/techrote/thepatchbay/actions/runs/46554335885/artifacts/15442147577) |

CI artifacts are subject to GitHub retention; the JSON reports remain in the repository.
The application source is unchanged from the first fully passing browser revision `dbd6336`;
the later revision added extended qualification and durable evidence recording.

In each browser, each patch processed 96,000 frames at 48 kHz. Both channels matched that
browser's main-thread reference exactly for the 95,280 frames after the intentional startup
fade. The two reports record the same metrics:

| Patch | Maximum absolute error after fade | Peak | RMS | Processor errors |
| --- | ---: | ---: | ---: | ---: |
| Glasshouse | 0 | 0.384744 | 0.039905 | 0 |
| Rust Circuit | 0 | 0.229796 | 0.052165 | 0 |
| Clockwork Orchard | 0 | 0.188997 | 0.045021 | 0 |

Both runs established cancellation when Stop follows Play during initialization, finite
nonzero live telemetry, rejection of stale meters after Stop, and latest-intent ordering
for concurrent Play and patch-load requests. Each Worker produced a 192,044-byte one-second
stereo WAV at 48 kHz, with peak 0.295527 and no nonfinite samples. There were no page, host or
processor errors. All thirteen separate product interaction checks passed in each browser.

The [earlier Firefox job](https://github.com/techrote/thepatchbay/actions/runs/46551944242/job/142317258538)
had already passed the offline numerical comparisons, but its live context startup timed out
and the editor stalled at Play on a runner without an audio server. Supplying the clocked
virtual output resolved the real-time tests. That failure also prompted the bounded startup
deadline and cleanup/retry regression, so an unavailable browser audio backend now produces
an actionable error instead of a permanently pending initialization.

The local cloud environment had lost its cached browsers and replacement downloads were
blocked; moving browser execution to GitHub Actions provided actual browser evidence instead
of treating the passing local mock tests as equivalent. This acceptance establishes numerical
and interaction behavior for the recorded configuration. Subjective sound quality, physical
output, hardware latency and owner acoustic acceptance remain unverified.
