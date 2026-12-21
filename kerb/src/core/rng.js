// Seeded, deterministic random numbers (mulberry32) so daily challenges are identical everywhere.
export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function mix(...n) {
  let h = 0x9E3779B9;
  for (const v of n) { h ^= (v >>> 0) + 0x7F4A7C15 + (h << 6) + (h >>> 2); h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B) >>> 0; }
  return h >>> 0;
}
export function makeRng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.int = (lo, hi) => lo + Math.floor(f() * (hi - lo + 1));
  f.range = (lo, hi) => lo + f() * (hi - lo);
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.chance = (p) => f() < p;
  f.weighted = (obj) => {
    let tot = 0; for (const k in obj) tot += obj[k];
    let r = f() * tot;
    for (const k in obj) { r -= obj[k]; if (r <= 0) return k; }
    return Object.keys(obj)[0];
  };
  return f;
}
export function dailyKey(date = new Date()) {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, '0'), d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
export function dailySeed(key) { return hashStr('kerb-daily-' + key); }
// Daily Crossing number: days since the launch date, starting at #001.
export function dailyNumber(key) {
  const [y, m, d] = key.split('-').map(Number);
  const ms = Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 1);
  return Math.floor(ms / 86400000) + 1;
}
