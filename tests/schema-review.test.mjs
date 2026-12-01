import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyPatch, makeNode, validatePatch, normalizePatch } from '../src/engine/patch.js';
import { GraphEngine } from '../src/engine/runtime.js';

const wire = (id, from, port, to, input, gain = 1) => ({ id, from: { node: from, port }, to: { node: to, port: input }, gain });
function sourcePatch() {
  const p = createEmptyPatch(); p.nodes.unshift(makeNode('oscillator', 'source'));
  p.nodes[0].params.wave = 'sine'; p.connections = [wire('audio', 'source', 'out', 'output', 'in')]; return p;
}

test('metadata used by the editor and CLI has bounded text/array shapes', () => {
  const edits = [
    p => p.metadata.id = 'bad/id', p => p.metadata.id = {},
    p => p.metadata.category = { label: 'Ambient' }, p => p.metadata.category = 'x'.repeat(81),
    p => p.metadata.tags = 'ambient', p => p.metadata.tags = [null],
    p => p.metadata.tags = Array(33).fill('tag'), p => p.metadata.tags = ['x'.repeat(65)],
  ];
  for (const edit of edits) {
    const p = sourcePatch(); edit(p);
    assert.doesNotThrow(() => validatePatch(p));
    assert.equal(validatePatch(p).ok, false, JSON.stringify(p.metadata));
    assert.throws(() => normalizePatch(p));
  }
});

test('malformed JSON identifier objects produce diagnostics instead of coercion exceptions', () => {
  const edits = [
    p => p.version = { toString: null },
    p => p.nodes[0].type = { toString: null },
    p => p.nodes[0].id = { toString: null },
    p => p.connections[0].id = { toString: null },
    p => p.connections[0].from.port = { toString: null },
    p => p.connections[0].to.port = { toString: null },
    p => p.connections[0].from.node = { toString: null },
  ];
  for (const edit of edits) {
    const p = sourcePatch(); edit(p); let result;
    assert.doesNotThrow(() => { result = validatePatch(p); });
    assert.equal(result.ok, false);
    assert.ok(result.errors.length > 0);
  }
});

test('port and macro target identifiers must be strings, even when arrays coerce to valid keys', () => {
  const p = sourcePatch(); p.connections[0].from.port = ['out'];
  assert.equal(validatePatch(p).ok, false);
  p.connections[0].from.port = 'out';
  p.macros = [{ id: 'volume', name: 'Volume', value: 0.5, targets: [{ node: 'output', param: ['gain'], min: 0, max: 1 }] }];
  assert.equal(validatePatch(p).ok, false);
});

test('explicit feedback schedules causally and is independent of node array order', () => {
  const p = createEmptyPatch(), source = makeNode('macro', 'voltage'), memory = makeNode('controlDelay', 'memory'), transform = makeNode('math', 'transform');
  source.params.value = 1; memory.params.gain = 0.5; transform.params.scale = 0.5;
  p.nodes.push(source, memory, transform);
  p.connections = [wire('seed', 'voltage', 'out', 'transform', 'in'), wire('return', 'memory', 'out', 'transform', 'in'), wire('capture', 'transform', 'out', 'memory', 'in')];
  const shuffled = structuredClone(p); shuffled.nodes.reverse();
  const a = new GraphEngine(p), b = new GraphEngine(shuffled), l = new Float32Array(128), r = new Float32Array(128);
  let expected = 0;
  for (let block = 0; block < 12; block++) {
    expected = (1 + expected * 0.5) * 0.5; a.process(l, r); b.process(l, r);
    const actual = a.byId.get('transform').outputs.out;
    assert.ok(actual.every(v => Math.abs(v - expected) < 2e-7));
    assert.deepEqual(actual, b.byId.get('transform').outputs.out);
  }
});

test('signed modulation routes sum in destination units before clamping', () => {
  const p = sourcePatch(), filter = makeNode('filter', 'filter'), positive = makeNode('macro', 'positive'), negative = makeNode('macro', 'negative');
  filter.params.cutoff = 1000; positive.params.value = 0.5; negative.params.value = -0.5;
  p.nodes.push(filter, positive, negative);
  p.connections.push(wire('up', 'positive', 'out', 'filter', '$cutoff', 1000), wire('down', 'negative', 'out', 'filter', '$cutoff', 300));
  const e = new GraphEngine(p); e.process(new Float32Array(128), new Float32Array(128));
  assert.ok(e.byId.get('filter').parameters.cutoff.every(v => v === 1350));
});

test('a failed processor is silenced while independent audio keeps running', () => {
  const p = sourcePatch(); p.nodes.push(makeNode('noise', 'broken')); p.connections.push(wire('bad-audio', 'broken', 'out', 'output', 'in'));
  const e = new GraphEngine(p); e.byId.get('broken').processor = { process() { throw new Error('injected processor failure'); } };
  const l = new Float32Array(128), r = new Float32Array(128);
  for (let i = 0; i < 3; i++) {
    e.process(l, r); assert.ok(l.every(Number.isFinite)); assert.ok(l.some(v => Math.abs(v) > 0.01));
  }
  assert.equal(e.stats.nodeErrors, 1); assert.equal(e.frame, 384);
});

test('non-finite node output is contained before reaching downstream processors', () => {
  const p = sourcePatch(); p.nodes.push(makeNode('noise', 'broken')); p.connections.push(wire('bad-audio', 'broken', 'out', 'output', 'in'));
  const e = new GraphEngine(p); e.byId.get('broken').processor = { process(_inputs, outputs) { outputs.out.fill(Infinity); } };
  const l = new Float32Array(128), r = new Float32Array(128); e.process(l, r);
  assert.equal(e.stats.nonFinite, 128); assert.ok(l.every(Number.isFinite)); assert.ok(l.some(v => Math.abs(v) > 0.01));
});
