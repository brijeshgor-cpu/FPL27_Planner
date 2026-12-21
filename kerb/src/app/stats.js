// Statistics, personal records, daily streaks, achievements and character unlocks. Pure functions over
// the save document so they can be unit tested.
import { CHARACTERS } from '../render/characters.js';

export const ACHIEVEMENTS = [
  { id: 'first',    name: 'First Step',      text: 'Complete your first run' },
  { id: 'century',  name: 'Century',         text: 'Reach 100 rows' },
  { id: 'warrior',  name: 'Road Warrior',    text: 'Reach 250 rows' },
  { id: 'close',    name: 'Close Call',      text: 'Your first near miss' },
  { id: 'risk',     name: 'Risk Taker',      text: '20 near misses in one run' },
  { id: 'zone',     name: 'In the Zone',     text: 'Reach a ×4 multiplier' },
  { id: 'owl',      name: 'Night Owl',       text: 'Reach 100 rows in Night Shift' },
  { id: 'rush',     name: 'Rush Hour Hero',  text: 'Reach 150 rows in Rush Hour' },
  { id: 'daily7',   name: 'Daily Traveller', text: 'Keep a seven-day daily streak' },
  { id: 'globe',    name: 'Globetrotter',    text: 'Discover every environment' },
  { id: 'onemore',  name: 'One More Step',   text: 'Complete 100 runs' },
  { id: 'unstop',   name: 'Unstoppable',     text: 'Reach 500 rows' },
];
export const ALL_BIOMES = 6;

export function emptyMode() {
  return { runs: 0, bestScore: 0, bestDist: 0, bestNear: 0, bestMult: 1, totalRows: 0, totalNear: 0, totalScore: 0, time: 0, longest: 0, causes: {} };
}
export function prevDay(key) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) - 86400000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}
export function currentStreak(s, today) {
  const d = s.daily;
  if (!d.last) return 0;
  return d.last === today || d.last === prevDay(today) ? d.streak : 0;
}
export function modeKey(sum) { return sum.mode === 'zen' ? 'zen' : sum.mode === 'daily' && sum.practice ? 'dailyPractice' : sum.mode; }

// Record a finished run. Returns what changed, for the game-over screen.
export function recordRun(s, sum, today) {
  const key = modeKey(sum);
  const m = (s.modes[key] = { ...emptyMode(), ...(s.modes[key] || {}) });
  const prev = { score: m.bestScore, dist: m.bestDist, near: m.bestNear };
  m.runs++; m.totalRows += sum.dist; m.totalNear += sum.near; m.totalScore += sum.score; m.time += sum.time;
  m.longest = Math.max(m.longest, sum.time);
  const records = {
    score: sum.score > m.bestScore && sum.score > 0,
    dist: sum.dist > m.bestDist && sum.dist > 0,
    near: sum.near > m.bestNear && sum.near > 0,
  };
  m.bestScore = Math.max(m.bestScore, sum.score); m.bestDist = Math.max(m.bestDist, sum.dist);
  m.bestNear = Math.max(m.bestNear, sum.near); m.bestMult = Math.max(m.bestMult, sum.bestMult);
  if (sum.cause) m.causes[sum.cause] = (m.causes[sum.cause] || 0) + 1;

  const tot = s.totals;
  tot.runs++; tot.rows += sum.dist; tot.near += sum.near; tot.time += sum.time;
  const competitive = sum.mode !== 'zen';
  if (competitive) tot.biomes = [...new Set([...(tot.biomes || []), ...sum.biomes])];

  let daily = null;
  if (sum.mode === 'daily' && sum.daily && !sum.practice) {
    const d = s.daily;
    if (!d.results[sum.daily]) {
      d.results[sum.daily] = { score: sum.score, dist: sum.dist, near: sum.near, mult: sum.bestMult, seed: sum.seed };
      d.completed++;
      d.streak = d.last === prevDay(sum.daily) ? d.streak + 1 : d.last === sum.daily ? d.streak : 1;
      d.last = sum.daily;
      d.longest = Math.max(d.longest, d.streak);
      daily = { official: true };
    }
  }
  s.recent.push({ mode: sum.mode, score: sum.score, dist: sum.dist, near: sum.near, day: today, practice: !!sum.practice });
  if (s.recent.length > 40) s.recent.splice(0, s.recent.length - 40);

  const newAch = competitive ? checkAchievements(s, sum) : [];
  const newChars = competitive ? checkUnlocks(s) : [];
  return { records, prev, newAch, newChars, daily, key };
}

const bestOf = (s, f) => Math.max(0, ...Object.entries(s.modes).filter(([k]) => k !== 'zen').map(([, m]) => f(m)));
export function competitiveRuns(s) { return Object.entries(s.modes).filter(([k]) => k !== 'zen').reduce((a, [, m]) => a + m.runs, 0); }

export function checkAchievements(s, sum) {
  const got = [];
  const give = (id, ok) => { if (ok && !s.ach[id]) { s.ach[id] = sum.day || true; got.push(ACHIEVEMENTS.find((a) => a.id === id)); } };
  const runs = competitiveRuns(s);
  give('first', runs >= 1);
  give('century', sum.dist >= 100);
  give('warrior', sum.dist >= 250);
  give('close', sum.near >= 1);
  give('risk', sum.near >= 20);
  give('zone', sum.bestMult >= 4);
  give('owl', sum.mode === 'night' && sum.dist >= 100);
  give('rush', sum.mode === 'rush' && sum.dist >= 150);
  give('daily7', s.daily.streak >= 7);
  give('globe', (s.totals.biomes || []).length >= ALL_BIOMES);
  give('onemore', runs >= 100);
  give('unstop', sum.dist >= 500);
  return got;
}

export function unlockMet(s, u) {
  if (!u) return true;
  const nearTotal = Object.entries(s.modes).filter(([k]) => k !== 'zen').reduce((a, [, m]) => a + m.totalNear, 0);
  switch (u.k) {
    case 'runs': return competitiveRuns(s) >= u.v;
    case 'dist': return bestOf(s, (m) => m.bestDist) >= u.v;
    case 'nearTotal': return nearTotal >= u.v;
    case 'biome': return (s.totals.biomes || []).includes(u.v);
    case 'mult': return bestOf(s, (m) => m.bestMult) >= u.v;
    case 'daily': return s.daily.completed >= u.v;
    case 'biomesAll': return (s.totals.biomes || []).length >= u.v;
  }
  return false;
}
export function checkUnlocks(s) {
  const got = [];
  for (const ch of CHARACTERS) if (!s.unlocked.includes(ch.id) && unlockMet(s, ch.unlock)) { s.unlocked.push(ch.id); got.push(ch); }
  return got;
}

// Aggregate over modes (all competitive modes, or one).
export function view(s, key) {
  const keys = key === 'all' ? Object.keys(s.modes).filter((k) => k !== 'zen') : [key];
  const v = emptyMode();
  for (const k of keys) {
    const m = s.modes[k]; if (!m) continue;
    v.runs += m.runs; v.totalRows += m.totalRows; v.totalNear += m.totalNear; v.totalScore += m.totalScore; v.time += m.time;
    v.bestScore = Math.max(v.bestScore, m.bestScore); v.bestDist = Math.max(v.bestDist, m.bestDist); v.bestNear = Math.max(v.bestNear, m.bestNear);
    v.bestMult = Math.max(v.bestMult, m.bestMult); v.longest = Math.max(v.longest, m.longest);
    for (const c in m.causes) v.causes[c] = (v.causes[c] || 0) + m.causes[c];
  }
  v.avgDist = v.runs ? v.totalRows / v.runs : 0;
  return v;
}
