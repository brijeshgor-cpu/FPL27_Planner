// Flick XI saves: preferences, records and the active match, in localStorage (fails soft if unavailable).
const KEY = 'flickxi.v1';
const DEF = {
  prefs: { size: 5, rules: 'arcade', difficulty: 1, length: 'ft3', formation: { 3: '1-1', 5: '2-1-1' },
    club: 'FC27', colours: ['#D65B54', '#6EA6DB'], theme: 'auto', sound: true, haptics: true, motion: true, preview: true, nextKick: 0,
    pitch: 'classic', disc: 'rings' },
  records: {}, active: null,
  careers: {},                                   // per team size
  survival: { 3: { best: 0, run: 0 }, 5: { best: 0, run: 0 } },
  cupRun: { 3: null, 5: null }, cups: { 3: 0, 5: 0 },
  daily: { 3: {}, 5: {} }, dailyBest: { 3: 0, 5: 0 }, dailyCache: {},
  prog: { ach: {}, totals: {} },
};
let data = null;
export function load() {
  if (data) return data;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    data = structuredClone(DEF);
    if (raw) for (const k of Object.keys(raw)) data[k] = raw[k] && typeof raw[k] === 'object' && !Array.isArray(raw[k]) && DEF[k] && typeof DEF[k] === 'object' ? { ...DEF[k], ...raw[k] } : raw[k];
  }
  catch { data = structuredClone(DEF); }
  return data;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {} }
export const prefs = () => load().prefs;

// Records are kept per configuration: team size | rules | mode | difficulty (or 'local').
export const recKey = o => `${o.size}|${o.rules}|${o.mode}|${o.mode === 'quick' ? o.difficulty : '-'}`;   // career, survival and cup vary the level inside one record
function blank() { return { played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, cs: 0, shots: 0, onT: 0, streak: 0, best: 0, big: null, secs: 0 }; }

export function record(s, secs, winner = s.result.winner) {
  const d = load(), o = s.opts;
  if (o.mode === 'training' || o.mode === 'daily') return null;
  const k = recKey(o), r = d.records[k] = { ...blank(), ...(d.records[k] || {}) };
  const [gf, ga] = s.score, st = s.stats[0];
  r.played++; r.gf += gf; r.ga += ga; r.shots += st.shots; r.onT += st.onTarget; r.secs += secs;
  if (ga === 0) r.cs++;
  if (winner === 0) { r.w++; r.streak++; r.best = Math.max(r.best, r.streak); if (!r.big || gf - ga > r.big[0] - r.big[1]) r.big = [gf, ga]; }
  else { r.streak = 0; winner === -1 ? r.d++ : r.l++; }
  d.active = null; save();
  return r;
}

export function aggregate(filter) {
  const d = load(), t = blank(); t.streakNow = 0;
  for (const [k, r] of Object.entries(d.records)) {
    const [size, rules, mode, diff] = k.split('|');
    if (filter.size !== 'all' && String(filter.size) !== size) continue;
    if (filter.rules !== 'all' && filter.rules !== rules) continue;
    if (filter.mode !== 'all' && filter.mode !== mode) continue;
    if (filter.diff !== 'all' && String(filter.diff) !== diff) continue;
    for (const f of ['played', 'w', 'd', 'l', 'gf', 'ga', 'cs', 'shots', 'onT', 'secs']) t[f] += r[f] || 0;
    t.best = Math.max(t.best, r.best || 0);
    if (r.big && (!t.big || r.big[0] - r.big[1] > t.big[0] - t.big[1])) t.big = r.big;
  }
  return t;
}
export function setActive(a) { load().active = a; save(); }
export function resetAll() { data = structuredClone(DEF); save(); }
export const DEFAULTS = DEF;
