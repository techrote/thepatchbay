export const TAU = Math.PI * 2;
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
export function param(params, key, i = 0) {
  const value = params[key];
  return ArrayBuffer.isView(value) ? value[i] : value;
}
export const midiToHz = (note, a4 = 440) => a4 * 2 ** ((note - 69) / 12);
export const hzToMidi = (hz, a4 = 440) => 69 + 12 * Math.log2(Math.max(1e-12, hz) / a4);
export function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const seedForNode = (seed, id) => (hashString(String(id)) ^ (Number(seed) >>> 0)) >>> 0;
/** Mulberry32, explicit 32-bit state. Random streams are isolated by stable node ID. */
export function createRandom(seed = 1) {
  let state = Number(seed) >>> 0;
  return function random() {
    let t = state += 0x6d2b79f5;
    state >>>= 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
