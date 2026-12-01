import { makeNode, applyMacro } from '../engine/patch.js';
export const node = (type, id, column, row, params = {}) => {
  const created = makeNode(type, id, 30 + column * 245, 35 + row * 225);
  return { ...created, params: { ...created.params, ...params } };
};
export const cable = (from, fromPort, to, toPort, gain = 1) => ({ from: { node: from, port: fromPort }, to: { node: to, port: toPort }, gain });
export const link = (from, to, toPort = 'in', fromPort = 'out', gain = 1) => cable(from, fromPort, to, toPort, gain);
export const target = (node, param, min, max, curve = 'linear') => ({ node, param, min, max, curve });
export const macro = (id, name, value, ...targets) => ({ id, name, value, targets });
export function patch(id, name, category, description, bpm, seed, nodes, connections, macros, tags = []) {
  let result = { format: 'patchbay', version: 1, metadata: { id, name, category, description, tags }, seed,
    transport: { bpm, beatsPerBar: 4 }, nodes, connections: connections.map((c, i) => ({ id: `c${i + 1}`, ...c })), macros, view: { x: 35, y: 60, zoom: 0.7 } };
  for (const m of macros) result = applyMacro(result, m.id, m.value);
  return result;
}
