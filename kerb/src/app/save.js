// Save management: one versioned JSON document in localStorage. Corrupt or missing data falls back
// to defaults; unknown fields are kept so older and newer versions don't lose each other's data.
export const SAVE_KEY = 'kerb.save.v1';

export function defaults() {
  return {
    v: 1,
    settings: { sfx: 0.8, music: true, musicVol: 0.5, ambience: true, haptics: true, motion: true, contrast: false, effects: 'full', dpad: false, zenLevel: 'normal' },
    char: 'fox',
    unlocked: ['fox', 'pedestrian'],
    ach: {},
    modes: {},
    totals: { runs: 0, rows: 0, near: 0, time: 0, biomes: [] },
    daily: { results: {}, streak: 0, longest: 0, last: null, completed: 0 },
    recent: [],
  };
}
const merge = (d, s) => {
  if (!s || typeof s !== 'object' || Array.isArray(d)) return s === undefined ? d : s;
  const o = { ...s };
  for (const k in d) o[k] = k in s ? merge(d[k], s[k]) : d[k];
  return o;
};
export function load(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(SAVE_KEY);
    if (!raw) return defaults();
    const s = JSON.parse(raw);
    if (!s || s.v !== 1) return defaults();
    return merge(defaults(), s);
  } catch { return defaults(); }
}
export function save(data, storage = globalThis.localStorage) {
  try { storage && storage.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch { return false; }
}
export function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
