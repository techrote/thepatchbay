/** Pitch uses fractional MIDI notes: cents/100 preserves alternate tunings. */
export const SCALES = Object.freeze({
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonic: [0, 2, 4, 7, 9], minorPentatonic: [0, 3, 5, 7, 10],
  wholeTone: [0, 2, 4, 6, 8, 10], harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  justMajor: [0, 2.039100017, 3.863137139, 4.980449991, 7.019550009, 8.843587129, 10.88268715],
});
export const SCALE_NAMES = Object.freeze([...Object.keys(SCALES), 'custom']);
export function positiveMod(n, m) { return ((n % m) + m) % m; }
export function getScale(name = 'minor', custom = '0,200,300,500,700,800,1000', period = 1200) {
  const extent = Number.isFinite(period) && period > 0 ? period : 1200;
  if (name !== 'custom') {
    const source = SCALES[name] || SCALES.minor;
    return extent === 1200 ? source : source.map(note => note * extent / 1200);
  }
  const values = (Array.isArray(custom) ? custom : String(custom).split(/[\s,]+/))
    .map(Number).filter(v => Number.isFinite(v) && v >= 0 && v < extent).map(v => v / 100);
  return values.length ? [...new Set(values)].sort((a, b) => a - b).slice(0, 64) : [0];
}
export function degreeToMidi(degree, root = 48, scale = SCALES.minor, period = 12) {
  const whole = Math.floor(degree), oct = Math.floor(whole / scale.length);
  const index = positiveMod(whole, scale.length);
  const next = index + 1 < scale.length ? scale[index + 1] : scale[0] + period;
  return root + oct * period + scale[index] + (degree - whole) * (next - scale[index]);
}
export function quantizeMidi(note, root = 48, scale = SCALES.minor, period = 12) {
  if (!Number.isFinite(note)) return root;
  const oct = Math.floor((note - root) / period);
  let best = root, error = Infinity;
  for (let octave = oct - 1; octave <= oct + 1; octave++) for (const degree of scale) {
    const candidate = root + octave * period + degree, distance = Math.abs(note - candidate);
    if (distance < error) { error = distance; best = candidate; }
  }
  return best;
}
export const CHORDS = Object.freeze({
  major: [0, 4, 7], minor: [0, 3, 7], sus2: [0, 2, 7], sus4: [0, 5, 7],
  diminished: [0, 3, 6], fifth: [0, 7, 12], sixth: [0, 4, 7, 9],
  major7: [0, 4, 7, 11], minor7: [0, 3, 7, 10], dominant7: [0, 4, 7, 10], quartal: [0, 5, 10, 15],
});
export function voiceLead(notes, previous) {
  if (!previous?.length) return notes.slice().sort((a, b) => a - b);
  let best = notes.slice().sort((a, b) => a - b), cost = Infinity;
  for (let inversion = 0; inversion < notes.length; inversion++) {
    const rotated = notes.map((n, i) => n + (i < inversion ? 12 : 0)).sort((a, b) => a - b);
    for (let octave = -2; octave <= 2; octave++) {
      const candidate = rotated.map(n => n + octave * 12);
      let distance = 0;
      for (let i = 0; i < candidate.length; i++) distance += Math.abs(candidate[i] - previous[Math.min(i, previous.length - 1)]);
      if (distance < cost) { cost = distance; best = candidate; }
    }
  }
  return best;
}
/** Maximally even pulse distribution; rotation is a musical choice. */
export function euclideanPattern(steps, pulses, rotation = 0) {
  steps = Math.max(1, Math.min(64, Math.round(steps))); pulses = Math.max(0, Math.min(steps, Math.round(pulses)));
  return Array.from({ length: steps }, (_, index) => positiveMod((index - rotation) * pulses, steps) < pulses);
}
