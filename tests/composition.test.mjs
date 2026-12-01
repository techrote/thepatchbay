import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPOSITION_DEFINITIONS, createCompositionNode } from '../src/composition/nodes.js';
import { SCALES, getScale, degreeToMidi, quantizeMidi, voiceLead, euclideanPattern } from '../src/composition/harmony.js';
import { createRandom } from '../src/engine/math.js';

function rig(type, overrides = {}, options = {}) {
  const definition = COMPOSITION_DEFINITIONS.find(d => d.type === type);
  const params = Object.fromEntries(Object.entries(definition.params).map(([key, p]) => [key, structuredClone(p.default)]));
  Object.assign(params, overrides);
  const sampleRate = options.sampleRate || 8000, blockSize = options.blockSize || 128;
  const processor = createCompositionNode(type, params, { sampleRate, blockSize, random: createRandom(options.seed ?? 1234), seed: options.seed ?? 1234, id: 'test' });
  const outputs = Object.fromEntries(Object.entries(definition.outputs).map(([key, domain]) => [key, domain === 'audio' || domain === 'control' ? new Float32Array(blockSize) : []]));
  return { params, outputs, step(frame = 0, inputs = {}, bpm = 120, length = blockSize) {
    for (const out of Object.values(outputs)) Array.isArray(out) ? out.length = 0 : out.fill(0);
    processor.process(inputs, outputs, params, { frame, length, sampleRate, bpm, beatsPerBar: 4, playing: true }); return outputs;
  } };
}
function clockEvents({ duration = 10, sampleRate = 8000, blockSize = 128, bpm = 123, division = 4, swing = 0 } = {}) {
  const r = rig('clock', { division, swing }, { sampleRate, blockSize }), events = [], total = Math.round(duration * sampleRate);
  for (let frame = 0; frame < total; frame += blockSize) for (const e of r.step(frame, {}, bpm, Math.min(blockSize, total - frame)).out) events.push({ ...e, frame: frame + e.offset });
  return events;
}

test('negative scale degrees and fractional MIDI preserve musical pitch', () => {
  assert.equal(degreeToMidi(-1, 48, SCALES.minor), 46);
  assert.equal(degreeToMidi(7, 48, SCALES.minor), 60);
  const custom = getScale('custom', '0,150,350,700,1050', 1200);
  assert.equal(degreeToMidi(1, 60, custom), 61.5);
  assert.equal(quantizeMidi(61.2, 60, custom), 61.5);
  assert.equal(degreeToMidi(5, 60, custom, 19), 79);
  assert.deepEqual(getScale('custom', 'bad, -5, 1200, 0, 0, 300'), [0, 3]);
  assert.equal(degreeToMidi(1, 48, getScale('major', '', 2400), 24), 52);
  assert.equal(degreeToMidi(7, 48, getScale('major', '', 2400), 24), 72);
});

test('voice leading reduces aggregate movement without changing pitch classes', () => {
  const previous = [60, 64, 67], source = [67, 71, 74], result = voiceLead(source, previous);
  const movement = notes => notes.reduce((sum, n, i) => sum + Math.abs(n - previous[i]), 0);
  assert.ok(movement(result) < movement(source));
  assert.deepEqual(result.map(n => n % 12).sort(), source.map(n => n % 12).sort());
});

test('Euclidean patterns preserve pulse count and maximally even gaps', () => {
  for (let steps = 1; steps <= 32; steps++) for (let pulses = 0; pulses <= steps; pulses++) {
    const pattern = euclideanPattern(steps, pulses, 3), indices = pattern.flatMap((hit, i) => hit ? [i] : []);
    assert.equal(indices.length, pulses);
    if (pulses > 1) {
      const gaps = indices.map((index, i) => (indices[(i + 1) % pulses] - index + steps) % steps);
      assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1);
    }
  }
});

test('clock has no cumulative scheduler drift over two minutes', () => {
  const sampleRate = 44100, bpm = 123.456, division = 7, swing = 0.31;
  const events = clockEvents({ duration: 120, sampleRate, bpm, division, swing });
  for (let i = 0; i < events.length; i++) assert.equal(events[i].frame, Math.round((i + (i % 2 ? swing : 0)) / division * sampleRate * 60 / bpm));
  assert.ok(events.length > 1700);
});

test('clock positions are invariant to render block size', () => {
  const opts = { duration: 8, bpm: 137.3, division: 5, swing: 0.29 };
  assert.deepEqual(clockEvents({ ...opts, blockSize: 37 }).map(e => e.frame), clockEvents({ ...opts, blockSize: 128 }).map(e => e.frame));
});

test('tempo changes retain continuous musical phase', () => {
  const r = rig('clock', { division: 4 }); const events = [];
  for (let frame = 0; frame < 12000; frame += 128) {
    const bpm = frame < 4096 ? 120 : 90;
    for (const e of r.step(frame, {}, bpm).out) events.push({ ...e, frame: frame + e.offset });
  }
  assert.equal(new Set(events.map(e => e.index)).size, events.length);
  assert.equal(events.find(e => e.index === 5).frame, 4096 + Math.round((1.25 - 1.024) * 8000 * 60 / 90));
});

test('sequencer plays every entry of a full schema-length motif before repeating', () => {
  const pattern = Array(256).fill(0); pattern[128] = 2; pattern[255] = 4;
  const notes = generated('sequencer', 123, { pattern, root: 60, scale: 'major' }, 257);
  assert.equal(notes.length, 257);
  assert.equal(notes[128], 64);
  assert.equal(notes[255], 67);
  assert.equal(notes[256], 60);
});

test('ratchets survive block boundaries, retain durations and remain ordered', () => {
  const r = rig('sequencer', { pattern: [0], root: 60, ratchet: 4, probability: 1, gate: 0.8 }), result = [];
  for (let frame = 0; frame < 1024; frame += 128) {
    const clock = frame === 0 ? [{ offset: 120, index: 0, value: 1, interval: 0.1 }] : [];
    for (const event of r.step(frame, { clock }).out) result.push({ ...event, frame: frame + event.offset });
  }
  assert.deepEqual(result.map(e => e.frame), [120, 320, 520, 720]);
  assert.ok(result.every(e => Math.abs(e.duration - 0.02) < 1e-12 && e.note === 60));
});
test('very slow clock gates stay within runtime note-duration limits', () => {
  const r = rig('sequencer', { gate: 8, probability: 1 });
  const events = r.step(0, { clock: [{ offset: 0, interval: 24, value: 1, index: 0 }] }).out;
  assert.equal(events.length, 1); assert.equal(events[0].duration, 120);
});

test('strummed chord notes cross blocks without loss', () => {
  const r = rig('chord', { quality: 'major', strum: 20, voiceLeading: 'off' }), result = [];
  for (let frame = 0; frame < 768; frame += 128) {
    const input = frame === 0 ? [{ offset: 120, note: 60, velocity: 0.8, duration: 0.5 }] : [];
    for (const event of r.step(frame, { in: input }).out) result.push({ note: event.note, frame: frame + event.offset });
  }
  assert.deepEqual(result, [{ note: 60, frame: 120 }, { note: 64, frame: 280 }, { note: 67, frame: 440 }]);
});

test('arpeggiator observes chord updates before simultaneous clock ticks', () => {
  const r = rig('arpeggiator', { octaves: 1, direction: 'up' });
  const notes = [60, 64, 67].map(note => ({ offset: 0, note })).concat([62, 65, 69].map(note => ({ offset: 75, note })));
  const clock = [0, 50, 100].map((offset, index) => ({ offset, index, value: 1, interval: 0.1 }));
  assert.deepEqual(r.step(0, { notes, clock }).out.map(e => e.note), [60, 64, 69]);
});
test('arpeggiator starting root responds to live edits before chord capture', () => {
  const r = rig('arpeggiator', { root: 60, octaves: 1 });
  const tick = { offset: 0, index: 0, value: 1, interval: 0.1 };
  assert.equal(r.step(0, { clock: [tick] }).out[0].note, 60);
  r.params.root = 72;
  assert.equal(r.step(128, { clock: [{ ...tick, index: 1 }] }).out[0].note, 75);
});

function generated(type, seed, overrides = {}, ticks = 160) {
  const r = rig(type, overrides, { seed }), result = [];
  for (let k = 0; k < ticks; k++) for (const e of r.step(k * 128, { clock: [{ offset: 0, index: k, value: 1, interval: 0.125 }] }).out) result.push(e.note);
  return result;
}
test('generative melodies reproduce seeds and respond to new seeds', () => {
  for (const type of ['randomWalk', 'markov', 'shiftRegister']) {
    assert.deepEqual(generated(type, 777), generated(type, 777));
    assert.notDeepEqual(generated(type, 777), generated(type, 778));
  }
});
test('random walk stays within its selected scale and degree bounds', () => {
  const notes = generated('randomWalk', 7, { root: 48, low: -3, high: 8, probability: 1, step: 7 }, 500);
  const allowed = new Set(Array.from({ length: 12 }, (_, i) => degreeToMidi(i - 3, 48, SCALES.minor)));
  assert.ok(notes.every(n => allowed.has(n)));
});
test('locked memory loom repeats its register cycle', () => {
  const notes = generated('shiftRegister', 17, { length: 12, mutation: 0, density: 1 }, 36);
  assert.deepEqual(notes.slice(0, 12), notes.slice(12, 24));
  assert.deepEqual(notes.slice(12, 24), notes.slice(24));
});
test('short shift registers retain a usable pitch range', () => {
  const notes = generated('shiftRegister', 17, { length: 4, mutation: 0, density: 1, range: 14 }, 16);
  assert.ok(new Set(notes).size > 1);
  assert.ok(Math.max(...notes) > 55);
});
test('zero velocity is preserved by note generation and chord expansion', () => {
  const sequence = rig('sequencer', { probability: 1 });
  assert.equal(sequence.step(0, { clock: [{ offset: 0, index: 0, value: 0, interval: 0.1 }] }).out[0].velocity, 0);
  const chord = rig('chord');
  assert.ok(chord.step(0, { in: [{ offset: 0, note: 60, velocity: 0, duration: 0.1 }] }).out.every(e => e.velocity === 0));
});
test('remembered notes respect live changes to walk bounds', () => {
  const r = rig('randomWalk', { root: 48, low: -7, high: 0, memory: 1, probability: 1 });
  for (let i = 0; i < 16; i++) r.step(i * 128, { clock: [{ offset: 0, index: i, value: 1, interval: 0.1 }] });
  r.params.low = 7; r.params.high = 9;
  for (let i = 16; i < 32; i++) {
    const events = r.step(i * 128, { clock: [{ offset: 0, index: i, value: 1, interval: 0.1 }] }).out;
    assert.ok(events.every(e => e.note >= 60 && e.note <= 63));
  }
});
test('event expansion is bounded during an incoming storm', () => {
  const r = rig('chord', { quality: 'major7', strum: 0 });
  const input = Array.from({ length: 256 }, (_, i) => ({ offset: i % 128, note: 60, velocity: 1, duration: 0.1 })).sort((a, b) => a.offset - b.offset);
  const result = r.step(0, { in: input }).out;
  assert.equal(result.length, 256);
  assert.ok(result.every((e, i) => !i || e.offset >= result[i - 1].offset));
});
test('Arc conductor is causal, bounded and emits only state transitions', () => {
  const r = rig('scene', { steps: 4, variation: 0, response: 0, density: 1, tension: 1 });
  const states = [];
  for (let i = 0; i < 20; i++) {
    const out = r.step(i * 128, { clock: [{ offset: 0, index: i, value: 1 }] });
    states.push(...out.out.map(e => e.index));
    assert.ok(out.density.every(v => v >= 0 && v <= 1));
    assert.ok(out.tension.every(v => v >= 0 && v <= 1));
  }
  assert.deepEqual(states, [0, 1, 2, 3, 0]);
});
