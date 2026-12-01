import test from "node:test";
import assert from "node:assert/strict";
import {
  DSP_DEFINITIONS,
  createDSPNode,
  oscillatorSample,
} from "../src/audio/dsp.js";
import { createRandom, TAU } from "../src/engine/math.js";

const defaults = (type) =>
  Object.fromEntries(
    Object.entries(DSP_DEFINITIONS.find((d) => d.type === type).params).map(
      ([key, value]) => [key, structuredClone(value.default)],
    ),
  );
function run(type, options = {}) {
  const sampleRate = options.sampleRate ?? 48000,
    frames = options.frames ?? sampleRate;
  const blockSize = options.blockSize ?? 128,
    params = { ...defaults(type), ...options.params };
  const definition = DSP_DEFINITIONS.find((d) => d.type === type);
  const node = createDSPNode(type, params, {
    sampleRate,
    blockSize,
    seed: options.seed ?? 1234,
    random: createRandom(options.seed ?? 1234),
  });
  const outputs = Object.fromEntries(
    Object.keys(definition.outputs).map((key) => [
      key,
      new Float32Array(blockSize),
    ]),
  );
  const result = Object.fromEntries(
    Object.keys(definition.outputs).map((key) => [
      key,
      new Float32Array(frames),
    ]),
  );
  const inputs = Object.fromEntries(
    Object.entries(definition.inputs).map(([key, domain]) => [
      key,
      options.inputs?.[key]
        ? domain === "audio" || domain === "control"
          ? new Float32Array(blockSize)
          : []
        : null,
    ]),
  );
  const parameters = { ...params };
  for (const [key, value] of Object.entries(options.modulation ?? {}))
    parameters[key] = new Float32Array(blockSize);
  for (let frame = 0; frame < frames; frame += blockSize) {
    const length = Math.min(blockSize, frames - frame);
    for (const [key, values] of Object.entries(inputs)) {
      if (!values) continue;
      const source = options.inputs[key];
      if (Array.isArray(values)) {
        values.length = 0;
        for (const e of source)
          if (e.frame >= frame && e.frame < frame + length)
            values.push({ ...e, offset: e.frame - frame });
      } else
        for (let i = 0; i < length; i++)
          values[i] = source(frame + i, sampleRate);
    }
    for (const [key, fn] of Object.entries(options.modulation ?? {}))
      for (let i = 0; i < length; i++)
        parameters[key][i] = fn(frame + i, sampleRate);
    node.process(inputs, outputs, parameters, {
      frame,
      length,
      sampleRate,
      bpm: 120,
      beatsPerBar: 4,
      playing: true,
    });
    for (const [key, values] of Object.entries(outputs))
      result[key].set(values.subarray(0, length), frame);
  }
  return result;
}
const energy = (values) =>
  values.reduce((sum, value) => sum + value * value, 0) / values.length;
const peak = (values) =>
  values.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0);
const note = (frame = 0, pitch = 60, duration = 0.2) => ({
  frame,
  note: pitch,
  velocity: 0.8,
  duration,
});

test("oscillator sine has expected pitch, RMS and negligible DC", () => {
  const values = run("oscillator", {
    params: { wave: "sine", frequency: 440, level: 0.25 },
  }).out;
  let rising = 0,
    dc = 0;
  for (let i = 1; i < values.length; i++) {
    if (values[i - 1] <= 0 && values[i] > 0) rising++;
    dc += values[i];
  }
  assert.ok(Math.abs(rising - 440) <= 1, `rising crossings ${rising}`);
  assert.ok(Math.abs(Math.sqrt(energy(values)) - 0.25 / Math.sqrt(2)) < 1e-6);
  assert.ok(Math.abs(dc / values.length) < 1e-8);
});

test("polyBLEP reduces high-pitch saw error against a bandlimited Fourier reference", () => {
  const dt = 4813 / 48000,
    harmonics = Math.floor(0.5 / dt);
  let naive = 0,
    corrected = 0;
  for (let i = 0; i < 8192; i++) {
    const phase = (i * dt) % 1;
    let ideal = 0;
    for (let h = 1; h <= harmonics; h++)
      ideal -= ((2 / Math.PI) * Math.sin(TAU * phase * h)) / h;
    naive += (2 * phase - 1 - ideal) ** 2;
    corrected += (oscillatorSample("saw", phase, dt) - ideal) ** 2;
  }
  assert.ok(corrected < naive * 0.65, `error ratio ${corrected / naive}`);
});

test("all oscillator timbres are finite and bounded at low and high frequencies", () => {
  for (const wave of ["sine", "triangle", "saw", "pulse", "organ", "glass"]) {
    for (const frequency of [20, 9000, 18000]) {
      const values = run("oscillator", {
        frames: 4096,
        params: { wave, frequency, level: 1 },
      }).out;
      assert.ok(values.every(Number.isFinite), `${wave} at ${frequency}`);
      assert.ok(peak(values) <= 1.01, `${wave} peak ${peak(values)}`);
    }
  }
});

test("poly voice respects sample offsets, note duration and finite release", () => {
  const values = run("voice", {
    frames: 8192,
    params: {
      wave: "sine",
      attack: 0.002,
      decay: 0.01,
      sustain: 0.4,
      release: 0.02,
    },
    inputs: { notes: [note(37, 69, 0.05)] },
  }).out;
  assert.ok(values.subarray(0, 37).every((value) => value === 0));
  assert.ok(peak(values.subarray(38, 2000)) > 0.03);
  assert.ok(values.subarray(4000).every((value) => value === 0));
});

test("poly voice handles chord events and bounded voice stealing", () => {
  const notes = Array.from({ length: 100 }, (_, i) =>
    note(i * 23, 40 + (i % 40), 0.15),
  );
  const values = run("voice", {
    frames: 48000,
    params: { voices: 4, wave: "saw", level: 0.2 },
    inputs: { notes },
  }).out;
  assert.ok(values.every(Number.isFinite));
  assert.ok(peak(values) <= 0.8);
  assert.ok(energy(values) > 1e-5);
});

test("seeded percussive and noise instruments reproduce exactly and vary with seed", () => {
  for (const type of ["noise", "pluck", "drum"]) {
    const options = {
      frames: 12000,
      inputs:
        type === "noise"
          ? {}
          : type === "drum"
            ? { trigger: [{ frame: 0, value: 0.9 }] }
            : { notes: [note(0, 57)] },
    };
    const a = run(type, { ...options, seed: 42 }).out;
    const b = run(type, { ...options, seed: 42 }).out;
    const c = run(type, { ...options, seed: 43 }).out;
    assert.deepEqual(a, b, type);
    assert.notDeepEqual(a, c, type);
    assert.ok(energy(a) > 1e-7, `${type} audible energy`);
  }
});

test("plucked string fundamental is within one percent of requested A3", () => {
  const values = run("pluck", {
    params: { decay: 5, brightness: 0.8 },
    inputs: { notes: [note(0, 57, 1)] },
  }).out;
  let bestLag = 0,
    bestScore = -Infinity;
  for (let lag = 205; lag <= 230; lag++) {
    let score = 0,
      scale = 0;
    for (let i = 2000; i < 12000; i++) {
      score += values[i] * values[i + lag];
      scale += values[i] * values[i];
    }
    if (score / scale > bestScore) {
      bestScore = score / scale;
      bestLag = lag;
    }
  }
  assert.ok(
    Math.abs(48000 / bestLag - 220) / 220 < 0.01,
    `lag ${bestLag}, frequency ${48000 / bestLag}`,
  );
});

test("all percussive voices decay and remain finite across note range", () => {
  for (const type of ["fmVoice", "pluck", "modal", "drum"]) {
    for (const pitch of [24, 60, 100]) {
      const values = run(type, {
        frames: 48000,
        params: { decay: 0.1, release: 0.05 },
        inputs: { notes: [note(0, pitch, 0.05)] },
      }).out;
      assert.ok(values.every(Number.isFinite), `${type} ${pitch}`);
      assert.ok(peak(values) > 1e-4, `${type} ${pitch} not silent`);
      assert.ok(
        energy(values.subarray(36000)) <
          energy(values.subarray(0, 12000)) * 0.001,
        `${type} ${pitch} decays`,
      );
    }
  }
});

test("state-variable filter attenuates high frequencies and survives cutoff/resonance extremes", () => {
  const signal = (i, sr) => Math.sin((TAU * 8000 * i) / sr) * 0.1;
  const low = run("filter", {
    params: { cutoff: 500, resonance: 0 },
    inputs: { in: signal },
  }).out;
  const high = run("filter", {
    params: { cutoff: 16000, resonance: 0 },
    inputs: { in: signal },
  }).out;
  assert.ok(energy(low.subarray(1000)) < energy(high.subarray(1000)) * 0.005);
  for (const mode of ["lowpass", "highpass", "bandpass", "notch"]) {
    const values = run("filter", {
      frames: 96000,
      sampleRate: 32000,
      params: { mode, resonance: 0.97, drive: 6 },
      inputs: { in: (i) => (i % 101 ? 0.25 : 20) },
      modulation: { cutoff: (i) => (i % 10000 < 5000 ? 20 : 18000) },
    }).out;
    assert.ok(values.every(Number.isFinite));
    assert.ok(peak(values) < 20, `${mode} peak ${peak(values)}`);
  }
});

test("delay emits an impulse at the requested offset and bounded feedback decays", () => {
  const values = run("delay", {
    frames: 48000,
    params: { time: 0.1, mix: 1, feedback: 0.5, tone: 10000 },
    inputs: { in: (i) => (i === 0 ? 0.5 : 0) },
  }).out;
  assert.equal(peak(values.subarray(0, 4800)), 0);
  assert.ok(Math.abs(values[4800] - Math.tanh(0.5)) < 1e-6);
  assert.ok(
    peak(values.subarray(9600, 9700)) < peak(values.subarray(4800, 4900)),
  );
  assert.ok(values.every(Number.isFinite));
});

test("reverb produces different stereo tails and a true mono fold-down", () => {
  const result = run("reverb", {
    frames: 48000,
    params: { mix: 1, decay: 0.9 },
    inputs: { in: (i) => (i === 0 ? 1 : 0) },
  });
  assert.ok(energy(result.left.subarray(5000)) > 1e-8);
  assert.notDeepEqual(result.left, result.right);
  for (let i = 0; i < result.out.length; i++)
    assert.ok(
      Math.abs(result.out[i] - (result.left[i] + result.right[i]) / 2) < 1e-7,
    );
});

test("constant-power pan preserves energy and reaches hard left/right", () => {
  for (const pan of [-1, 0, 1]) {
    const result = run("pan", {
      frames: 128,
      params: { pan },
      inputs: { in: () => 0.5 },
    });
    assert.ok(
      Math.abs(result.left[0] ** 2 + result.right[0] ** 2 - 0.25) < 1e-7,
    );
    if (pan === -1) assert.equal(result.right[0], 0);
    if (pan === 1) assert.ok(Math.abs(result.left[0]) < 1e-8);
  }
});

test("envelope, follower and sample-hold expose useful control behavior", () => {
  const env = run("envelope", {
    frames: 2048,
    params: { attack: 0.001, decay: 0.01 },
    inputs: { trigger: [{ frame: 20, value: 0.5 }] },
  }).out;
  assert.equal(peak(env.subarray(0, 20)), 0);
  assert.ok(Math.abs(peak(env) - 0.5) < 0.001);
  const follower = run("follower", {
    frames: 48000,
    inputs: { in: () => 0.25 },
  }).out;
  assert.ok(Math.abs(follower[47999] - 0.25) < 1e-6);
  const held = run("sampleHold", {
    frames: 1000,
    inputs: { in: (i) => i / 1000, trigger: [{ frame: 21 }, { frame: 300 }] },
  }).out;
  assert.equal(held[20], 0);
  assert.ok(Math.abs(held[21] - 0.021) < 1e-6);
  assert.equal(held[21], held[299]);
  assert.ok(Math.abs(held[300] - 0.3) < 1e-6);
});

test("compressor attenuates sustained loud signals", () => {
  const result = run("compressor", {
    params: { threshold: -18, ratio: 8 },
    inputs: { in: (i, sr) => Math.sin((TAU * 1000 * i) / sr) * 0.8 },
  }).out;
  assert.ok(Math.sqrt(energy(result.subarray(12000))) < 0.2);
});

test("processor state is independent of block partition for deterministic instrument paths", () => {
  for (const type of [
    "oscillator",
    "noise",
    "voice",
    "fmVoice",
    "pluck",
    "modal",
    "drum",
    "lfo",
  ]) {
    const options = {
      frames: 10003,
      inputs: ["voice", "fmVoice", "pluck", "modal", "drum"].includes(type)
        ? { notes: [note(37, 62), note(2100, 67)] }
        : {},
    };
    const a = run(type, { ...options, blockSize: 128 }).out;
    const b = run(type, { ...options, blockSize: 37 }).out;
    assert.deepEqual(a, b, type);
  }
});

test("every DSP node runs safely with defaults and declared parameter extremes", () => {
  for (const definition of DSP_DEFINITIONS)
    for (const extreme of ["default", "min", "max"]) {
      const params = Object.fromEntries(
        Object.entries(definition.params).map(([key, p]) => [
          key,
          typeof p.default === "number" && extreme !== "default"
            ? p[extreme]
            : p.default,
        ]),
      );
      const inputs = Object.fromEntries(
        Object.entries(definition.inputs).map(([key, domain]) => [
          key,
          domain === "event"
            ? [note(0, 60)]
            : domain === "trigger"
              ? [{ frame: 0, value: 0.8 }]
              : domain === "audio"
                ? (i, sr) => Math.sin((TAU * 440 * i) / sr) * 0.1
                : () => (key === "pitch" ? 60 : 0.25),
        ]),
      );
      const result = run(definition.type, { frames: 4096, params, inputs });
      for (const values of Object.values(result))
        assert.ok(
          values.every(Number.isFinite),
          `${definition.type} ${extreme}`,
        );
    }
});

test("live LFO phase edits take effect at the next process block", () => {
  const params = defaults("lfo");
  const node = createDSPNode("lfo", params, {
    sampleRate: 48000,
    blockSize: 128,
    random: createRandom(3),
  });
  const outputs = { out: new Float32Array(128) };
  node.process({}, outputs, params, { frame: 0, length: 128 });
  assert.equal(outputs.out[0], 0);
  params.phase = 0.25;
  node.process({}, outputs, params, { frame: 128, length: 128 });
  assert.ok(Math.abs(outputs.out[0] - 1) < 1e-7);
});
