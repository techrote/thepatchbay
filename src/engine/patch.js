import { getDefinition, isHistoryNode } from './registry.js';
import { clamp } from './math.js';

export const LIMITS = Object.freeze({ nodes: 256, connections: 1024, events: 256, fileBytes: 2_000_000 });
const idPattern = /^[A-Za-z0-9_-]{1,64}$/;
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const copy = x => JSON.parse(JSON.stringify(x));
export function getInputDomain(definition, port) {
  if (!definition || typeof port !== 'string') return undefined;
  if (port.startsWith('$')) {
    const name=port.slice(1),p = Object.hasOwn(definition.params,name)?definition.params[name]:null;
    return p && typeof p.default === 'number' && p.modulatable !== false ? 'parameter' : undefined;
  }
  return Object.hasOwn(definition.inputs,port)?definition.inputs[port]:undefined;
}
export const canConnect = (source, target) => Boolean(source && target &&
  (source === target || (source === 'control' && target === 'audio') ||
   (target === 'parameter' && (source === 'control' || source === 'audio'))));

export function makeNode(type, id, x = 0, y = 0) {
  const def = getDefinition(type);
  if (!def) throw new Error(`Unknown module type: ${type}`);
  return { id, type, x, y, params: Object.fromEntries(Object.entries(def.params).map(([key, p]) => [key, copy(p.default)])) };
}
export function createEmptyPatch() {
  return { format: 'patchbay', version: 1,
    metadata: { id: 'untitled', name: 'Untitled patch', description: 'A new instrument.', category: 'User', tags: [] },
    seed: 2026, transport: { bpm: 110, beatsPerBar: 4 },
    nodes: [makeNode('output', 'output', 720, 180)], connections: [], macros: [], view: { x: 40, y: 80, zoom: 0.85 } };
}

/** Validate without mutating the input. Fail with explanations before allocating DSP state. */
export function validatePatch(patch) {
  const errors = [], warnings = [];
  const fail = message => { if (errors.length < 64) errors.push(message); };
  if (!object(patch)) return { ok: false, errors: ['Patch must be a JSON object.'], warnings };
  if (patch.format !== 'patchbay') fail('Expected format "patchbay".');
  if (patch.version !== 1) fail(`Unsupported patch version (${typeof patch.version === 'number' ? patch.version : typeof patch.version}). This engine reads version 1.`);
  if (!Number.isInteger(patch.seed) || patch.seed < 0 || patch.seed > 0xffffffff) fail('Seed must be an unsigned 32-bit integer.');
  if (!object(patch.metadata) || typeof patch.metadata.name !== 'string' || patch.metadata.name.length > 160) fail('Patch needs a name of at most 160 characters.');
  if (patch.metadata?.id !== undefined && (typeof patch.metadata.id !== 'string' || !idPattern.test(patch.metadata.id))) fail('Patch metadata ID must use 1–64 letters, digits, underscores or hyphens.');
  if (patch.metadata?.category !== undefined && (typeof patch.metadata.category !== 'string' || patch.metadata.category.length > 80)) fail('Patch category must be text of at most 80 characters.');
  if (patch.metadata?.tags !== undefined && (!Array.isArray(patch.metadata.tags) || patch.metadata.tags.length > 32 || patch.metadata.tags.some(tag=>typeof tag!=='string'||tag.length>64))) fail('Patch tags must be an array of at most 32 text tags, each at most 64 characters.');
  if (patch.metadata?.description !== undefined && (typeof patch.metadata.description !== 'string' || patch.metadata.description.length > 8000)) fail('Patch description must be text of at most 8000 characters.');
  if (!object(patch.transport) || !Number.isFinite(patch.transport.bpm) || patch.transport.bpm < 20 || patch.transport.bpm > 300) fail('Tempo must be between 20 and 300 BPM.');
  if (patch.transport?.beatsPerBar !== undefined && (!Number.isInteger(patch.transport.beatsPerBar) || patch.transport.beatsPerBar < 1 || patch.transport.beatsPerBar > 16)) fail('Beats per bar must be an integer from 1 to 16.');
  if (!Array.isArray(patch.nodes) || patch.nodes.length > LIMITS.nodes) fail(`Patch needs a nodes array of at most ${LIMITS.nodes} modules.`);
  if (!Array.isArray(patch.connections) || patch.connections.length > LIMITS.connections) fail(`Patch needs a connections array of at most ${LIMITS.connections} cables.`);
  if (errors.length) return { ok: false, errors, warnings };
  const nodes = new Map();
  for (const node of patch.nodes) {
    if (!object(node)) { fail('Each module must be an object.'); continue; }
    if (typeof node.id !== 'string' || !idPattern.test(node.id)) {fail('Module IDs must use 1–64 letters, digits, underscores or hyphens.');continue;}
    if (nodes.has(node.id)) fail(`Duplicate module ID: ${node.id}.`);
    nodes.set(node.id, node);
    if (typeof node.type!=='string') {fail(`Module ${node.id} type must be a registered type name.`);continue;}
    const def = getDefinition(node.type);
    if (!def) { fail(`Unknown module type "${node.type}" (${node.id}).`); continue; }
    if (!Number.isFinite(node.x) || !Number.isFinite(node.y) || Math.abs(node.x) > 100000 || Math.abs(node.y) > 100000) fail(`Invalid workspace position for ${node.id}.`);
    if (!object(node.params)) { fail(`Parameters for ${node.id} must be an object.`); continue; }
    for (const [key, value] of Object.entries(node.params)) {
      const p = Object.hasOwn(def.params,key)?def.params[key]:null;
      if (!p) { fail(`Unknown parameter ${node.id}.${key}.`); continue; }
      if (typeof p.default === 'number') {
        if (!Number.isFinite(value) || value < (p.min ?? -Infinity) || value > (p.max ?? Infinity)) fail(`${node.id}.${key} must be a finite number in ${p.min ?? '-∞'}…${p.max ?? '∞'}.`);
        if (p.integer && !Number.isInteger(value)) fail(`${node.id}.${key} must be an integer.`);
      } else if (p.type === 'enum') {
        if (!p.values.includes(value)) fail(`${node.id}.${key} must be one of: ${p.values.join(', ')}.`);
      } else if (Array.isArray(p.default)) {
        if (!Array.isArray(value) || value.length > 256 || value.some(v => !(v === null && p.allowNull) && (typeof v !== 'number' || !Number.isFinite(v)))) fail(`${node.id}.${key} must be a numeric array with at most 256 entries${p.allowNull ? ' (null rests allowed)' : ''}.`);
      } else if (typeof value !== typeof p.default || (typeof value === 'string' && value.length > 4096)) fail(`Invalid value for ${node.id}.${key}.`);
    }
  }
  const connectionIds = new Set(), endpoints = new Set();
  const adjacency = new Map(patch.nodes.map(n => [n?.id, []]));
  const indegree = new Map(patch.nodes.map(n => [n?.id, 0]));
  for (const c of patch.connections) {
    if (!object(c) || !object(c.from) || !object(c.to)) { fail('Each cable needs from and to endpoints.'); continue; }
    if (typeof c.id !== 'string' || !idPattern.test(c.id)) {fail('Cable IDs must use 1–64 letters, digits, underscores or hyphens.');continue;}
    if (connectionIds.has(c.id)) fail(`Duplicate cable ID: ${c.id}.`);
    connectionIds.add(c.id);
    if ([c.from.node,c.from.port,c.to.node,c.to.port].some(value=>typeof value!=='string'||value.length>128)) {fail(`Cable ${c.id} endpoint node and port names must be strings of at most 128 characters.`);continue;}
    const from = nodes.get(c.from.node), to = nodes.get(c.to.node);
    if (!from || !to) { fail(`Cable ${c.id} references a missing module.`); continue; }
    const sourceDef=getDefinition(from.type),source = sourceDef&&Object.hasOwn(sourceDef.outputs,c.from.port)?sourceDef.outputs[c.from.port]:undefined;
    const target = getInputDomain(getDefinition(to.type), c.to.port);
    if (!canConnect(source, target)) fail(`Cable ${c.id}: ${from.id}.${c.from.port} (${source ?? 'missing'}) cannot connect to ${to.id}.${c.to.port} (${target ?? 'missing'}).`);
    const gain = c.gain ?? 1;
    if (!Number.isFinite(gain) || Math.abs(gain) > 20000) fail(`Cable ${c.id} gain must be finite and within ±20000.`);
    if ((source === 'event' || source === 'trigger') && gain !== 1) fail(`Event cable ${c.id} cannot have a gain.`);
    const key = `${c.from.node}:${c.from.port}>${c.to.node}:${c.to.port}`;
    if (endpoints.has(key)) fail(`Duplicate cable between ${key}.`);
    endpoints.add(key);
    if (!isHistoryNode(to.type)) {
      adjacency.get(from.id)?.push(to.id);
      indegree.set(to.id, (indegree.get(to.id) ?? 0) + 1);
    }
  }
  const ready = [...indegree].filter(([, n]) => !n).map(([id]) => id);
  let visited = 0;
  for (let i = 0; i < ready.length; i++) {
    visited++;
    for (const to of adjacency.get(ready[i]) ?? []) {
      indegree.set(to, indegree.get(to) - 1);
      if (indegree.get(to) === 0) ready.push(to);
    }
  }
  if (visited < nodes.size) fail('Zero-delay cycle detected. Route deliberate feedback through Feedback memory or Control memory.');
  if (!patch.nodes.some(n => n?.type === 'output')) warnings.push('There is no Output module; this patch will be silent.');
  if (patch.nodes.some(n => isHistoryNode(n?.type))) warnings.push('Memory feedback introduces one engine block of latency; its sound depends on block size.');
  if (patch.macros !== undefined && (!Array.isArray(patch.macros) || patch.macros.length > 32)) fail('Macros must be an array of at most 32 controls.');
  const macroIds = new Set();
  for (const m of Array.isArray(patch.macros) ? patch.macros : []) {
    if (!object(m) || typeof m.id!=='string' || !idPattern.test(m.id) || macroIds.has(m.id)) { fail('Every macro needs a unique valid ID.'); continue; }
    macroIds.add(m.id);
    if (typeof m.name !== 'string' || m.name.length > 80 || !Number.isFinite(m.value) || m.value < 0 || m.value > 1) fail(`Invalid macro ${m.id}.`);
    if (!Array.isArray(m.targets) || m.targets.length > 64) { fail(`Macro ${m.id} needs at most 64 targets.`); continue; }
    for (const t of m.targets) {
      if (!object(t) || typeof t.node!=='string' || typeof t.param!=='string') {fail(`Macro ${m.id} target node and parameter must be strings.`);continue;}
      const def = getDefinition(nodes.get(t?.node)?.type)?.params[t?.param];
      if (!def || typeof def.default !== 'number' || !Number.isFinite(t.min) || !Number.isFinite(t.max) ||
        Math.min(t.min,t.max) < (def.min ?? -Infinity) || Math.max(t.min,t.max) > (def.max ?? Infinity) ||
        (t.curve === 'log' && (t.min <= 0 || t.max <= 0)) || (t.curve && !['log','linear'].includes(t.curve))) fail(`Invalid target in macro ${m.id}.`);
    }
  }
  if (patch.view !== undefined && (!object(patch.view) || !Number.isFinite(patch.view.x) || !Number.isFinite(patch.view.y) || !Number.isFinite(patch.view.zoom) || patch.view.zoom < 0.1 || patch.view.zoom > 4)) fail('Invalid workspace view.');
  return { ok: errors.length === 0, errors, warnings };
}

export function normalizePatch(document) {
  if (typeof document === 'string') {
    if (document.length > LIMITS.fileBytes) throw new Error('Patch file exceeds 2 MB.');
    try { document = JSON.parse(document); } catch { throw new Error('Patch file is not valid JSON.'); }
  }
  if (!object(document)) throw new Error('Patch must be a JSON object.');
  const patch = copy(document);
  patch.metadata = { id: 'user-patch', name: 'Untitled patch', description: '', category: 'User', tags: [], ...patch.metadata };
  patch.transport = { bpm: 110, beatsPerBar: 4, ...patch.transport };
  patch.macros ??= [];
  patch.view ??= { x: 40, y: 80, zoom: 0.85 };
  for (const node of Array.isArray(patch.nodes) ? patch.nodes : []) {
    if (!object(node)) continue;
    const def = getDefinition(node.type);
    if (def) node.params = { ...Object.fromEntries(Object.entries(def.params).map(([k,p]) => [k, copy(p.default)])), ...node.params };
    node.x ??= 0; node.y ??= 0;
  }
  for (const cable of Array.isArray(patch.connections) ? patch.connections : []) if (object(cable)) cable.gain ??= 1;
  const result = validatePatch(patch);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return patch;
}
export function serializePatch(patch) { return JSON.stringify(normalizePatch(patch), null, 2) + '\n'; }
export function applyMacro(patch, id, value) {
  const result = copy(patch), macro = result.macros?.find(m => m.id === id);
  if (!macro) throw new Error(`Unknown macro ${id}`);
  macro.value = clamp(Number(value), 0, 1);
  if (!Number.isFinite(macro.value)) throw new Error('Macro value must be finite.');
  for (const t of macro.targets) {
    const node = result.nodes.find(n => n.id === t.node);
    const def = getDefinition(node?.type)?.params[t.param];
    if (!node || !def) continue;
    const v = t.curve === 'log' ? t.min * (t.max / t.min) ** macro.value : t.min + (t.max - t.min) * macro.value;
    node.params[t.param] = def.integer ? Math.round(v) : v;
  }
  return result;
}
