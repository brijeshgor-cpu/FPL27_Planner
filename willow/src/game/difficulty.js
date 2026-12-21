// How the bowling changes with the score. Only the bowling: bat, collisions and scoring never change.
// Values between rows are interpolated, so there is no sudden step at 25, 50 or 100.
export const TYPES = {
  // mph and length (metres from the stumps to the bounce) are ranges; the rest are physical release settings.
  // always: this ball threatens the stumps by its nature
  fast:     { name: 'Fast',        mph: [76, 90], length: [2.7, 4.3] },
  slower:   { name: 'Slower ball', mph: [46, 57], length: [2.0, 3.9], cutChance: 0.4 },
  yorker:   { name: 'Yorker',      mph: [64, 86], length: [1.05, 1.75], always: true },
  full:     { name: 'Full',        mph: [58, 80], length: [1.95, 2.8] },
  good:     { name: 'Good length', mph: [60, 80], length: [2.9, 4.1] },
  short:    { name: 'Short',       mph: [64, 86], length: [4.2, 5.1], e: [0.78, 0.87] },
  bouncer:  { name: 'Bouncer',     mph: [72, 92], length: [4.7, 5.9], e: [0.84, 0.93], crease: [1.1, 1.85] },
  fulltoss: { name: 'Full toss',   mph: [58, 78], full: [0.35, 1.25] },
  skid:     { name: 'Skidder',     mph: [66, 86], length: [2.8, 4.4], e: [0.52, 0.62], mu: 0.1, always: true },
  spin:     { name: 'Spin',        mph: [45, 58], length: [1.9, 3.6], spin: [45, 130] },
  cutter:   { name: 'Cutter',      mph: [60, 76], length: [2.6, 4.0], seam: [0.05, 0.12] },
  swing:    { name: 'Swing',       mph: [62, 82], length: [1.7, 3.4], lift: [0.12, 0.32] },
};

const LEVELS = [
  // from, pace added (mph), length spread, bounce variation, movement, share aimed at the stumps, type weights
  { from: 0,   pace: -7, spread: 0.85, bounce: 0.012, move: 0.5, threat: 0.46, w: { full: 26, good: 30, short: 12, fulltoss: 14, slower: 10, fast: 4, yorker: 3, bouncer: 2, skid: 0, spin: 4, cutter: 1, swing: 2 } },
  { from: 25,  pace: -3, spread: 0.95, bounce: 0.02,  move: 0.75, threat: 0.5, w: { full: 18, good: 24, short: 13, fulltoss: 9, slower: 11, fast: 9, yorker: 6, bouncer: 5, skid: 4, spin: 8, cutter: 5, swing: 6 } },
  { from: 50,  pace: 0,  spread: 1.0, bounce: 0.028, move: 1.0, threat: 0.54, w: { full: 13, good: 17, short: 13, fulltoss: 6, slower: 13, fast: 13, yorker: 12, bouncer: 10, skid: 7, spin: 9, cutter: 7, swing: 7 } },
  { from: 100, pace: 2,  spread: 1.0, bounce: 0.035, move: 1.3, threat: 0.57, w: { full: 10, good: 14, short: 11, fulltoss: 4, slower: 12, fast: 14, yorker: 13, bouncer: 11, skid: 9, spin: 13, cutter: 11, swing: 11 } },
  { from: 150, pace: 4,  spread: 1.1, bounce: 0.04,  move: 1.45, threat: 0.6, w: { full: 8, good: 12, short: 9, fulltoss: 3, slower: 14, fast: 16, yorker: 16, bouncer: 12, skid: 11, spin: 13, cutter: 12, swing: 12 } },
  { from: 200, pace: 6,  spread: 1.2, bounce: 0.045, move: 1.6, threat: 0.62, w: { full: 7, good: 11, short: 8, fulltoss: 2, slower: 15, fast: 18, yorker: 17, bouncer: 13, skid: 12, spin: 14, cutter: 13, swing: 13 } },
];

export function levelFor(score) {
  let i = 0; while (i < LEVELS.length - 1 && score >= LEVELS[i + 1].from) i++;
  const a = LEVELS[i], b = LEVELS[i + 1];
  if (!b) return a;
  const k = (score - a.from) / (b.from - a.from), mix = (x, y) => x + (y - x) * k, w = {};
  for (const t in a.w) w[t] = mix(a.w[t], b.w[t]);
  const o = { from: a.from, w }; for (const f of ['pace', 'spread', 'bounce', 'move', 'threat']) o[f] = mix(a[f], b[f]);
  return o;
}
