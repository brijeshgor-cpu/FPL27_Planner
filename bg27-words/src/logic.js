import { ANSWERS, CATBANK } from "./words.js";
// Shared by the page and the Worker: which word is the answer on a given day.
export const LAUNCH = Date.UTC(2026, 10, 28) / 864e5; // 28 Nov 2026 is puzzle #1
export const ROWS = 6;
export const MODES = ["daily", "category"];
export const MODE_NAMES = { daily: "Daily", category: "Category" };

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function shuffle(list, seed) { const o = list.slice(), r = rng(seed); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; }

const ORDERS = {};
export function orderFor(mode) {
  if (ORDERS[mode]) return ORDERS[mode];
  const o = shuffle(ANSWERS, 2027);
  // Puzzle #1 went out before the UK word list; keep it so earlier games still score.
  const i = o.indexOf("story"); if (i > 0) { o.splice(i, 1); o.unshift("story"); }
  return ORDERS[mode] = o;
}
export function answerFor(mode, day) {
  if (mode === "category") return categoryFor(day).word;
  const o = orderFor("daily"); return o[((day - LAUNCH) % o.length + o.length) % o.length];
}

// ---- One category a day ----
// Each day picks one category from CATBANK and one word from it, the same for everyone, by these rules:
//  - a category doesn't come back within 10 days, so never on consecutive days;
//  - Christmas only appears in December: every few days, and always on Christmas Day;
//  - each category works through its own shuffled list, and a word isn't used again within 365 days
//    (about 18 days between a category's turns x 20 to 100 words = well over a year);
//  - the answer length isn't the same more than three days running.
// The schedule is worked out day by day from CAT_EPOCH, so it never changes for days already played.
export const CAT_EPOCH = Date.UTC(2026, 11, 3) / 864e5; // 3 Dec 2026, the first one-category day
const CAT_KEYS = Object.keys(CATBANK);
const CAT_GAP = 10;
const WORD_INFO = {};
for (const k of CAT_KEYS) for (const [hint, topic, words] of CATBANK[k].groups) for (const w of words.split(" ")) WORD_INFO[k + ":" + w] = { hint, topic };
const hashStr = s => [...s].reduce((a, c) => Math.imul(a, 31) + c.charCodeAt(0) | 0, 7);
const SCHED = [], ST = { queues: {}, cycles: {}, recent: [], lens: [], used: {} };
function buildTo(day) {
  for (let d = CAT_EPOCH + SCHED.length; d <= day; d++) {
    const december = new Date(d * 864e5).getUTCMonth() === 11;
    const pool = CAT_KEYS.filter(k => k !== "christmas" || december);
    const recent = ST.recent.slice(-Math.min(CAT_GAP, pool.length - 1));
    const dom = new Date(d * 864e5).getUTCDate();
    let cands = pool.filter(k => k === "christmas" ? !ST.recent.slice(-3).includes(k) : !recent.includes(k));
    if (december && dom === 25) cands = ["christmas"];
    const last = ST.lens.slice(-3);
    const streak = last.length === 3 && last.every(l => l === last[0]) ? last[0] : 0;
    const fresh = (k, w) => ST.used[k + ":" + w] == null || d - ST.used[k + ":" + w] >= 365;
    const wordsOf = k => (ST.queues[k] && ST.queues[k].length ? ST.queues[k] : CATBANK[k].groups.flatMap(g => g[2].split(" ")));
    const ok = cands.filter(k => wordsOf(k).some(w => fresh(k, w) && w.length !== streak));
    if (ok.length) cands = ok;
    const weights = cands.map(k => k === "christmas" ? 5 : 1);
    let r = rng(d * 7919 + 17)() * weights.reduce((a, b) => a + b, 0), k = cands[0];
    for (let i = 0; i < cands.length; i++) { r -= weights[i]; if (r < 0) { k = cands[i]; break; } }
    if (!ST.queues[k] || !ST.queues[k].length) {
      ST.cycles[k] = (ST.cycles[k] || 0) + 1;
      ST.queues[k] = shuffle(CATBANK[k].groups.flatMap(g => g[2].split(" ")), hashStr(k) + ST.cycles[k] * 1009);
    }
    const q = ST.queues[k];
    let i = q.findIndex(w => fresh(k, w) && w.length !== streak);
    if (i < 0) i = q.findIndex(w => fresh(k, w));
    if (i < 0) i = 0;
    const word = q.splice(i, 1)[0];
    ST.recent.push(k); ST.lens.push(word.length); ST.used[k + ":" + word] = d;
    SCHED.push({ cat: k, name: CATBANK[k].name, word });
  }
}
export function categoryFor(day) { day = Math.max(day, CAT_EPOCH); buildTo(day); return SCHED[day - CAT_EPOCH]; }

export function score(guess, answer) {
  const n = answer.length, res = Array(n).fill("miss"), left = {};
  for (let i = 0; i < n; i++) { if (guess[i] === answer[i]) res[i] = "hit"; else left[answer[i]] = (left[answer[i]] || 0) + 1; }
  for (let i = 0; i < n; i++) { if (res[i] !== "hit" && left[guess[i]]) { res[i] = "near"; left[guess[i]]--; } }
  return res;
}

// Category hints are gentle; the exact topic is shown once the game ends.
export function hintFor(mode, word, day) { const c = categoryFor(day); return (WORD_INFO[c.cat + ":" + word] || {}).hint || ""; }
export function topicFor(mode, word, day) { const c = categoryFor(day); return (WORD_INFO[c.cat + ":" + word] || {}).topic || ""; }
// Weeks run Monday to Sunday (UK). Day numbers are days since 1 Jan 1970.
export function weekStart(day) { const dow = new Date(day * 864e5).getUTCDay(); return day - ((dow + 6) % 7); }

// Daily points: 600 for one guess down to 100 for six, 0 for a miss.
export const BASE_POINTS = [600, 500, 400, 300, 200, 100];
export function pointsFor(won, n) { return won ? BASE_POINTS[n - 1] : 0; }
// Games rank by fewest guesses (a miss is last), then fastest time. Identical results share a rank.
export function gameCmp(a, b) { return ((a.won ? a.n : 7) - (b.won ? b.n : 7)) || (a.s - b.s); }
// Weeks and months rank by total points, then least total time.
export function periodCmp(a, b) { return (b.pts - a.pts) || (a.s - b.s); }
// Rank numbers with ties sharing a place (1, 2, 2, 4).
export function ranks(list, cmp) { const r = []; list.forEach((e, i) => r.push(i && cmp(list[i - 1], e) === 0 ? r[i - 1] : i + 1)); return r; }

// ---- Play streaks and badges (Daily) ----
// A streak is days in a row with a posted Daily result, win or miss. Badges go by the best streak reached.
export const BADGES = [
  { n: 3, name: "Getting Started", icon: "🔥" },
  { n: 7, name: "Bronze", icon: "🥉" },
  { n: 14, name: "Silver", icon: "🥈" },
  { n: 30, name: "Gold", icon: "🥇" },
  { n: 60, name: "Diamond", icon: "💎" },
  { n: 100, name: "Elite", icon: "🏆" },
  { n: 365, name: "Legend", icon: "👑" },
];
export function badgeFor(days) { let b = null; for (const x of BADGES) if (days >= x.n) b = x; return b; }
// From a player's played days: the run ending on their last day, their best run, and that last day.
export function streakOf(days) {
  const ds = [...new Set(days)].sort((a, b) => a - b);
  let run = 0, best = 0, prev = null;
  for (const d of ds) { run = prev !== null && d === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  return { sc: run, sb: best, sl: prev };
}
// The streak still counts if they played today or yesterday.
export function liveStreak(p, today) { return p && p.sl != null && p.sl >= today - 1 ? p.sc : 0; }
