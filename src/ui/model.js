/** Pure editor helpers. No browser globals: qualified with the Node test runner. */
export const MIN_ZOOM = 0.18;
export const MAX_ZOOM = 2.5;
export const clone = value => structuredClone(value);
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export class History {
  constructor(limit = 80) { this.limit = limit; this.past = []; this.future = []; }
  record(patch, label = 'Edit patch') {
    this.past.push({patch: clone(patch), label});
    if (this.past.length > this.limit) this.past.shift();
    this.future.length = 0;
  }
  undo(current) {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({patch: clone(current), label: entry.label});
    return clone(entry.patch);
  }
  redo(current) {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({patch: clone(current), label: entry.label});
    return clone(entry.patch);
  }
  clear() { this.past.length = 0; this.future.length = 0; }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}

export function compatible(sourceDomain, targetDomain, parameter = false) {
  if (!sourceDomain || !targetDomain) return false;
  if (parameter) return sourceDomain === 'control' || sourceDomain === 'audio';
  return sourceDomain === targetDomain || (sourceDomain === 'control' && targetDomain === 'audio');
}

export function portDomain(definition, port, direction) {
  if (!definition) return null;
  if (direction === 'out') return definition.outputs?.[port] || null;
  if (port.startsWith('$')) {
    const descriptor = definition.params?.[port.slice(1)];
    return descriptor && typeof descriptor.default === 'number' && descriptor.modulatable !== false ? 'control' : null;
  }
  return definition.inputs?.[port] || null;
}

export function connectionCompatibility(patch, from, to, getDefinition) {
  const source = patch.nodes.find(node => node.id === from.node);
  const target = patch.nodes.find(node => node.id === to.node);
  if (!source || !target) return {ok: false, reason: 'A module no longer exists.'};
  const sourceDomain = portDomain(getDefinition(source.type), from.port, 'out');
  const targetDomain = portDomain(getDefinition(target.type), to.port, 'in');
  if (!compatible(sourceDomain, targetDomain, to.port.startsWith('$'))) return {ok: false, reason: `${sourceDomain || 'Unknown'} cannot connect to ${targetDomain || 'unknown'} here.`};
  if (patch.connections.some(c => c.from.node === from.node && c.from.port === from.port && c.to.node === to.node && c.to.port === to.port)) return {ok: false, reason: 'Those ports are already connected.'};
  return {ok: true, domain: sourceDomain};
}

export function removeNodes(patch, ids) {
  const removed = new Set(ids);
  const result = clone(patch);
  result.nodes = result.nodes.filter(node => !removed.has(node.id));
  result.connections = result.connections.filter(c => !removed.has(c.from.node) && !removed.has(c.to.node));
  result.macros = (result.macros || []).map(macro => ({...macro, targets: macro.targets.filter(target => !removed.has(target.node))})).filter(macro => macro.targets.length);
  return result;
}

export function duplicateNodes(patch, ids, nextId, offset = {x: 40, y: 40}) {
  const selected = new Set(ids);
  const result = clone(patch);
  const idMap = new Map();
  for (const node of patch.nodes) {
    if (!selected.has(node.id)) continue;
    const id = nextId(node.type);
    idMap.set(node.id, id);
    result.nodes.push({...clone(node), id, x: node.x + offset.x, y: node.y + offset.y});
  }
  for (const connection of patch.connections) {
    if (idMap.has(connection.from.node) && idMap.has(connection.to.node)) result.connections.push({...clone(connection), id: nextId('cable'), from: {...connection.from, node: idMap.get(connection.from.node)}, to: {...connection.to, node: idMap.get(connection.to.node)}});
  }
  return {patch: result, ids: [...idMap.values()]};
}

export function paramToUnit(value, descriptor) {
  const min = descriptor.min ?? 0, max = descriptor.max ?? 1;
  if (max <= min) return 0;
  if (descriptor.scale === 'log' && min > 0 && max > 0) return clamp(Math.log(Math.max(min, value) / min) / Math.log(max / min), 0, 1);
  return clamp((value - min) / (max - min), 0, 1);
}

export function unitToParam(unit, descriptor) {
  const min = descriptor.min ?? 0, max = descriptor.max ?? 1;
  let value = descriptor.scale === 'log' && min > 0 && max > 0 ? min * Math.pow(max / min, clamp(unit, 0, 1)) : min + clamp(unit, 0, 1) * (max - min);
  if (descriptor.integer) value = Math.round(value);
  else if (descriptor.step && descriptor.step > 0) value = min + Math.round((value - min) / descriptor.step) * descriptor.step;
  return clamp(Number(value.toPrecision(10)), min, max);
}

export function formatValue(value, descriptor = {}) {
  if (typeof value !== 'number') return String(value ?? '');
  if (!Number.isFinite(value)) return '—';
  const unit = descriptor.unit || '';
  if (unit === 'Hz' && Math.abs(value) >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 1 : 2)}k Hz`;
  if ((unit === 's' || unit === 'seconds') && value > 0 && value < 1) return `${Math.round(value * 1000)} ms`;
  let text = descriptor.integer ? String(Math.round(value)) : Math.abs(value) >= 100 ? value.toFixed(0) : Math.abs(value) >= 10 ? value.toFixed(1) : value.toFixed(3).replace(/\.?0+$/, '');
  if (text === '-0') text = '0';
  return `${text}${unit ? ` ${unit}` : ''}`;
}

export const humanize = value => value.replace(/^\$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^./, char => char.toUpperCase());
export function safeFilename(name, extension) { return `${String(name || 'untitled').normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'untitled'}.${extension}`; }
export function zoomAround(view, nextZoom, point) {
  const zoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
  return {x: point.x - (point.x - view.x) / view.zoom * zoom, y: point.y - (point.y - view.y) / view.zoom * zoom, zoom};
}
export function fitView(bounds, width, height, padding = 64) {
  if (!bounds || width <= 0 || height <= 0) return {x: 48, y: 48, zoom: 1};
  const zoom = clamp(Math.min((width - padding * 2) / Math.max(1, bounds.width), (height - padding * 2) / Math.max(1, bounds.height), 1.05), MIN_ZOOM, MAX_ZOOM);
  return {x: (width - bounds.width * zoom) / 2 - bounds.x * zoom, y: (height - bounds.height * zoom) / 2 - bounds.y * zoom, zoom};
}
