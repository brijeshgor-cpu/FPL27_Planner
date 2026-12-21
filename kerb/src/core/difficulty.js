// Difficulty engine. Progress is measured in "effective rows" (row × mode rate + mode offset), and
// many dials move together, not just speed. Every ~97 rows a short breather eases things off.
export const ZEN_LEVELS = { easy: 40, normal: 170, hard: 330 };

const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function effRow(row, mode) {
  if (mode.zen) return ZEN_LEVELS[mode.zenLevel || 'normal'];
  return row * (mode.rate || 1) + (mode.offset || 0);
}

export function params(row, mode) {
  const e = effRow(row, mode);
  let d = clamp(e / 420, 0, 1.25);
  const breather = !mode.zen && row > 60 && row % 97 > 84;
  if (breather) d *= 0.6;
  const k = Math.min(d, 1);
  const dens = mode.density || 1;
  return {
    e, d, breather,
    allowRail: e >= 26,
    allowRiver: e >= 76,
    allowMulti: e >= 76,
    allowMixed: e >= 251 && !breather,
    advanced: e >= 400,
    maxLanes: e < 12 ? 1 : e < 26 ? 2 : e < 76 ? 3 : e < 151 ? 4 : e < 251 ? 5 : 6,
    speedLo: lerp(1.3, 2.9, k), speedHi: lerp(2.1, 5.6, k) + (d > 1 ? (d - 1) * 2 : 0),
    gapMin: Math.max(1.9, lerp(4.4, 2.4, k) / dens), gapMax: Math.max(3.0, lerp(7.8, 4.4, k) / dens),
    safeMin: e < 151 ? 1 : 1, safeMax: Math.max(1, Math.round(lerp(3, 1.4, k) - (mode.safeCut || 0))),
    obstMax: Math.round(lerp(1, 3, k)),
    lightChance: lerp(0.08, 0.3, k),
    trainPeriod: [lerp(10, 6.5, k), lerp(14, 9, k)],
    trainWarn: lerp(2.1, 1.5, k),
    riverRows: e < 151 ? 2 : e < 251 ? 3 : 4,
    logLen: e < 151 ? [3, 4] : e < 251 ? [2, 4] : [2, 3],
    roadBias: mode.roadBias || 0,
    pressure: (0.1 + 0.3 * k) * (mode.pressure ?? 1),
  };
}
