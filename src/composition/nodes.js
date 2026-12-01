import { clamp, param } from '../engine/math.js';
import { SCALE_NAMES, CHORDS, getScale, degreeToMidi, quantizeMidi, voiceLead, positiveMod } from './harmony.js';

const n = (value, min, max, extras = {}) => ({ default: value, min, max, ...extras });
const choice = (value, values) => ({ default: value, type: 'enum', values, modulatable: false });
const array = (value, allowNull = false) => ({ default: value, type: 'array', modulatable: false, allowNull });
const pitchParams = { root: n(48, 12, 108, { unit: 'MIDI', step: 1 }), scale: choice('minor', SCALE_NAMES), custom: { default: '0,200,300,500,700,800,1000', type: 'string', modulatable: false }, period: n(1200, 100, 4800, { unit: 'cents', modulatable: false }) };
const noteParams = { gate: n(0.75, 0.02, 8, { unit: 'steps' }), velocity: n(0.72, 0.01, 1) };

export const COMPOSITION_DEFINITIONS = [
  { type: 'clock', name: 'Clock', category: 'Time', description: 'Sample-positioned pulse clock. Division is pulses per quarter note; swing delays every second pulse.', inputs: {}, outputs: { out: 'trigger', phase: 'control' }, params: { division: n(4, 0.125, 16, { unit: '/beat', modulatable: false }), swing: n(0, 0, 0.48), phase: n(0, 0, 16, { unit: 'beats', modulatable: false }) } },
  { type: 'euclidean', name: 'Euclidean rhythm', category: 'Time', description: 'Distribute a chosen number of pulses as evenly as possible over a cycle.', inputs: { clock: 'trigger' }, outputs: { out: 'trigger', value: 'control' }, params: { steps: n(16, 1, 64, { integer: true, modulatable: false }), pulses: n(5, 0, 64, { integer: true, modulatable: false }), rotation: n(0, -64, 64, { integer: true, modulatable: false }), probability: n(1, 0, 1) } },
  { type: 'sequencer', name: 'Step sequencer', category: 'Composition', description: 'A scale-degree motif; null entries are rests. Ratchets stay sample-positioned across blocks.', inputs: { clock: 'trigger' }, outputs: { out: 'event', pitch: 'control' }, params: { ...pitchParams, ...noteParams, pattern: array([0, 2, 4, 7, 5, 4, 2, 1], true), direction: choice('forward', ['forward', 'reverse', 'pendulum', 'random']), probability: n(1, 0, 1), ratchet: n(1, 1, 8, { integer: true, modulatable: false }), transpose: n(0, -24, 24) } },
  { type: 'randomWalk', name: 'Bounded walk', category: 'Generative', description: 'A seeded melodic walk with reflecting boundaries, a centre of gravity and recurring remembered notes.', inputs: { clock: 'trigger', bias: 'control' }, outputs: { out: 'event', pitch: 'control' }, params: { ...pitchParams, ...noteParams, low: n(-7, -28, 28, { integer: true }), high: n(14, -28, 42, { integer: true }), step: n(2, 1, 7, { integer: true }), gravity: n(0.3, 0, 1), memory: n(0.25, 0, 1), probability: n(0.9, 0, 1) } },
  { type: 'markov', name: 'Tonal orbit', category: 'Generative', description: 'Weighted motif-state transitions with phrase cadences. Tension changes harmonic reach without discarding musical memory.', inputs: { clock: 'trigger', tension: 'control' }, outputs: { out: 'event', pitch: 'control', state: 'control' }, params: { ...pitchParams, ...noteParams, degrees: array([0, 2, 4, 6, 7, 4, 2, 1]), continuity: n(0.65, 0, 1), tension: n(0.3, 0, 1), cadence: n(0.8, 0, 1), phrase: n(16, 4, 64, { integer: true, modulatable: false }) } },
  { type: 'shiftRegister', name: 'Memory loom', category: 'Generative', description: 'A seeded bit loop. Locked registers repeat exactly; mutation slowly rewrites the motif.', inputs: { clock: 'trigger' }, outputs: { out: 'event', voltage: 'control', pitch: 'control' }, params: { ...pitchParams, ...noteParams, length: n(12, 4, 24, { integer: true, modulatable: false }), mutation: n(0.06, 0, 1), range: n(14, 1, 28, { integer: true }), density: n(0.85, 0, 1) } },
  { type: 'probability', name: 'Probability gate', category: 'Time', description: 'Seeded event thinning. A connected density signal multiplies the probability.', inputs: { in: 'trigger', notes: 'event', density: 'control' }, outputs: { out: 'trigger', notes: 'event' }, params: { probability: n(0.7, 0, 1) } },
  { type: 'chord', name: 'Chord garden', category: 'Harmony', description: 'Chord construction, inversions, octave spread, minimal-motion voice leading and sample-positioned strumming.', inputs: { in: 'event' }, outputs: { out: 'event' }, params: { quality: choice('minor7', Object.keys(CHORDS)), inversion: n(0, 0, 3, { integer: true }), spread: n(0, 0, 2, { integer: true }), strum: n(0, 0, 250, { unit: 'ms' }), voiceLeading: choice('on', ['on', 'off']), velocity: n(0.75, 0.05, 1), transpose: n(0, -24, 24) } },
  { type: 'arpeggiator', name: 'Arpeggiator', category: 'Harmony', description: 'Capture incoming chords and traverse them on an independent clock. A starting triad plays before the first chord arrives.', inputs: { notes: 'event', clock: 'trigger' }, outputs: { out: 'event', pitch: 'control' }, params: { ...noteParams, root: n(60, 12, 108), direction: choice('up', ['up', 'down', 'pendulum', 'random']), octaves: n(2, 1, 4, { integer: true, modulatable: false }) } },
  { type: 'quantizer', name: 'Pitch quantizer', category: 'Harmony', description: 'Quantize note streams and control pitch, including custom cents scales and non-octave periods.', inputs: { in: 'event', pitch: 'control' }, outputs: { out: 'event', pitch: 'control' }, params: { ...pitchParams, transpose: n(0, -24, 24) } },
  { type: 'mutator', name: 'Motif prism', category: 'Generative', description: 'Seeded phrase transformations: octave displacement, bounded reflection and transposition. Structure survives mutation.', inputs: { in: 'event' }, outputs: { out: 'event' }, params: { amount: n(0.18, 0, 1), transpose: n(0, -24, 24), pivot: n(60, 24, 96), reflection: n(0.15, 0, 1), low: n(36, 0, 120), high: n(84, 12, 127), phrase: n(8, 1, 64, { integer: true, modulatable: false }) } },
  { type: 'scene', name: 'Arc conductor', category: 'Generative', description: 'Four compositional states shape density, tension and register. Audio energy can influence the next transition through a control-delay feedback path.', inputs: { clock: 'trigger', energy: 'control' }, outputs: { density: 'control', tension: 'control', transpose: 'control', out: 'trigger' }, params: { steps: n(16, 1, 128, { integer: true, modulatable: false }), variation: n(0.2, 0, 1), response: n(0.35, 0, 1), density: n(0.85, 0, 1), tension: n(0.5, 0, 1) } },
  { type: 'macro', name: 'Macro voltage', category: 'Modulation', description: 'A named constant control voltage. Route it to parameter ports with explicit cable depth.', inputs: {}, outputs: { out: 'control' }, params: { value: n(0.5, -1, 1) } },
];

const LIMIT = 256;
function push(out, event) { if (out.length < LIMIT) out.push(event); }
function sample(input, offset, fallback = 0) { return input ? input[offset] ?? fallback : fallback; }
function pitchContext(p, offset = 0) { const period = param(p, 'period', offset) / 100; return { root: param(p, 'root', offset), scale: getScale(p.scale, p.custom, period * 100), period }; }
function noteFor(degree, p, offset = 0) { const h = pitchContext(p, offset); return clamp(degreeToMidi(degree, h.root, h.scale, h.period), 0, 127); }
function duration(tick, p, ctx, offset = tick.offset) { return clamp(param(p, 'gate', offset) * (tick.interval || 60 / ctx.bpm / 4), 0.002, 120); }
function musicalEvent(tick, note, p, ctx, gain = 1) { return { offset: tick.offset, note, velocity: clamp(param(p, 'velocity', tick.offset) * (tick.value ?? 1) * gain, 0, 1), duration: duration(tick, p, ctx) }; }
function heldPitch(out, events, length, state, key = 'pitch') {
  const buffer = out[key]; if (!buffer) return;
  let at = 0;
  for (const event of events) { buffer.fill(state.value, at, event.offset); state.value = event.note; at = event.offset; }
  buffer.fill(state.value, at, length);
}
function makePending() {
  const queue = [];
  return {
    emit(out, event, frame, ctx) { if (frame < ctx.frame + ctx.length) push(out, { ...event, offset: Math.max(0, frame - ctx.frame) }); else if (queue.length < LIMIT) queue.push({ ...event, frame }); },
    drain(out, ctx) {
      if (!queue.length) return;
      let write = 0;
      for (let i = 0; i < queue.length; i++) { const event = queue[i]; if (event.frame < ctx.frame + ctx.length) push(out, { offset: Math.max(0, event.frame - ctx.frame), note: event.note, velocity: event.velocity, duration: event.duration }); else queue[write++] = event; }
      queue.length = write;
    },
  };
}
function order(events) { if (events.length > 1) events.sort((a, b) => a.offset - b.offset); }

export function createCompositionNode(type, initial, env) {
  const random = env.random;
  if (type === 'clock') {
    let anchorFrame = 0, anchorBeat = 0, lastBpm = 0, index = 0, lastDivision = 0;
    return { process(_input, output, p, ctx) {
      const bpm = ctx.bpm;
      if (!lastBpm) lastBpm = bpm;
      if (lastBpm !== bpm) { anchorBeat += (ctx.frame - anchorFrame) * lastBpm / (ctx.sampleRate * 60); anchorFrame = ctx.frame; lastBpm = bpm; }
      const perBeat = ctx.sampleRate * 60 / bpm, beat = anchorBeat + (ctx.frame - anchorFrame) / perBeat;
      const division = param(p, 'division', 0), phase = param(p, 'phase', 0);
      if (lastDivision && division !== lastDivision) index = Math.max(0, Math.ceil((beat - phase) * division));
      lastDivision = division;
      if (ctx.playing !== false) for (let guard = 0; guard < LIMIT; guard++) {
        const swing = param(p, 'swing', 0), tickBeat = phase + (index + (index % 2 ? swing : 0)) / division;
        const frame = anchorFrame + Math.round((tickBeat - anchorBeat) * perBeat);
        if (frame >= ctx.frame + ctx.length) break;
        if (frame >= ctx.frame) push(output.out, { offset: frame - ctx.frame, index, beat: tickBeat, value: index % Math.max(1, Math.round(division * ctx.beatsPerBar)) === 0 ? 1 : 0.85, interval: perBeat / ctx.sampleRate / division });
        index++;
      }
      for (let i = 0; i < ctx.length; i++) output.phase[i] = positiveMod((beat + i / perBeat) * division, 1);
    } };
  }
  if (type === 'euclidean') {
    let index = 0, value = 0;
    return { process(input, output, p, ctx) {
      const steps = Math.round(param(p, 'steps')), pulses = Math.min(steps, Math.round(param(p, 'pulses'))), rotation = Math.round(param(p, 'rotation')); let at = 0;
      for (const event of input.clock || []) {
        output.value.fill(value, at, event.offset); const hit = positiveMod((index - rotation) * pulses, steps) < pulses; value = hit ? 1 : 0;
        if (hit && random() < param(p, 'probability', event.offset)) push(output.out, { ...event, index }); index++; at = event.offset;
      }
      output.value.fill(value, at, ctx.length);
    } };
  }
  if (type === 'sequencer') {
    let index = 0; const held = { value: initial.root ?? 48 }, pending = makePending();
    return { process(input, output, p, ctx) {
      pending.drain(output.out, ctx); const pattern = Array.isArray(p.pattern) && p.pattern.length ? p.pattern : [0];
      const size = Math.min(pattern.length, 256), ratchet = Math.round(param(p, 'ratchet'));
      for (const tick of input.clock || []) {
        let step;
        if (p.direction === 'random') step = Math.floor(random() * size);
        else if (p.direction === 'reverse') step = size - 1 - index % size;
        else if (p.direction === 'pendulum') { const pos = index % Math.max(1, 2 * size - 2); step = pos < size ? pos : 2 * size - 2 - pos; }
        else step = index % size;
        index++; const degree = pattern[step];
        if (degree == null || !Number.isFinite(Number(degree)) || random() >= param(p, 'probability', tick.offset)) continue;
        const note = noteFor(Number(degree), p, tick.offset) + param(p, 'transpose', tick.offset), event = musicalEvent(tick, clamp(note, 0, 127), p, ctx);
        const spacing = (tick.interval || 60 / ctx.bpm / 4) * ctx.sampleRate / ratchet; event.duration /= ratchet;
        for (let r = 0; r < ratchet; r++) pending.emit(output.out, { ...event, velocity: event.velocity * (r ? 0.82 : 1) }, ctx.frame + tick.offset + Math.round(spacing * r), ctx);
      }
      order(output.out); heldPitch(output, output.out, ctx.length, held);
    } };
  }
  return createExtended(type, initial, env);
}

function createExtended(type, initial, env) {
  const random = env.random;
  if (type === 'randomWalk') {
    let degree = 0, index = 0;
    const memory = new Float32Array(8), held = { value: initial.root ?? 48 };
    return { process(input, output, p, ctx) {
      for (const tick of input.clock || []) {
        const i = tick.offset, low = Math.min(param(p, 'low', i), param(p, 'high', i)), high = Math.max(param(p, 'low', i), param(p, 'high', i)), centre = (low + high) / 2;
        if (index >= memory.length && random() < param(p, 'memory', i)) degree = clamp(memory[index % memory.length], low, high);
        else {
          const gravity = param(p, 'gravity', i) * Math.sign(centre - degree) * 0.4, bias = clamp(sample(input.bias, i), -1, 1) * 0.35;
          const step = 1 + Math.floor(random() * Math.max(1, param(p, 'step', i)));
          degree += (random() < clamp(0.5 + gravity + bias, 0.05, 0.95) ? 1 : -1) * step;
          if (degree < low) degree = low + (low - degree);
          if (degree > high) degree = high - (degree - high);
          degree = clamp(Math.round(degree), low, high); memory[index % memory.length] = degree;
        }
        index++;
        if (random() < param(p, 'probability', i)) push(output.out, musicalEvent(tick, noteFor(degree, p, i), p, ctx));
      }
      heldPitch(output, output.out, ctx.length, held);
    } };
  }
  if (type === 'markov') {
    let state = 0, count = 0; const held = { value: initial.root ?? 48 };
    return { process(input, output, p, ctx) {
      const degrees = Array.isArray(p.degrees) && p.degrees.length ? p.degrees : [0, 2, 4, 7];
      state = positiveMod(state, degrees.length);
      const phrase = Math.round(param(p, 'phrase')); let at = 0, normalizedState = state / Math.max(1, degrees.length - 1);
      for (const tick of input.clock || []) {
        output.state.fill(normalizedState, at, tick.offset);
        const i = tick.offset, tension = clamp(param(p, 'tension', i) + sample(input.tension, i) * 0.5, 0, 1);
        if (count % phrase === phrase - 1 && random() < param(p, 'cadence', i)) state = 0;
        else if (random() < param(p, 'continuity', i)) state = (state + 1) % degrees.length;
        else { const direction = random() < 0.5 ? -1 : 1, reach = 1 + Math.floor(random() * (1 + tension * Math.min(5, degrees.length))); state = positiveMod(state + direction * reach, degrees.length); }
        count++; const degree = Number(degrees[state]);
        if (Number.isFinite(degree)) push(output.out, musicalEvent(tick, noteFor(degree, p, i), p, ctx));
        normalizedState = state / Math.max(1, degrees.length - 1); at = i;
      }
      output.state.fill(normalizedState, at, ctx.length); heldPitch(output, output.out, ctx.length, held);
    } };
  }
  if (type === 'shiftRegister') {
    let register = Math.floor(random() * 0xffffff) || 1, voltage = 0; const held = { value: initial.root ?? 48 };
    return { process(input, output, p, ctx) {
      const length = Math.round(param(p, 'length')), mask = (1 << length) - 1, voltageMask = (1 << Math.min(8, length)) - 1; let at = 0;
      for (const tick of input.clock || []) {
        output.voltage.fill(voltage, at, tick.offset);
        const i = tick.offset, flip = random() < param(p, 'mutation', i) ? 1 : 0, bit = ((register >>> (length - 1)) & 1) ^ flip;
        register = ((register << 1) | bit) & mask; voltage = (register & voltageMask) / voltageMask;
        const degree = Math.floor(voltage * param(p, 'range', i));
        if (random() < param(p, 'density', i)) push(output.out, musicalEvent(tick, noteFor(degree, p, i), p, ctx)); at = i;
      }
      output.voltage.fill(voltage, at, ctx.length); heldPitch(output, output.out, ctx.length, held);
    } };
  }
  return createHarmonyNode(type, initial, env);
}

function createHarmonyNode(type, initial, env) {
  const random = env.random;
  if (type === 'probability') return { process(input, output, p) {
    for (const [source, target] of [['in', 'out'], ['notes', 'notes']]) for (const event of input[source] || []) {
      const density = input.density ? clamp(sample(input.density, event.offset), 0, 1) : 1;
      if (random() < param(p, 'probability', event.offset) * density) push(output[target], { ...event });
    }
  } };
  if (type === 'chord') {
    let previous = null; const pending = makePending();
    return { process(input, output, p, ctx) {
      pending.drain(output.out, ctx);
      for (const event of input.in || []) {
        const i = event.offset, intervals = CHORDS[p.quality] || CHORDS.minor, inversion = Math.round(param(p, 'inversion', i)) % intervals.length;
        let notes = intervals.map((interval, index) => event.note + interval + (index < inversion ? 12 : 0) + param(p, 'transpose', i)).sort((a, b) => a - b);
        if (p.voiceLeading === 'on') notes = voiceLead(notes, previous); previous = notes;
        const spread = Math.round(param(p, 'spread', i));
        for (let j = 0; j < notes.length; j++) {
          const note = clamp(notes[j] + (j % 2 ? spread * 12 : 0), 0, 127), emitted = { note, velocity: clamp(event.velocity * param(p, 'velocity', i), 0, 1), duration: event.duration };
          pending.emit(output.out, emitted, ctx.frame + i + Math.round(j * param(p, 'strum', i) * ctx.sampleRate / 1000), ctx);
        }
      }
      order(output.out);
    } };
  }
  if (type === 'arpeggiator') {
    let chord = [initial.root ?? 60, (initial.root ?? 60) + 3, (initial.root ?? 60) + 7], index = 0, groupFrame = -1, hasCapturedChord = false; const held = { value: initial.root ?? 60 };
    function accept(event, frame) {
      hasCapturedChord = true;
      if (groupFrame !== frame) { chord = []; groupFrame = frame; }
      if (chord.length < 16 && !chord.includes(event.note)) chord.push(event.note); chord.sort((a, b) => a - b);
    }
    return { process(input, output, p, ctx) {
      const events = input.notes || [], clocks = input.clock || []; let at = 0;
      for (const tick of clocks) {
        while (at < events.length && events[at].offset <= tick.offset) { accept(events[at], ctx.frame + events[at].offset); at++; }
        if (!hasCapturedChord) { const root = param(p, 'root', tick.offset); chord[0] = root; chord[1] = root + 3; chord[2] = root + 7; }
        if (!chord.length) continue;
        const size = chord.length * Math.round(param(p, 'octaves')); let step;
        if (p.direction === 'random') step = Math.floor(random() * size);
        else if (p.direction === 'down') step = size - 1 - index % size;
        else if (p.direction === 'pendulum') { const pos = index % Math.max(1, 2 * size - 2); step = pos < size ? pos : size * 2 - 2 - pos; }
        else step = index % size;
        const note = clamp(chord[step % chord.length] + 12 * Math.floor(step / chord.length), 0, 127); push(output.out, musicalEvent(tick, note, p, ctx)); index++;
      }
      while (at < events.length) { accept(events[at], ctx.frame + events[at].offset); at++; }
      heldPitch(output, output.out, ctx.length, held);
    } };
  }
  if (type === 'quantizer') return { process(input, output, p, ctx) {
    const h = pitchContext(p);
    for (const event of input.in || []) push(output.out, { ...event, note: clamp(quantizeMidi(event.note, h.root, h.scale, h.period) + param(p, 'transpose', event.offset), 0, 127) });
    for (let i = 0; i < ctx.length; i++) output.pitch[i] = quantizeMidi(sample(input.pitch, i, h.root), h.root, h.scale, h.period) + param(p, 'transpose', i);
  } };
  return createExperimentalNode(type, initial, env);
}

function createExperimentalNode(type, initial, env) {
  const random = env.random;
  if (type === 'mutator') {
    let count = 0, displacement = 0, reflected = false;
    return { process(input, output, p) {
      for (const event of input.in || []) {
        const i = event.offset, phrase = Math.round(param(p, 'phrase'));
        if (count++ % phrase === 0) { displacement = random() < param(p, 'amount', i) ? (random() < 0.5 ? -12 : 12) : 0; reflected = random() < param(p, 'reflection', i); }
        let note = (reflected ? 2 * param(p, 'pivot', i) - event.note : event.note) + displacement + param(p, 'transpose', i);
        const low = Math.min(param(p, 'low', i), param(p, 'high', i)), high = Math.max(param(p, 'low', i), param(p, 'high', i));
        while (note < low) note += 12; while (note > high && note - 12 >= low) note -= 12;
        push(output.out, { ...event, note: clamp(note, low, high) });
      }
    } };
  }
  if (type === 'scene') {
    let count = 0, state = 0, density = 0.55 * (initial.density ?? 0.85), tension = 0.15 * (initial.tension ?? 0.5), transpose = 0;
    const states = [[0.55, 0.15, 0], [0.85, 0.45, 0], [1, 0.85, 12], [0.35, 0.2, -12]];
    return { process(input, output, p, ctx) {
      let at = 0;
      for (const event of input.clock || []) {
        output.density.fill(density, at, event.offset); output.tension.fill(tension, at, event.offset); output.transpose.fill(transpose, at, event.offset);
        if (count++ % Math.round(param(p, 'steps')) === 0) {
          const i = event.offset, energy = clamp(sample(input.energy, i), 0, 1);
          if (count > 1) {
            if (energy > 0.3 && random() < param(p, 'response', i)) state = 3;
            else if (random() < param(p, 'variation', i)) state = (state + (random() < 0.5 ? 2 : 3)) % states.length;
            else state = (state + 1) % states.length;
          }
          density = states[state][0] * param(p, 'density', i); tension = states[state][1] * param(p, 'tension', i); transpose = states[state][2];
          push(output.out, { ...event, index: state, value: density });
        }
        at = event.offset;
      }
      output.density.fill(density, at, ctx.length); output.tension.fill(tension, at, ctx.length); output.transpose.fill(transpose, at, ctx.length);
    } };
  }
  if (type === 'macro') return { process(_input, output, p, ctx) {
    if (typeof p.value === 'number') output.out.fill(p.value, 0, ctx.length); else for (let i = 0; i < ctx.length; i++) output.out[i] = param(p, 'value', i);
  } };
  return null;
}
