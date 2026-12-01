/** PATCHBAY DSP. Original kernels; algorithm references are recorded in docs/DSP.md. */
import { TAU, clamp, param, midiToHz } from "../engine/math.js";
const num = (value, min, max, step = 0.01, extra = {}) => ({
  default: value,
  min,
  max,
  step,
  ...extra,
});
const choice = (value, values) => ({ default: value, type: "enum", values });
const seconds = (value, min = 0.001, max = 10) =>
  num(value, min, max, 0.001, { scale: "log", unit: "s" });
const level = (value = 1, max = 2) => num(value, 0, max, 0.01);
const hz = (value, min = 20, max = 18000) =>
  num(value, min, max, 1, { scale: "log", unit: "Hz" });
const envelopeParams = {
  attack: seconds(0.008, 0.001, 5),
  decay: seconds(0.18, 0.001, 5),
  sustain: level(0.55, 1),
  release: seconds(0.3, 0.003, 10),
  level: level(0.22, 1),
  voices: num(8, 1, 16, 1, { integer: true, modulatable: false }),
  transpose: num(0, -48, 48, 1, { unit: "st" }),
};
const waveNames = ["sine", "triangle", "saw", "pulse", "organ", "glass"];
const def = (type, name, category, description, inputs, outputs, params) => ({
  type,
  name,
  category,
  description,
  inputs,
  outputs,
  params,
});
export const DSP_DEFINITIONS = [
  def(
    "oscillator",
    "Oscillator",
    "Sources",
    "Continuous oscillator. Pitch is absolute MIDI note; FM is phase modulation.",
    { pitch: "control", fm: "audio" },
    { out: "audio" },
    {
      wave: choice("saw", waveNames),
      frequency: hz(220, 1),
      detune: num(0, -100, 100, 0.1, { unit: "ct" }),
      width: num(0.5, 0.05, 0.95),
      fmDepth: num(0, 0, 8),
      level: level(0.3, 1),
    },
  ),
  def(
    "noise",
    "Noise",
    "Sources",
    "Seeded white, pink-like three-band or leaky brown noise.",
    {},
    { out: "audio" },
    {
      color: choice("white", ["white", "pink", "brown"]),
      level: level(0.25, 1),
    },
  ),
  def(
    "voice",
    "Poly Voice",
    "Voices",
    "Six oscillator timbres, ADSR and up to 16 voices. Notes carry duration.",
    { notes: "event", fm: "audio" },
    { out: "audio" },
    {
      wave: choice("saw", waveNames),
      ...envelopeParams,
      detune: num(0, 0, 35, 0.1, { unit: "ct" }),
      width: num(0.5, 0.05, 0.95),
      fmDepth: num(0, 0, 8),
    },
  ),
  def(
    "fmVoice",
    "FM Voice",
    "Voices",
    "Two-operator phase modulation, transient brightness and bounded feedback.",
    { notes: "event" },
    { out: "audio" },
    {
      ratio: num(2, 0.125, 16, 0.125),
      index: num(2, 0, 12),
      brightness: num(3, 0, 16),
      feedback: num(0, 0, 0.85),
      ...envelopeParams,
    },
  ),
  def(
    "pluck",
    "Plucked String",
    "Voices",
    "Seeded Karplus–Strong delay strings with fractional pitch correction.",
    { notes: "event" },
    { out: "audio" },
    {
      brightness: num(0.65, 0.05, 0.99),
      decay: seconds(2.8, 0.1, 12),
      level: level(0.4, 1),
      voices: num(8, 1, 16, 1, { integer: true, modulatable: false }),
      transpose: num(0, -36, 36, 1, { unit: "st" }),
    },
  ),
  def(
    "modal",
    "Modal Matter",
    "Voices",
    "Six decaying modes per voice: metal, wood or glass spectral structures.",
    { notes: "event" },
    { out: "audio" },
    {
      material: choice("metal", ["metal", "wood", "glass"]),
      decay: seconds(2, 0.05, 10),
      brightness: num(0.5, 0, 1),
      level: level(0.25, 1),
      voices: num(6, 1, 12, 1, { integer: true, modulatable: false }),
      transpose: num(0, -36, 36, 1, { unit: "st" }),
    },
  ),
  def(
    "drum",
    "Drum Voice",
    "Voices",
    "Synthesized kick, snare, hat, tom or clap. No sample assets.",
    { trigger: "trigger", notes: "event" },
    { out: "audio" },
    {
      kind: choice("kick", ["kick", "snare", "hat", "tom", "clap"]),
      frequency: hz(65, 25, 4000),
      decay: seconds(0.25, 0.015, 2),
      tone: num(0.5, 0, 1),
      level: level(0.6, 1),
    },
  ),
  def(
    "filter",
    "State Variable Filter",
    "Effects",
    "Topology-preserving low, high, band or notch filter with resonance.",
    { in: "audio" },
    { out: "audio" },
    {
      mode: choice("lowpass", ["lowpass", "highpass", "bandpass", "notch"]),
      cutoff: hz(1800),
      resonance: num(0.25, 0, 0.97),
      drive: num(1, 0.25, 6),
    },
  ),
  def(
    "vca",
    "VCA / Ring",
    "Utility",
    "Multiply audio by connected control or audio signal and gain.",
    { in: "audio", cv: "control", ring: "audio" },
    { out: "audio" },
    { gain: num(0.7, -2, 2) },
  ),
  def(
    "mixer",
    "Four Channel Mixer",
    "Utility",
    "Four independently controlled mono audio lanes and a master.",
    { a: "audio", b: "audio", c: "audio", d: "audio" },
    { out: "audio" },
    {
      gainA: num(1, -2, 2),
      gainB: num(1, -2, 2),
      gainC: num(1, -2, 2),
      gainD: num(1, -2, 2),
      level: level(0.5, 2),
    },
  ),
  def(
    "saturator",
    "Saturator",
    "Effects",
    "Soft saturation, hard clipping or intentional digital reduction.",
    { in: "audio" },
    { out: "audio" },
    {
      mode: choice("soft", ["soft", "hard", "crush"]),
      drive: num(1.8, 0.25, 16),
      mix: level(1, 1),
      bits: num(8, 2, 16, 1, { integer: true }),
      hold: num(1, 1, 64, 1, { integer: true }),
    },
  ),
  def(
    "wavefolder",
    "Wavefolder",
    "Effects",
    "Symmetric sine folding with compensated bias and dry/wet blend.",
    { in: "audio" },
    { out: "audio" },
    { folds: num(2, 0.25, 8), bias: num(0, -1, 1), mix: level(1, 1) },
  ),
  def(
    "delay",
    "Tape Delay",
    "Effects",
    "Fractional delay with slew, damped feedback and dry/wet blend.",
    { in: "audio" },
    { out: "audio" },
    {
      time: seconds(0.28, 0.001, 2),
      feedback: num(0.35, -0.94, 0.94),
      mix: level(0.3, 1),
      tone: hz(5000, 100),
    },
  ),
  def(
    "reverb",
    "Room",
    "Effects",
    "Stereo comb/allpass reverberator with mono fold-down.",
    { in: "audio" },
    { left: "audio", right: "audio", out: "audio" },
    {
      size: num(0.65, 0, 1),
      decay: num(0.65, 0, 0.98),
      damping: num(0.4, 0, 0.98),
      mix: level(0.3, 1),
    },
  ),
  def(
    "chorus",
    "Chorus",
    "Effects",
    "Slow fractional-delay modulation.",
    { in: "audio" },
    { out: "audio" },
    {
      rate: num(0.3, 0.01, 8, 0.001, { scale: "log", unit: "Hz" }),
      depth: num(0.45, 0, 1),
      mix: level(0.4, 1),
    },
  ),
  def(
    "compressor",
    "Compressor",
    "Effects",
    "Feed-forward peak envelope compressor with soft knee.",
    { in: "audio" },
    { out: "audio" },
    {
      threshold: num(-18, -48, 0, 0.5, { unit: "dB" }),
      ratio: num(4, 1, 20, 0.1),
      attack: seconds(0.01, 0.001, 0.2),
      release: seconds(0.15, 0.01, 2),
      makeup: num(0, 0, 18, 0.5, { unit: "dB" }),
    },
  ),
  def(
    "pan",
    "Stereo Pan",
    "Utility",
    "Constant-power stereo pan.",
    { in: "audio" },
    { left: "audio", right: "audio" },
    { pan: num(0, -1, 1), level: level(1, 2) },
  ),
  def(
    "output",
    "Stereo Output",
    "Output",
    "Mono input is centred; left and right inputs add independently.",
    { in: "audio", left: "audio", right: "audio" },
    { left: "audio", right: "audio" },
    { gain: level(0.65, 1.5) },
  ),
  def(
    "lfo",
    "LFO",
    "Modulation",
    "Periodic or seeded sample-and-hold motion in control units.",
    {},
    { out: "control" },
    {
      wave: choice("sine", ["sine", "triangle", "saw", "square", "random"]),
      rate: num(0.2, 0.001, 30, 0.001, { scale: "log", unit: "Hz" }),
      depth: num(1, -20000, 20000),
      offset: num(0, -20000, 20000),
      phase: num(0, 0, 1, 0.01, { modulatable: false }),
    },
  ),
  def(
    "envelope",
    "Triggered Envelope",
    "Modulation",
    "Retriggerable attack-decay envelope, sensitive to trigger or note velocity.",
    { trigger: "trigger", notes: "event" },
    { out: "control" },
    {
      attack: seconds(0.005, 0.001, 5),
      decay: seconds(0.3, 0.005, 10),
      depth: num(1, -20000, 20000),
      offset: num(0, -20000, 20000),
    },
  ),
  def(
    "follower",
    "Envelope Follower",
    "Modulation",
    "Audio-to-control amplitude with independent rise and fall.",
    { in: "audio" },
    { out: "control" },
    {
      attack: seconds(0.01, 0.001, 1),
      release: seconds(0.2, 0.005, 5),
      gain: num(1, 0, 100),
    },
  ),
  def(
    "slew",
    "Slew",
    "Modulation",
    "One-pole smoothing for control signals.",
    { in: "control" },
    { out: "control" },
    { rise: seconds(0.05, 0.001, 5), fall: seconds(0.1, 0.001, 5) },
  ),
  def(
    "math",
    "Scale + Bias",
    "Modulation",
    "Scale, offset, bound and optionally quantize a control signal.",
    { in: "control" },
    { out: "control" },
    {
      scale: num(1, -20000, 20000),
      bias: num(0, -20000, 20000),
      quantize: num(0, 0, 24),
      min: num(-20000, -20000, 20000),
      max: num(20000, -20000, 20000),
    },
  ),
  def(
    "sampleHold",
    "Sample & Hold",
    "Modulation",
    "Capture a control input or seeded random value on each trigger.",
    { in: "control", trigger: "trigger" },
    { out: "control" },
    { depth: num(1, -20000, 20000), offset: num(0, -20000, 20000) },
  ),
];

export function polyBlep(phase, increment) {
  if (!(increment > 0)) return 0;
  if (phase < increment) {
    const x = phase / increment;
    return x + x - x * x - 1;
  }
  if (phase > 1 - increment) {
    const x = (phase - 1) / increment;
    return x * x + x + x + 1;
  }
  return 0;
}
export function oscillatorSample(wave, phase, increment, width = 0.5) {
  phase -= Math.floor(phase);
  if (wave === "sine") return Math.sin(TAU * phase);
  if (wave === "saw") return 2 * phase - 1 - polyBlep(phase, increment);
  if (wave === "pulse") {
    let shifted = phase - width;
    if (shifted < 0) shifted += 1;
    return (
      (phase < width ? 1 : -1) +
      polyBlep(phase, increment) -
      polyBlep(shifted, increment)
    );
  }
  if (wave === "triangle") {
    let sum = 0;
    for (let h = 1; h <= 11 && h * increment < 0.49; h += 2)
      sum += (Math.sin(TAU * phase * h) * ((h & 3) === 1 ? 1 : -1)) / (h * h);
    return sum * 0.810569469;
  }
  if (wave === "organ") {
    let sum = Math.sin(TAU * phase);
    if (increment * 2 < 0.49) sum += Math.sin(TAU * phase * 2) * 0.45;
    if (increment * 4 < 0.49) sum += Math.sin(TAU * phase * 4) * 0.24;
    if (increment * 8 < 0.49) sum += Math.sin(TAU * phase * 8) * 0.1;
    return sum / 1.79;
  }
  let sum = Math.sin(TAU * phase);
  if (increment * 3 < 0.49) sum += Math.sin(TAU * phase * 3) * 0.32;
  if (increment * 7 < 0.49) sum += Math.sin(TAU * phase * 7) * 0.18;
  if (increment * 11 < 0.49) sum += Math.sin(TAU * phase * 11) * 0.08;
  return sum / 1.58;
}
const denormal = (value) => (Math.abs(value) < 1e-20 ? 0 : value);
const input = (ins, key, i) => (ins[key] ? ins[key][i] : 0);
const wrap = (phase) => phase - Math.floor(phase);
const velocity = (event) =>
  clamp(Number.isFinite(event.velocity) ? event.velocity : 1, 0, 1);
function allocateVoice(pool, limit) {
  let selected = pool[0];
  for (let k = 0; k < limit; k++) {
    const v = pool[k];
    if (!v.active) return v;
    if (
      v.energy < selected.energy ||
      (v.energy === selected.energy && v.age > selected.age)
    )
      selected = v;
  }
  return selected;
}

function oscillator(env) {
  const sr = env.sampleRate;
  let phase = 0;
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const freq = clamp(
            (ins.pitch ? midiToHz(ins.pitch[i]) : param(p, "frequency", i)) *
              2 ** (param(p, "detune", i) / 1200),
            0.01,
            sr * 0.45,
          ),
          dt = freq / sr;
        outs.out[i] =
          oscillatorSample(
            p.wave,
            phase + (ins.fm ? (ins.fm[i] * param(p, "fmDepth", i)) / TAU : 0),
            dt,
            param(p, "width", i),
          ) * param(p, "level", i);
        phase = wrap(phase + dt);
      }
    },
    reset() {
      phase = 0;
    },
  };
}
function noise(env) {
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    brown = 0;
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const white = env.random() * 2 - 1;
        b0 += 0.005 * (white - b0);
        b1 += 0.05 * (white - b1);
        b2 += 0.3 * (white - b2);
        brown = 0.997 * brown + 0.03 * white;
        const value =
          p.color === "brown"
            ? brown * 3
            : p.color === "pink"
              ? (b0 * 4 + b1 * 2 + b2 + white * 0.15) * 0.9
              : white;
        outs.out[i] = value * param(p, "level", i);
      }
    },
    reset() {
      b0 = b1 = b2 = brown = 0;
    },
  };
}
function polyVoice(env, fm = false) {
  const sr = env.sampleRate;
  const voices = Array.from({ length: 16 }, () => ({
    active: false,
    age: 0,
    phase: 0,
    phase2: 0,
    modPhase: 0,
    previous: 0,
    energy: 0,
    env: 0,
    stage: 0,
    gate: 1,
    frequency: 220,
    velocity: 1,
    releaseStart: 0,
    releaseAge: 0,
    dt: 0,
    primaryDt: 0,
    secondDt: 0,
  }));
  return {
    process(ins, outs, p, ctx) {
      const notes = ins.notes || [],
        limit = clamp(Math.round(param(p, "voices")), 1, 16);
      const attack = Math.max(1, param(p, "attack") * sr),
        decay = Math.max(1, param(p, "decay") * sr);
      const sustain = clamp(param(p, "sustain"), 0, 1),
        release = Math.max(1, param(p, "release") * sr);
      const transpose = 2 ** (param(p, "transpose") / 12),
        detune = fm ? 1 : 2 ** (param(p, "detune") / 1200);
      const usePair = detune > 1.00001,
        wave = p.wave;
      // Pitch/envelope timing are block-rate; calculate each voice's invariant increments once.
      for (let k = 0; k < 16; k++) {
        const v = voices[k];
        if (k >= limit) {
          v.active = false;
          continue;
        }
        v.dt = clamp((v.frequency * transpose) / sr, 1 / sr, 0.45);
        v.primaryDt = fm ? v.dt : v.dt / detune;
        v.secondDt = Math.min(0.45, v.dt * detune);
      }
      let e = 0;
      for (let i = 0; i < ctx.length; i++) {
        while (e < notes.length && notes[e].offset <= i) {
          const n = notes[e++],
            v = allocateVoice(voices, limit);
          v.active = true;
          v.age =
            v.phase =
            v.phase2 =
            v.modPhase =
            v.previous =
            v.env =
            v.stage =
            v.energy =
            v.releaseAge =
            v.releaseStart =
              0;
          v.gate = Math.max(
            1,
            Math.round((Number.isFinite(n.duration) ? n.duration : 0.2) * sr),
          );
          v.frequency = clamp(midiToHz(n.note), 1, sr * 0.45);
          v.velocity = velocity(n);
          v.dt = clamp((v.frequency * transpose) / sr, 1 / sr, 0.45);
          v.primaryDt = fm ? v.dt : v.dt / detune;
          v.secondDt = Math.min(0.45, v.dt * detune);
        }
        // A shared modulation value is read once per sample, not once per active voice.
        const width = fm ? 0 : param(p, "width", i);
        const pm =
          !fm && ins.fm ? (ins.fm[i] * param(p, "fmDepth", i)) / TAU : 0;
        const index = fm ? param(p, "index", i) : 0,
          brightness = fm ? param(p, "brightness", i) : 0;
        const feedback = fm ? param(p, "feedback", i) : 0,
          ratio = fm ? param(p, "ratio", i) : 0;
        let sum = 0;
        for (let k = 0; k < limit; k++) {
          const v = voices[k];
          if (!v.active) continue;
          if (v.age >= v.gate && v.stage < 3) {
            v.stage = 3;
            v.releaseStart = v.env;
            v.releaseAge = 0;
          }
          if (v.stage === 0) {
            v.env = Math.min(1, (v.age + 1) / attack);
            if (v.age + 1 >= attack) v.stage = 1;
          } else if (v.stage === 1) {
            v.env =
              sustain +
              (1 - sustain) * Math.exp((-5 * (v.age - attack)) / decay);
            if (v.age >= attack + decay) v.stage = 2;
          } else if (v.stage === 2) v.env = sustain;
          else {
            v.env =
              v.releaseStart * Math.max(0, 1 - v.releaseAge++ / release) ** 2;
            if (v.releaseAge >= release || v.env < 1e-7) {
              v.active = false;
              v.env = 0;
              continue;
            }
          }
          let sample;
          if (fm) {
            const effectiveIndex =
              index + brightness * Math.exp((-5 * v.age) / decay);
            const mod = Math.sin(TAU * v.modPhase + v.previous * feedback * 2);
            sample = Math.sin(TAU * v.phase + mod * effectiveIndex);
            v.previous = mod;
            v.modPhase = wrap(v.modPhase + Math.min(0.45, v.dt * ratio));
          } else {
            sample = oscillatorSample(wave, v.phase + pm, v.primaryDt, width);
            if (usePair) {
              sample =
                0.5 *
                (sample +
                  oscillatorSample(wave, v.phase2 + pm, v.secondDt, width));
              v.phase2 = wrap(v.phase2 + v.secondDt);
            }
          }
          v.phase = wrap(v.phase + v.primaryDt);
          v.energy = v.env * v.velocity;
          v.age++;
          sum += sample * v.energy;
        }
        outs.out[i] = sum * param(p, "level", i);
      }
    },
    reset() {
      for (const v of voices) v.active = false;
    },
  };
}

function pluck(env) {
  const sr = env.sampleRate,
    maxDelay = Math.ceil(sr / 20) + 8;
  const voices = Array.from({ length: 16 }, () => ({
    buffer: new Float32Array(maxDelay),
    active: false,
    cursor: 0,
    delay: 1,
    gain: 0.99,
    low: 0,
    age: 0,
    energy: 0,
    velocity: 1,
    life: 1,
  }));
  return {
    process(ins, outs, p, ctx) {
      const notes = ins.notes || [],
        limit = clamp(Math.round(param(p, "voices")), 1, 16);
      let e = 0;
      for (let i = 0; i < ctx.length; i++) {
        while (e < notes.length && notes[e].offset <= i) {
          const n = notes[e++],
            v = allocateVoice(voices, limit),
            frequency = clamp(
              midiToHz(n.note + param(p, "transpose", i)),
              20,
              sr * 0.2,
            ),
            brightness = clamp(param(p, "brightness", i), 0.05, 0.99),
            decay = param(p, "decay", i);
          // First-order damping contributes fractional group delay near DC.
          v.delay = clamp(
            sr / frequency - (1 - brightness) / brightness,
            2,
            maxDelay - 3,
          );
          v.cursor = 0;
          v.low = 0;
          v.age = 0;
          v.energy = 1;
          v.velocity = velocity(n);
          v.gain = Math.min(
            0.9998,
            Math.exp(Math.log(0.001) / Math.max(1, decay * frequency)),
          );
          v.life = Math.ceil((decay + 0.1) * sr);
          v.active = true;
          v.buffer.fill(0);
          const fill = Math.ceil(v.delay) + 2;
          let mean = 0;
          // Put the excitation just behind the write pointer, where the first read begins.
          for (let j = 0; j < fill; j++) {
            const value = env.random() * 2 - 1;
            v.buffer[maxDelay - fill + j] = value;
            mean += value;
          }
          mean /= fill;
          for (let j = 0; j < fill; j++) v.buffer[maxDelay - fill + j] -= mean;
        }
        let sum = 0;
        const brightness = clamp(param(p, "brightness", i), 0.05, 0.99);
        for (let k = 0; k < 16; k++) {
          const v = voices[k];
          if (!v.active) continue;
          if (k >= limit || v.age++ >= v.life) {
            v.active = false;
            continue;
          }
          let read = v.cursor - v.delay;
          if (read < 0) read += maxDelay;
          const index = Math.floor(read),
            fraction = read - index,
            next = index + 1 === maxDelay ? 0 : index + 1,
            value =
              v.buffer[index] * (1 - fraction) + v.buffer[next] * fraction;
          v.low = denormal(v.low + brightness * (value - v.low));
          v.buffer[v.cursor] = v.low * v.gain;
          if (++v.cursor === maxDelay) v.cursor = 0;
          v.energy = 0.995 * v.energy + 0.005 * Math.abs(value);
          sum += value * v.velocity;
        }
        outs.out[i] = sum * param(p, "level", i);
      }
    },
    reset() {
      for (const v of voices) {
        v.active = false;
        v.buffer.fill(0);
      }
    },
  };
}
const MODES = {
  metal: [1, 1.4142, 1.932, 2.546, 3.1416, 4.13],
  wood: [1, 2.756, 5.404, 8.933, 13.35, 18.64],
  glass: [1, 2.32, 4.25, 6.63, 9.38, 12.22],
};
function modal(env) {
  const sr = env.sampleRate,
    voices = Array.from({ length: 12 }, () => ({
      active: false,
      age: 0,
      energy: 0,
      velocity: 1,
      phase: new Float64Array(6),
      increment: new Float64Array(6),
      gain: new Float64Array(6),
      decay: new Float64Array(6),
    }));
  return {
    process(ins, outs, p, ctx) {
      const notes = ins.notes || [],
        limit = clamp(Math.round(param(p, "voices")), 1, 12),
        modes = MODES[p.material] || MODES.metal;
      let e = 0;
      for (let i = 0; i < ctx.length; i++) {
        while (e < notes.length && notes[e].offset <= i) {
          const n = notes[e++],
            v = allocateVoice(voices, limit),
            frequency = midiToHz(n.note + param(p, "transpose", i)),
            brightness = param(p, "brightness", i),
            decay = param(p, "decay", i);
          v.active = true;
          v.age = 0;
          v.energy = 1;
          v.velocity = velocity(n);
          for (let j = 0; j < 6; j++) {
            const f = frequency * modes[j];
            v.phase[j] = 0;
            v.increment[j] = Math.min(0.49, f / sr);
            v.gain[j] =
              f < sr * 0.45
                ? j === 0
                  ? 1
                  : (brightness * 0.85 + 0.1) / (1 + j * 0.55)
                : 0;
            v.decay[j] = Math.exp(
              (Math.log(0.001) * (1 + j * 0.2)) / Math.max(1, decay * sr),
            );
          }
        }
        let sum = 0;
        for (let k = 0; k < 12; k++) {
          const v = voices[k];
          if (!v.active) continue;
          if (k >= limit) {
            v.active = false;
            continue;
          }
          let value = 0;
          for (let j = 0; j < 6; j++) {
            value += Math.sin(TAU * v.phase[j]) * v.gain[j];
            v.phase[j] = wrap(v.phase[j] + v.increment[j]);
            v.gain[j] *= v.decay[j];
          }
          v.age++;
          v.energy = v.gain[0];
          if (v.energy < 1e-5) v.active = false;
          sum +=
            value *
            v.velocity *
            Math.min(1, v.age / Math.max(1, sr * 0.001)) *
            0.45;
        }
        outs.out[i] = sum * param(p, "level", i);
      }
    },
    reset() {
      for (const v of voices) v.active = false;
    },
  };
}
function drum(env) {
  const sr = env.sampleRate,
    voices = Array.from({ length: 8 }, () => ({
      active: false,
      age: 0,
      energy: 0,
      velocity: 1,
      phase: 0,
      phase2: 0,
      frequency: 65,
      decay: 0.25,
      low: 0,
    }));
  return {
    process(ins, outs, p, ctx) {
      const triggers = ins.trigger || [],
        notes = ins.notes || [];
      let ti = 0,
        ni = 0;
      for (let i = 0; i < ctx.length; i++) {
        while (
          (ti < triggers.length && triggers[ti].offset <= i) ||
          (ni < notes.length && notes[ni].offset <= i)
        ) {
          const isNote = !(ti < triggers.length && triggers[ti].offset <= i),
            event = isNote ? notes[ni++] : triggers[ti++],
            v = allocateVoice(voices, 8);
          v.active = true;
          v.age = 0;
          v.energy = 1;
          v.phase = v.phase2 = v.low = 0;
          v.velocity = isNote ? velocity(event) : clamp(event.value ?? 1, 0, 1);
          v.frequency = isNote
            ? clamp(midiToHz(event.note), 25, 4000)
            : param(p, "frequency", i);
          v.decay = param(p, "decay", i);
        }
        let sum = 0;
        const tone = param(p, "tone", i);
        for (const v of voices) {
          if (!v.active) continue;
          const t = v.age / sr,
            e = Math.exp((-6 * t) / v.decay);
          v.energy = e;
          if (e < 1e-5) {
            v.active = false;
            continue;
          }
          let value = 0,
            f = v.frequency;
          if (p.kind === "kick" || p.kind === "tom") {
            f *= 1 + (p.kind === "kick" ? 4 : 1.8) * tone * Math.exp(-t * 65);
            const click =
              (env.random() * 2 - 1) * Math.exp(-t * 800) * tone * 0.2;
            value = Math.sin(TAU * v.phase) * e + click;
            if (p.kind === "tom") value += Math.sin(TAU * v.phase2) * e * 0.3;
            v.phase2 = wrap(v.phase2 + (f * 1.43) / sr);
          } else {
            const white = env.random() * 2 - 1;
            v.low +=
              (p.kind === "hat" ? 0.3 : 0.1 + 0.3 * tone) * (white - v.low);
            const high = white - v.low;
            if (p.kind === "snare")
              value =
                high * e * (0.4 + tone * 0.6) +
                Math.sin(TAU * v.phase) * e * 0.4;
            else if (p.kind === "hat") {
              value =
                (high * 0.7 +
                  Math.sin(TAU * v.phase) * Math.sin(TAU * v.phase2) * 0.3) *
                e;
              f = Math.max(1200, v.frequency * 4);
              v.phase2 = wrap(v.phase2 + (f * 1.447) / sr);
            } else {
              const burst =
                t < 0.012
                  ? Math.exp(-t * 350)
                  : t < 0.024
                    ? Math.exp(-(t - 0.012) * 350)
                    : t < 0.036
                      ? Math.exp(-(t - 0.024) * 350)
                      : e * 0.6;
              value = high * burst * e;
            }
          }
          v.phase = wrap(v.phase + Math.min(sr * 0.45, f) / sr);
          v.age++;
          sum += value * v.velocity;
        }
        outs.out[i] = sum * param(p, "level", i);
      }
    },
    reset() {
      for (const v of voices) v.active = false;
    },
  };
}
function filter(env) {
  const sr = env.sampleRate;
  let ic1 = 0,
    ic2 = 0,
    a1 = 1,
    a2 = 0,
    a3 = 0,
    k = 1;
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        if (((ctx.frame + i) & 15) === 0) {
          const cutoff = clamp(param(p, "cutoff", i), 10, sr * 0.45),
            resonance = clamp(param(p, "resonance", i), 0, 0.97),
            g = Math.tan((Math.PI * cutoff) / sr);
          k = 2 - 1.95 * resonance;
          a1 = 1 / (1 + g * (g + k));
          a2 = g * a1;
          a3 = g * a2;
        }
        const drive = param(p, "drive", i),
          x =
            Math.tanh(input(ins, "in", i) * drive) /
            Math.max(1, Math.sqrt(drive)),
          v3 = x - ic2,
          v1 = a1 * ic1 + a2 * v3,
          v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = denormal(2 * v1 - ic1);
        ic2 = denormal(2 * v2 - ic2);
        outs.out[i] =
          p.mode === "highpass"
            ? x - k * v1 - v2
            : p.mode === "bandpass"
              ? v1
              : p.mode === "notch"
                ? x - k * v1
                : v2;
      }
    },
    reset() {
      ic1 = ic2 = 0;
    },
  };
}
function vca() {
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++)
        outs.out[i] =
          input(ins, "in", i) *
          (ins.cv ? ins.cv[i] : 1) *
          (ins.ring ? ins.ring[i] : 1) *
          param(p, "gain", i);
    },
  };
}
function mixer() {
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++)
        outs.out[i] =
          (input(ins, "a", i) * param(p, "gainA", i) +
            input(ins, "b", i) * param(p, "gainB", i) +
            input(ins, "c", i) * param(p, "gainC", i) +
            input(ins, "d", i) * param(p, "gainD", i)) *
          param(p, "level", i);
    },
  };
}
function saturator() {
  let held = 0,
    counter = 0;
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const dry = input(ins, "in", i),
          drive = param(p, "drive", i),
          mix = param(p, "mix", i),
          x = dry * drive;
        let wet;
        if (p.mode === "hard") wet = clamp(x, -1, 1);
        else if (p.mode === "crush") {
          if (counter-- <= 0) {
            const steps = 2 ** (Math.round(param(p, "bits", i)) - 1);
            held = Math.round(clamp(x, -1, 1) * steps) / steps;
            counter = Math.max(1, Math.round(param(p, "hold", i))) - 1;
          }
          wet = held;
        } else wet = Math.tanh(x) / Math.max(1, Math.sqrt(drive));
        outs.out[i] = dry * (1 - mix) + wet * mix;
      }
    },
  };
}
function wavefolder() {
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const dry = input(ins, "in", i),
          bias = param(p, "bias", i),
          folds = param(p, "folds", i),
          mix = param(p, "mix", i),
          wet =
            (Math.sin(((dry + bias) * folds * Math.PI) / 2) -
              Math.sin((bias * folds * Math.PI) / 2)) *
            0.7;
        outs.out[i] = dry * (1 - mix) + wet * mix;
      }
    },
  };
}

function delay(env) {
  const sr = env.sampleRate,
    buffer = new Float32Array(Math.ceil(sr * 2.1) + 4),
    length = buffer.length,
    slew = 1 - Math.exp(-1 / (0.035 * sr));
  let cursor = 0,
    low = 0,
    samples = null,
    alpha = 0.5;
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const target = clamp(param(p, "time", i) * sr, 1, length - 3);
        samples =
          samples === null ? target : samples + (target - samples) * slew;
        if (((ctx.frame + i) & 31) === 0)
          alpha =
            1 -
            Math.exp((-TAU * clamp(param(p, "tone", i), 10, sr * 0.45)) / sr);
        let read = cursor - samples;
        if (read < 0) read += length;
        const index = Math.floor(read),
          fraction = read - index,
          next = index + 1 === length ? 0 : index + 1,
          wet = buffer[index] * (1 - fraction) + buffer[next] * fraction,
          dry = input(ins, "in", i);
        low = denormal(low + alpha * (wet - low));
        buffer[cursor] = Math.tanh(
          dry + low * clamp(param(p, "feedback", i), -0.94, 0.94),
        );
        if (++cursor === length) cursor = 0;
        const mix = param(p, "mix", i);
        outs.out[i] = dry * (1 - mix) + wet * mix;
      }
    },
    reset() {
      buffer.fill(0);
      cursor = low = 0;
      samples = null;
    },
  };
}
function reverb(env) {
  const sr = env.sampleRate,
    ratios = [0.0297, 0.0371, 0.0411, 0.0437];
  const combs = Array.from({ length: 8 }, (_, i) => ({
    buffer: new Float32Array(Math.ceil(sr * 0.075) + 32),
    index: 0,
    low: 0,
    delay: 1,
    base: ratios[i & 3] * sr + (i >= 4 ? (23 * sr) / 44100 : 0),
  }));
  const allpass = Array.from({ length: 4 }, (_, i) => ({
    buffer: new Float32Array(
      Math.max(
        2,
        Math.round(
          sr * (i % 2 ? 0.0017 : 0.005) + (i >= 2 ? (13 * sr) / 44100 : 0),
        ),
      ),
    ),
    index: 0,
  }));
  return {
    process(ins, outs, p, ctx) {
      const size = 0.6 + clamp(param(p, "size"), 0, 1) * 0.9;
      for (const c of combs)
        c.delay = Math.min(c.buffer.length - 1, Math.round(c.base * size));
      for (let i = 0; i < ctx.length; i++) {
        const dry = input(ins, "in", i),
          feedback = 0.35 + clamp(param(p, "decay", i), 0, 0.98) * 0.6,
          damping = clamp(param(p, "damping", i), 0, 0.98);
        let l = 0,
          r = 0;
        for (let j = 0; j < 8; j++) {
          const c = combs[j];
          let read = c.index - c.delay;
          if (read < 0) read += c.buffer.length;
          const wet = c.buffer[read];
          c.low = denormal((1 - damping) * wet + damping * c.low);
          c.buffer[c.index] = Math.tanh(dry * 0.18 + c.low * feedback);
          if (++c.index === c.buffer.length) c.index = 0;
          if (j < 4) l += wet;
          else r += wet;
        }
        for (let j = 0; j < 4; j++) {
          const a = allpass[j],
            x = j < 2 ? l : r,
            delayed = a.buffer[a.index],
            value = delayed - x * 0.5;
          a.buffer[a.index] = x + value * 0.5;
          if (++a.index === a.buffer.length) a.index = 0;
          if (j < 2) l = value;
          else r = value;
        }
        const mix = param(p, "mix", i);
        l = dry * (1 - mix) + l * mix * 0.55;
        r = dry * (1 - mix) + r * mix * 0.55;
        outs.left[i] = l;
        outs.right[i] = r;
        outs.out[i] = (l + r) * 0.5;
      }
    },
    reset() {
      for (const c of combs) {
        c.buffer.fill(0);
        c.index = c.low = 0;
      }
      for (const a of allpass) {
        a.buffer.fill(0);
        a.index = 0;
      }
    },
  };
}
function chorus(env) {
  const sr = env.sampleRate,
    buffer = new Float32Array(Math.ceil(sr * 0.05) + 4),
    length = buffer.length;
  let cursor = 0,
    phase = 0;
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const dry = input(ins, "in", i);
        buffer[cursor] = dry;
        const delay =
          sr * (0.012 + Math.sin(TAU * phase) * 0.008 * param(p, "depth", i));
        let read = cursor - delay;
        if (read < 0) read += length;
        const index = Math.floor(read),
          fraction = read - index,
          next = index + 1 === length ? 0 : index + 1,
          wet = buffer[index] * (1 - fraction) + buffer[next] * fraction,
          mix = param(p, "mix", i);
        outs.out[i] = dry * (1 - mix) + wet * mix;
        phase = wrap(phase + param(p, "rate", i) / sr);
        if (++cursor === length) cursor = 0;
      }
    },
    reset() {
      buffer.fill(0);
      cursor = phase = 0;
    },
  };
}
function compressor(env) {
  let envelope = 0,
    smoothGain = 1;
  return {
    process(ins, outs, p, ctx) {
      const attack = Math.exp(
          -1 / (Math.max(0.001, param(p, "attack")) * env.sampleRate),
        ),
        release = Math.exp(
          -1 / (Math.max(0.005, param(p, "release")) * env.sampleRate),
        );
      for (let i = 0; i < ctx.length; i++) {
        const dry = input(ins, "in", i),
          magnitude = Math.abs(dry),
          coeff = magnitude > envelope ? attack : release;
        envelope = denormal(magnitude + coeff * (envelope - magnitude));
        const db = 20 * Math.log10(Math.max(1e-9, envelope)),
          over = db - param(p, "threshold", i),
          ratio = param(p, "ratio", i);
        let reduction = 0;
        if (over > 3) reduction = over * (1 - 1 / ratio);
        else if (over > -3)
          reduction = ((over + 3) ** 2 / 12) * (1 - 1 / ratio);
        const gain = 10 ** ((param(p, "makeup", i) - reduction) / 20);
        smoothGain += (gain - smoothGain) * 0.02;
        outs.out[i] = dry * smoothGain;
      }
    },
    reset() {
      envelope = 0;
      smoothGain = 1;
    },
  };
}
function pan() {
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const x = input(ins, "in", i) * param(p, "level", i),
          angle = ((clamp(param(p, "pan", i), -1, 1) + 1) * Math.PI) / 4;
        outs.left[i] = Math.cos(angle) * x;
        outs.right[i] = Math.sin(angle) * x;
      }
    },
  };
}
function output() {
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        const mono = input(ins, "in", i),
          gain = param(p, "gain", i);
        outs.left[i] = (mono + input(ins, "left", i)) * gain;
        outs.right[i] = (mono + input(ins, "right", i)) * gain;
      }
    },
  };
}
function lfo(env, initial) {
  let requestedPhase = initial.phase ?? 0,
    phase = requestedPhase,
    random = env.random() * 2 - 1;
  return {
    process(ins, outs, p, ctx) {
      if (p.phase !== requestedPhase) {
        requestedPhase = p.phase;
        phase = wrap(requestedPhase);
      }
      for (let i = 0; i < ctx.length; i++) {
        const value =
          p.wave === "triangle"
            ? 1 - 4 * Math.abs(phase - 0.5)
            : p.wave === "saw"
              ? 2 * phase - 1
              : p.wave === "square"
                ? phase < 0.5
                  ? 1
                  : -1
                : p.wave === "random"
                  ? random
                  : Math.sin(TAU * phase);
        outs.out[i] = value * param(p, "depth", i) + param(p, "offset", i);
        phase += param(p, "rate", i) / env.sampleRate;
        if (phase >= 1) {
          phase -= Math.floor(phase);
          random = env.random() * 2 - 1;
        }
      }
    },
    reset() {
      phase = initial.phase ?? 0;
      random = env.random() * 2 - 1;
    },
  };
}
function envelope(env) {
  let value = 0,
    vel = 1,
    stage = 2;
  return {
    process(ins, outs, p, ctx) {
      const triggers = ins.trigger || [],
        notes = ins.notes || [];
      let t = 0,
        n = 0;
      for (let i = 0; i < ctx.length; i++) {
        while (
          (t < triggers.length && triggers[t].offset <= i) ||
          (n < notes.length && notes[n].offset <= i)
        ) {
          if (t < triggers.length && triggers[t].offset <= i)
            vel = clamp(triggers[t++].value ?? 1, 0, 1);
          else vel = velocity(notes[n++]);
          stage = 0;
        }
        if (stage === 0) {
          value += 1 / Math.max(1, param(p, "attack", i) * env.sampleRate);
          if (value >= 1) {
            value = 1;
            stage = 1;
          }
        } else if (stage === 1) {
          value *= Math.exp(
            -7 / Math.max(1, param(p, "decay", i) * env.sampleRate),
          );
          if (value < 1e-6) {
            value = 0;
            stage = 2;
          }
        }
        outs.out[i] =
          value * vel * param(p, "depth", i) + param(p, "offset", i);
      }
    },
    reset() {
      value = 0;
      stage = 2;
    },
  };
}
function follower(env) {
  let value = 0;
  return {
    process(ins, outs, p, ctx) {
      const attack = Math.exp(
          -1 / (Math.max(0.001, param(p, "attack")) * env.sampleRate),
        ),
        release = Math.exp(
          -1 / (Math.max(0.001, param(p, "release")) * env.sampleRate),
        );
      for (let i = 0; i < ctx.length; i++) {
        const magnitude = Math.abs(input(ins, "in", i)),
          coeff = magnitude > value ? attack : release;
        value = denormal(magnitude + coeff * (value - magnitude));
        outs.out[i] = value * param(p, "gain", i);
      }
    },
    reset() {
      value = 0;
    },
  };
}
function slew(env) {
  let value = 0;
  return {
    process(ins, outs, p, ctx) {
      const rise =
          1 -
          Math.exp(-1 / (Math.max(0.001, param(p, "rise")) * env.sampleRate)),
        fall =
          1 -
          Math.exp(-1 / (Math.max(0.001, param(p, "fall")) * env.sampleRate));
      for (let i = 0; i < ctx.length; i++) {
        const target = input(ins, "in", i);
        value = denormal(
          value + (target - value) * (target > value ? rise : fall),
        );
        outs.out[i] = value;
      }
    },
    reset() {
      value = 0;
    },
  };
}
function mathNode() {
  return {
    process(ins, outs, p, ctx) {
      for (let i = 0; i < ctx.length; i++) {
        let value =
          input(ins, "in", i) * param(p, "scale", i) + param(p, "bias", i);
        const quantum = param(p, "quantize", i);
        if (quantum > 0) value = Math.round(value / quantum) * quantum;
        const min = param(p, "min", i),
          max = param(p, "max", i);
        outs.out[i] = clamp(value, Math.min(min, max), Math.max(min, max));
      }
    },
  };
}
function sampleHold(env) {
  let value = 0;
  return {
    process(ins, outs, p, ctx) {
      const triggers = ins.trigger || [];
      let e = 0;
      for (let i = 0; i < ctx.length; i++) {
        while (e < triggers.length && triggers[e].offset <= i) {
          value = ins.in ? ins.in[i] : env.random() * 2 - 1;
          e++;
        }
        outs.out[i] = value * param(p, "depth", i) + param(p, "offset", i);
      }
    },
    reset() {
      value = 0;
    },
  };
}
export function createDSPNode(type, params, env) {
  switch (type) {
    case "oscillator":
      return oscillator(env);
    case "noise":
      return noise(env);
    case "voice":
      return polyVoice(env, false);
    case "fmVoice":
      return polyVoice(env, true);
    case "pluck":
      return pluck(env);
    case "modal":
      return modal(env);
    case "drum":
      return drum(env);
    case "filter":
      return filter(env);
    case "vca":
      return vca();
    case "mixer":
      return mixer();
    case "saturator":
      return saturator();
    case "wavefolder":
      return wavefolder();
    case "delay":
      return delay(env);
    case "reverb":
      return reverb(env);
    case "chorus":
      return chorus(env);
    case "compressor":
      return compressor(env);
    case "pan":
      return pan();
    case "output":
      return output();
    case "lfo":
      return lfo(env, params);
    case "envelope":
      return envelope(env);
    case "follower":
      return follower(env);
    case "slew":
      return slew(env);
    case "math":
      return mathNode();
    case "sampleHold":
      return sampleHold(env);
    default:
      return null;
  }
}
