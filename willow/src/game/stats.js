// Career numbers, built only from recorded balls. Pure functions: storage lives in save.js.
import { TYPES } from './difficulty.js';
export const blank = () => ({ v: 1, innings: 0, outs: 0, runs: 0, balls: 0, fours: 0, sixes: 0, high: 0, longest: 0, fifties: 0, hundreds: 0, doubles: 0,
  streakBest: 0, dismissals: { bowled: 0, caught: 0 }, types: {}, best: {}, history: [], daily: { last: null, streak: 0, best: 0, results: {} }, awards: {}, hundred: { wins: 0, balls: null, time: null }, chases: {} });

export const AWARDS = {
  boundary: ['First boundary', 'Hit a four or a six'],
  fifty: ['Maiden fifty', 'Score 50 in an innings'],
  century: ['Maiden century', 'Score 100 in an innings'],
  double: ['Double century', 'Score 200 in an innings'],
  sixsixes: ['Six sixes', 'Hit six sixes in a row'],
  wall: ['The wall', 'Survive 60 balls in an innings'],
  yorker: ['Yorker master', 'Score off 25 yorkers in all'],
  odds: ['Against the odds', 'Win every pressure chase'],
  best: ['Personal best', 'Beat your own endless record'],
};

export function record(S, inn, day) {
  const R = inn.rules; if (R.nets || !inn.balls) return { best: false, awards: [] };
  const key = R.chase || R.id, won = [], give = k => { if (!S.awards[k]) { S.awards[k] = day; won.push(k); } };
  S.innings++; S.runs += inn.runs; S.balls += inn.balls; S.high = Math.max(S.high, inn.runs); S.longest = Math.max(S.longest, inn.balls);
  if (inn.out) { S.outs++; S.dismissals[inn.out]++; }
  if (inn.runs >= 200) S.doubles++; else if (inn.runs >= 100) S.hundreds++; else if (inn.runs >= 50) S.fifties++;
  let bound = 0, sixes = 0;
  for (const b of inn.log) {
    const t = (S.types[b.type] ||= { balls: 0, runs: 0, outs: 0, scored: 0, bounds: 0 });
    t.balls++; t.runs += b.runs; if (b.out) t.outs++; if (b.runs) t.scored++; if (b.runs >= 4) t.bounds++;
    if (b.runs === 4) S.fours++; if (b.runs === 6) S.sixes++;
    bound = b.runs >= 4 ? bound + 1 : 0; sixes = b.runs === 6 ? sixes + 1 : 0;
    S.streakBest = Math.max(S.streakBest, bound); if (bound) give('boundary'); if (sixes >= 6) give('sixsixes');
  }
  if (inn.runs >= 50) give('fifty'); if (inn.runs >= 100) give('century'); if (inn.runs >= 200) give('double');
  if (inn.balls >= 60) give('wall'); if ((S.types.yorker?.scored || 0) >= 25) give('yorker');
  const old = S.best[key], best = inn.runs > (old ?? 0);
  if (best) S.best[key] = inn.runs; if (best && old && key === 'endless') give('best');
  if (R.id === 'hundred' && inn.result === 'won') { const h = S.hundred; h.wins++; h.balls = Math.min(h.balls ?? 1e9, inn.balls); h.time = Math.min(h.time ?? 1e9, inn.playTime); }
  if (R.chase) { const c = (S.chases[R.chase] ||= { played: 0, won: 0 }); c.played++; if (inn.result === 'won') c.won++; if (['c18', 'c42', 'last', 'york'].every(k => S.chases[k]?.won)) give('odds'); }
  if (R.daily) {
    const D = S.daily, y = new Date(day + 'T12:00'); y.setDate(y.getDate() - 1);
    const prev = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    if (D.last !== day) { D.streak = D.last === prev ? D.streak + 1 : 1; D.last = day; D.best = Math.max(D.best, D.streak); }
    if (!D.results[day]) D.results = { [day]: { runs: inn.runs, balls: inn.log.map(b => b.out ? 'W' : b.runs), out: inn.out } }; // first try of the day counts
  }
  S.history.unshift({ d: day, m: key, r: inn.runs, b: inn.balls, o: inn.out }); S.history.length = Math.min(S.history.length, 30);
  return { best, old, awards: won };
}
export const average = S => S.outs ? S.runs / S.outs : null;
export const strikeRate = (r, b) => b ? r / b * 100 : 0;
// Your best and worst deliveries, from at least 8 balls of each: runs a ball, less a wicket's cost.
export function strengths(S) {
  return Object.entries(S.types).filter(([, t]) => t.balls >= 8).map(([k, t]) => ({ k, name: TYPES[k].name, ...t, value: (t.runs - 20 * t.outs) / t.balls })).sort((a, b) => b.value - a.value);
}
