import { DSP_DEFINITIONS } from '../audio/dsp.js';
import { COMPOSITION_DEFINITIONS } from '../composition/nodes.js';

export const ENGINE_VERSION = '0.1.0';
const historyDefinition = (type, domain, name) => ({
  type, name, category: 'Utilities', description: `Explicit one-block ${domain} memory. The only legal graph feedback boundary.`,
  inputs: { in: domain }, outputs: { out: domain },
  params: { gain: { default: 0.5, min: -0.98, max: 0.98, step: 0.01, modulatable: false } },
});
export const NODE_DEFINITIONS = Object.freeze([
  ...DSP_DEFINITIONS, ...COMPOSITION_DEFINITIONS,
  historyDefinition('feedback', 'audio', 'Feedback memory'),
  historyDefinition('controlDelay', 'control', 'Control memory'),
]);
const definitions = new Map(NODE_DEFINITIONS.map(d => [d.type, d]));
if (definitions.size !== NODE_DEFINITIONS.length) throw new Error('Duplicate node type in registry');
export const getDefinition = type => definitions.get(type);
export const isHistoryNode = type => type === 'feedback' || type === 'controlDelay';
