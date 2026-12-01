/** Optional browser qualification; core build and tests do not require Playwright. */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
let browserName = "chromium",
  url = "http://127.0.0.1:4173/",
  out = "renders/browser-audio.json";
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--help") {
    console.log(
      "Usage: node tools/verify-audio-browser.mjs [--browser chromium|firefox] [--url URL] [--out file.json]\nOptional: PATCHBAY_PLAYWRIGHT_MODULE, PATCHBAY_BROWSER_EXECUTABLE. Start npm start first.",
    );
    process.exit(0);
  }
  if (args[i] === "--browser" && args[i + 1]) browserName = args[++i];
  else if (args[i] === "--url" && args[i + 1]) url = args[++i];
  else if (args[i] === "--out" && args[i + 1]) out = args[++i];
  else throw new Error(`Unknown or incomplete option: ${args[i]}`);
}
if (!["chromium", "firefox"].includes(browserName))
  throw new Error("Browser must be chromium or firefox.");
const playwright = await import(
  process.env.PATCHBAY_PLAYWRIGHT_MODULE
    ? pathToFileURL(process.env.PATCHBAY_PLAYWRIGHT_MODULE).href
    : "playwright"
);
const report = {
  generatedAt: new Date().toISOString(),
  browser: browserName,
  url,
  scope:
    "Browser-hosted AudioWorklet numerical processing and offline worker/transport checks. No acoustic, physical-output or latency acceptance.",
  checks: {},
};
let browser;
try {
  browser = await playwright[browserName].launch({
    headless: true,
    ...(process.env.PATCHBAY_BROWSER_EXECUTABLE
      ? { executablePath: process.env.PATCHBAY_BROWSER_EXECUTABLE }
      : {}),
    ...(browserName === "chromium"
      ? { args: ["--autoplay-policy=no-user-gesture-required"] }
      : { firefoxUserPrefs: { "media.autoplay.default": 0 } }),
  });
  report.browserVersion = browser.version();
  const page = await browser.newPage(),
    pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto(url, { waitUntil: "domcontentloaded" });
  report.checks = await page.evaluate(async () => {
    const { getFactoryPatch } = await import("/src/factory/index.js");
    const { GraphEngine } = await import("/src/engine/runtime.js");
    const { AudioHost } = await import("/src/audio/host.js");
    const results = { worklet: [], host: {}, worker: {} };
    for (const id of ["glasshouse", "rust-circuit", "clockwork-orchard"]) {
      const patch = getFactoryPatch(id),
        sampleRate = 48000,
        frames = sampleRate * 2;
      const context = new OfflineAudioContext(2, frames, sampleRate);
      await context.audioWorklet.addModule("/src/audio/processor.js");
      const node = new AudioWorkletNode(context, "patchbay-engine", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { patch, playing: true, generation: 1 },
      });
      const messages = [];
      node.port.onmessage = ({ data }) => messages.push(data);
      node.connect(context.destination);
      const audio = await context.startRendering();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const actualLeft = audio.getChannelData(0),
        actualRight = audio.getChannelData(1),
        reference = new GraphEngine(patch, { sampleRate, blockSize: 128 }),
        left = new Float32Array(128),
        right = new Float32Array(128);
      let maxError = 0,
        peak = 0,
        sum = 0,
        finite = true,
        compared = 0;
      for (let frame = 0; frame < frames; frame += 128) {
        const length = Math.min(128, frames - frame);
        reference.process(left.subarray(0, length), right.subarray(0, length));
        for (let i = 0; i < length; i++) {
          const a = actualLeft[frame + i],
            b = actualRight[frame + i];
          finite &&= Number.isFinite(a) && Number.isFinite(b);
          peak = Math.max(peak, Math.abs(a), Math.abs(b));
          sum += (a * a + b * b) / 2;
          if (frame + i >= 720) {
            maxError = Math.max(
              maxError,
              Math.abs(a - left[i]),
              Math.abs(b - right[i]),
            );
            compared++;
          }
        }
      }
      const errors = messages.filter((m) => m.type === "error");
      results.worklet.push({
        id,
        frames,
        sampleRate,
        comparedFrames: compared,
        excludedFadeFrames: 720,
        peak,
        rms: Math.sqrt(sum / frames),
        finite,
        maxAbsoluteErrorAfterFade: maxError,
        errors: errors.map((e) => e.message),
        pass:
          finite && peak > 0.0001 && maxError <= 1e-6 && errors.length === 0,
      });
      node.disconnect();
      node.port.close();
    }
    const meters = [],
      errors = [],
      host = new AudioHost({
        onMeter: (m) => meters.push(m),
        onError: (e) => errors.push(e),
      });
    const timeout = (promise, ms = 5000) =>
      Promise.race([
        promise,
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("Browser audio check timed out")),
            ms,
          ),
        ),
      ]);
    let hostPhase = "stop during initialization";
    try {
      const pending = host.play(getFactoryPatch("glasshouse"));
      host.stop();
      const cancelled = await timeout(pending);
      results.host.stopDuringInitialization =
        cancelled === false && !host.playing;
      hostPhase = "start live playback";
      await timeout(host.play(getFactoryPatch("rust-circuit")));
      hostPhase = "receive live telemetry";
      const started = Date.now();
      while (!meters.some((m) => m.peak > 0) && Date.now() - started < 2000)
        await new Promise((resolve) => setTimeout(resolve, 25));
      const active = meters.filter((m) => m.peak > 0);
      results.host.liveMeterCount = active.length;
      results.host.liveFinite =
        active.length > 0 &&
        active.every(
          (m) =>
            Number.isFinite(m.peak) &&
            Number.isFinite(m.rms) &&
            m.waveform.every(Number.isFinite),
        );
      const count = meters.length;
      hostPhase = "stop and suppress stale telemetry";
      host.stop();
      await new Promise((resolve) => setTimeout(resolve, 120));
      results.host.staleTelemetrySuppressed =
        meters.length === count + 1 &&
        meters.at(-1).peak === 0 &&
        !host.playing;
      hostPhase = "apply latest transport intent";
      const first = host.play(getFactoryPatch("glasshouse")),
        latest = host.loadPatch(getFactoryPatch("clockwork-orchard")),
        completed = await timeout(Promise.all([first, latest]));
      results.host.latestIntentWins =
        completed[0] === false &&
        completed[1] === true &&
        host.patch.metadata.id === "clockwork-orchard" &&
        host.playing;
      host.stop();
      hostPhase = "render WAV in worker";
      const rendered = await timeout(
        host.render(getFactoryPatch("glasshouse"), {
          duration: 1,
          sampleRate: 48000,
        }),
        15000,
      );
      results.worker = {
        bytes: rendered.blob.size,
        peak: rendered.analysis.peak,
        nonFinite: rendered.analysis.nonFinite,
        pass:
          rendered.blob.size > 44 &&
          rendered.analysis.peak > 0 &&
          rendered.analysis.nonFinite === 0,
      };
      results.host.errors = errors;
      results.host.pass =
        results.host.stopDuringInitialization &&
        results.host.liveFinite &&
        results.host.staleTelemetrySuppressed &&
        results.host.latestIntentWins &&
        errors.length === 0;
    } catch (error) {
      results.host.error = error.message;
      results.host.failedPhase = hostPhase;
      results.host.diagnostics = {
        contextState: host.context?.state ?? null,
        contextTime: host.context?.currentTime ?? null,
        sampleRate: host.context?.sampleRate ?? null,
        initializing: Boolean(host.initializing),
        processorCreated: Boolean(host.node),
        playing: host.playing,
        desiredPlaying: host.desiredPlaying,
        errors,
      };
      results.host.pass = false;
    } finally {
      await host.dispose();
    }
    return results;
  });
  report.pageErrors = pageErrors;
  report.pass =
    report.checks.worklet.length === 3 &&
    report.checks.worklet.every((r) => r.pass) &&
    report.checks.host.pass &&
    report.checks.worker.pass &&
    pageErrors.length === 0;
} catch (error) {
  report.pass = false;
  report.error = error.message;
} finally {
  await browser?.close();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  if (!report.pass) process.exitCode = 1;
}
