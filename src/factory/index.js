import { node, cable, link, target, macro, patch } from './builders.js';
import { POPULATION } from './population.js';

// Compositions are original PATCHBAY works. Coordinates remain inspectable in saved JSON.

const glasshouse = patch('glasshouse', 'Glasshouse', 'Ambient',
  'A remembered pentatonic walk excites plucked strings. Slow light moves through the filter; echoes collect in a stereo room. Start here, then open Bloom and Space.',
  92, 2049,
  [node('clock', 'clock', 0, 0, { division: 2, swing: 0.08 }),
   node('randomWalk', 'walk', 1, 0, { root: 60, scale: 'pentatonic', low: -3, high: 9, step: 2, memory: 0.6, gate: 0.9, probability: 0.82 }),
   node('pluck', 'strings', 2, 0, { brightness: 0.7, decay: 2.8, level: 0.9 }),
   node('filter', 'light', 3, 0, { cutoff: 3800, resonance: 0.12 }),
   node('delay', 'echo', 3, 1.25, { time: 0.48913, feedback: 0.35, mix: 0.24, tone: 4300 }),
   node('reverb', 'room', 2, 1.25, { size: 0.82, decay: 0.76, damping: 0.42, mix: 0.4 }),
   node('output', 'output', 1, 1.25, { gain: 1.3 }),
   node('lfo', 'breath', 0, 1.25, { rate: 0.07, depth: 1, wave: 'sine' })],
  [link('clock', 'walk', 'clock'), link('walk', 'strings', 'notes'), link('strings', 'light', 'in', 'out', 2), link('light', 'echo'), link('echo', 'room'),
   cable('room', 'left', 'output', 'left'), cable('room', 'right', 'output', 'right'), link('breath', 'light', '$cutoff', 'out', 1300)],
  [macro('bloom', 'Bloom', 0.58, target('strings', 'brightness', 0.2, 0.95), target('light', 'cutoff', 900, 9000, 'log')),
   macro('space', 'Space', 0.45, target('room', 'mix', 0.1, 0.68), target('echo', 'feedback', 0.12, 0.65)),
   macro('motion', 'Motion', 0.42, target('walk', 'probability', 0.35, 1), target('breath', 'rate', 0.025, 0.4, 'log')),
   macro('sustain', 'Sustain', 0.55, target('strings', 'decay', 0.5, 5, 'log'), target('room', 'decay', 0.45, 0.88))], ['welcome', 'plucked', 'seeded', 'pentatonic']);

const rustCircuit = patch('rust-circuit', 'Rust Circuit', 'Bass',
  'A syncopated minor-scale bass line with triggered filter movement, resonant drive and short magnetic echoes. Shape the rhythm directly in the sequencer.',
  124, 303,
  [node('clock', 'clock', 0, 0, { division: 4, swing: 0.12 }), node('sequencer', 'sequence', 1, 0, { root: 36, pattern: [0, 0, 7, null, 0, 3, 0, 5, 0, null, 7, 4, 0, 2, 1, null], gate: 0.55, velocity: 0.82 }),
   node('voice', 'bass', 2, 0, { wave: 'saw', voices: 2, attack: 0.002, decay: 0.12, sustain: 0.2, release: 0.08, level: 0.38 }),
   node('filter', 'filter', 3, 0, { cutoff: 500, resonance: 0.67, drive: 1.4 }), node('saturator', 'drive', 3, 1.25, { drive: 2.8, mix: 0.7 }),
   node('delay', 'echo', 2, 1.25, { time: 0.18145, feedback: 0.24, mix: 0.17 }), node('output', 'output', 1, 1.25, { gain: 0.65 }),
   node('envelope', 'accent', 0, 1.25, { attack: 0.002, decay: 0.16, depth: 1 })],
  [link('clock', 'sequence', 'clock'), link('sequence', 'bass', 'notes'), link('sequence', 'accent', 'notes'), link('bass', 'filter'), link('accent', 'filter', '$cutoff', 'out', 3200), link('filter', 'drive'), link('drive', 'echo'), link('echo', 'output')],
  [macro('cutoff', 'Cutoff', 0.33, target('filter', 'cutoff', 120, 4500, 'log')), macro('bite', 'Bite', 0.5, target('filter', 'resonance', 0.1, 0.88), target('drive', 'drive', 1, 5)),
   macro('snap', 'Snap', 0.32, target('accent', 'decay', 0.05, 0.7, 'log'), target('sequence', 'gate', 0.15, 1.2)),
   macro('echo', 'Echo', 0.25, target('echo', 'mix', 0, 0.5), target('echo', 'feedback', 0.1, 0.6))], ['acid', 'bass', 'sequencer']);
const clockworkOrchard = patch('clockwork-orchard', 'Clockwork Orchard', 'Generative',
  'A slow harmonic orchard feeds an independent, swinging arpeggiator. Chord inversions seek small movements while the upper register circles through two octaves.',
  108, 1776,
  [node('clock', 'slow', 0, 0, { division: 0.25 }), node('sequencer', 'roots', 1, 0, { root: 48, scale: 'major', pattern: [0, 5, 3, 4], gate: 0.95 }),
   node('chord', 'garden', 2, 0, { quality: 'major7', voiceLeading: 'on' }), node('clock', 'fast', 0, 1.25, { division: 4, swing: 0.18 }),
   node('arpeggiator', 'arp', 1, 1.25, { direction: 'pendulum', octaves: 2, gate: 0.65, velocity: 0.75 }),
   node('fmVoice', 'voice', 2, 1.25, { ratio: 2, index: 0.6, brightness: 1.2, decay: 0.16, sustain: 0.12, release: 0.24, level: 0.4 }),
   node('delay', 'echo', 2, 2.5, { time: 0.416667, feedback: 0.33, mix: 0.23 }), node('reverb', 'room', 1, 2.5, { mix: 0.26 }), node('output', 'output', 0, 2.5, { gain: 1.05 })],
  [link('slow', 'roots', 'clock'), link('roots', 'garden'), link('garden', 'arp', 'notes'), link('fast', 'arp', 'clock'), link('arp', 'voice', 'notes'), link('voice', 'echo'), link('echo', 'room'), cable('room', 'left', 'output', 'left'), cable('room', 'right', 'output', 'right')],
  [macro('glass', 'Glass', 0.35, target('voice', 'index', 0.1, 3), target('voice', 'brightness', 0.5, 5)), macro('swing', 'Swing', 0.4, target('fast', 'swing', 0, 0.42)),
   macro('reach', 'Reach', 0.3, target('arp', 'octaves', 1, 4)), macro('air', 'Air', 0.4, target('room', 'mix', 0.08, 0.6), target('echo', 'mix', 0.1, 0.4))], ['arpeggio', 'harmony', 'voice-leading']);

export const FACTORY_PATCHES = [glasshouse, rustCircuit, clockworkOrchard, ...POPULATION];
export const FACTORY_CATEGORIES = [...new Set(FACTORY_PATCHES.map(p => p.metadata.category))];
export function getFactoryPatch(id) { const found = FACTORY_PATCHES.find(p => p.metadata.id === id); return found ? JSON.parse(JSON.stringify(found)) : null; }
