// BG27 WordBuild: shared puzzle and scoring logic. The page and the Pages Functions both import this
// file, so everyone (and the server's score check) gets the same letters and the same points.
import { DICT, PUZZLES } from "./words.js";

export const LAUNCH = Date.UTC(2026, 10, 28) / 864e5; // Puzzle #1 = Sat 28 Nov 2026
export const ROUND = 180;                              // seconds in a round
export const BASE = { 3: 2, 4: 5, 5: 10, 6: 20, 7: 50 };
export const MEGA_BONUS = 25;                         // extra for a Mega Stack (all seven letters)
// Speed: a word found in the first 30 seconds scores double, by 60 seconds one and a half times.
export const SPEED = [[30, 2], [60, 1.5], [ROUND, 1]];

const WORDS = DICT.split(" ");
const LIST = PUZZLES.split(" ");

function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 1831565813 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const counts = w => { const c = {}; for (const ch of w) c[ch] = (c[ch] || 0) + 1; return c; };
export const speedMult = t => { for (const [lim, m] of SPEED) if (t <= lim) return m; return 1; };
export const isMega = w => w.length === 7;
// Word count bonus: the more words you find, the bigger the bonus (the highest step reached counts).
export const COUNT_BONUS = [[5, 10], [10, 25], [15, 50], [20, 80], [25, 120], [30, 160]];
export const countBonus = n => COUNT_BONUS.reduce((b, [k, v]) => n >= k ? v : b, 0);
export const nextBonus = n => COUNT_BONUS.find(([k]) => n < k) || null;
export function wordPoints(w, t) {
  return Math.round(((BASE[w.length] || 0) + (isMega(w) ? MEGA_BONUS : 0)) * speedMult(t));
}

const PUZ = {};
// The day's puzzle: seven letters (shuffled), the compulsory letter and every valid word.
export function puzzleFor(day) {
  if (PUZ[day]) return PUZ[day];
  const i = ((day - LAUNCH) % LIST.length + LIST.length) % LIST.length;
  const word = LIST[i].slice(0, 7), centre = LIST[i][7];
  const r = rng(day * 7919 + 27), outer = [...word].filter(c => c !== centre);
  for (let k = outer.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [outer[k], outer[j]] = [outer[j], outer[k]]; }
  const have = counts(word);
  const answers = WORDS.filter(w => w.includes(centre) && Object.entries(counts(w)).every(([k, n]) => (have[k] || 0) >= n));
  const max = answers.reduce((s, w) => s + wordPoints(w, 0), 0);
  return PUZ[day] = { day, centre, outer, letters: word, answers, set: new Set(answers), megas: answers.filter(isMega).length, max };
}

// Score a round: [{ w, t }] with t = seconds into the round when the word was found.
// Invalid, repeated or late words are dropped.
export function scoreRound(P, found) {
  const seen = new Set(), ok = [];
  let pts = 0, last = 0, prev = 0;
  for (const f of found || []) {
    const w = String(f.w || "").toLowerCase(), t = Math.max(0, Math.min(ROUND, Math.round(+f.t || 0)));
    if (!P.set.has(w) || seen.has(w) || t < prev) continue;
    seen.add(w); prev = t; last = t; pts += wordPoints(w, t); ok.push({ w, t });
  }
  const bonus = countBonus(ok.length); pts += bonus;
  return { pts, bonus, f: ok.length, w: P.answers.length, s: last, mega: ok.some(x => isMega(x.w)), words: ok };
}

// A day ranks by points, then quickest to the final word. Weeks and months: total points, then least time.
export const gameCmp = (a, b) => (b.pts - a.pts) || (a.s - b.s);
export const periodCmp = (a, b) => (b.pts - a.pts) || (a.s - b.s);
export function ranks(list, cmp) { const r = []; list.forEach((e, i) => r.push(i && cmp(list[i - 1], e) === 0 ? r[i - 1] : i + 1)); return r; }
export function weekStart(day) { const dow = new Date(day * 864e5).getUTCDay(); return day - ((dow + 6) % 7); }
export function monthStart(day) { const d = new Date(day * 864e5); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 864e5; }
// Points bands for the stats chart.
export const BANDS = [0, 50, 100, 150, 200, 300];
export const bandOf = p => { let i = 0; while (i + 1 < BANDS.length && p >= BANDS[i + 1]) i++; return i; };
