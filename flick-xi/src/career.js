// Flick XI career: five fictional divisions of ten clubs, double round robin (18 matches), promotion and
// relegation, a knockout cup each season, history and records. No DOM. The player's own matches are always
// played; every other fixture is simulated from club strength.
import { rng } from './ai.js';

export const DIVS = 5, CLUBS = 10, ROUNDS = 18;
export const DIV_NAMES = ['Premier Division', 'Championship', 'League One', 'League Two', 'National League'];
export const CUP_AFTER = [4, 9, 14];            // cup rounds are played after these league rounds (QF, SF, Final)
export const CUP_ROUNDS = ['Quarter-final', 'Semi-final', 'Final'];
const PRE = ['North', 'South', 'East', 'West', 'Upper', 'Old', 'New', 'Port', 'Royal', 'Fort', 'Glen', 'Ash', 'Oak', 'Stone', 'Bright', 'Silver', 'Iron', 'Harbour', 'River', 'Lake', 'Hill', 'Mill', 'Bridge', 'Castle', 'Kings', 'Elm', 'Red', 'Black', 'White', 'Green', 'Fern', 'Cliff', 'Marsh', 'Wood'];
const MID = ['ford', 'field', 'gate', 'vale', 'haven', 'wick', 'bury', 'ton', 'mouth', 'stead', 'brook', 'moor', 'ley', 'well', 'by', 'combe'];
const SUF = ['Rovers', 'Athletic', 'United', 'City', 'Town', 'Wanderers', 'Albion', 'Rangers', 'County', 'Borough', 'Harriers', 'Dynamo', 'Sporting', 'Olympic', 'Villa', 'Celtic'];
const PALETTE = ['#D65B54', '#6EA6DB', '#EAC781', '#E8ECEE', '#3A4049', '#A48AD6', '#E88A45', '#3FB6A8', '#9C2F3A', '#2F5DA8', '#5C8A3A', '#C9A227'];

// Strength 0..1 by division (0 = top). The player's opponents' AI level comes from it.
const base = d => 0.86 - d * 0.17;
export const levelFor = str => Math.max(0, Math.min(4, Math.round(str * 5 - 0.6)));

export function newCareer({ size, name, short, badge, colours, formation, seed = Date.now() % 1e9 }) {
  const R = rng(seed), used = new Set([name.toLowerCase()]);
  const clubs = { 0: { name, short: short || name.slice(0, 3).toUpperCase(), c: colours, badge, str: base(4), user: true } };
  let id = 1;
  const divs = [];
  for (let d = 0; d < DIVS; d++) {
    const list = [];
    for (let k = 0; k < (d === 4 ? CLUBS - 1 : CLUBS); k++) {
      let nm;
      do { nm = `${PRE[Math.floor(R() * PRE.length)]}${MID[Math.floor(R() * MID.length)]} ${SUF[Math.floor(R() * SUF.length)]}`; } while (used.has(nm.toLowerCase()));
      used.add(nm.toLowerCase());
      const c1 = PALETTE[Math.floor(R() * PALETTE.length)];
      let c2 = PALETTE[Math.floor(R() * PALETTE.length)]; if (c2 === c1) c2 = '#E8ECEE';
      clubs[id] = { name: nm, short: nm.slice(0, 3).toUpperCase(), c: [c1, c2], str: clamp(base(d) + (R() - 0.5) * 0.16, 0.02, 0.98) };
      list.push(id++);
    }
    divs.push(list);
  }
  divs[4].push(0);
  const c = { v: 1, size, seed, formation, clubs, divs, season: 1, history: [], trophies: { league: [], cup: [] }, records: { promotions: 0, relegations: 0, titles: 0, bestDiv: 4, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 } };
  startSeason(c);
  return c;
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const userDiv = c => c.divs.findIndex(l => l.includes(0));

// Circle method: 9 rounds each way, home and away swapped in the second half.
function roundRobin(ids, R) {
  const t = ids.slice();
  for (let i = t.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [t[i], t[j]] = [t[j], t[i]]; }
  const n = t.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const ms = [];
    for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; ms.push(r % 2 ? [b, a] : [a, b]); }
    rounds.push(ms);
    t.splice(1, 0, t.pop());
  }
  return rounds.concat(rounds.map(ms => ms.map(([a, b]) => [b, a])));
}

export function startSeason(c) {
  const R = rng(c.seed + c.season * 7919);
  const d = userDiv(c);
  c.fixtures = roundRobin(c.divs[d], R);
  c.results = c.fixtures.map(() => []);
  c.round = 0;
  // cup: the player plus 7 clubs from the divisions around them
  const pool = [];
  for (let k = Math.max(0, d - 1); k <= Math.min(DIVS - 1, d + 1); k++) pool.push(...c.divs[k].filter(x => x !== 0));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const teams = [0, ...pool.slice(0, 7)];
  for (let i = teams.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [teams[i], teams[j]] = [teams[j], teams[i]]; }
  c.cup = { teams, alive: teams.slice(), stage: 0, ties: [], winner: null, out: false };
  c.pending = null;
  c.seasonOver = false;
  nextPending(c);
}

// Poisson goals from strength difference, capped like a first-to-3 match.
function simScore(c, h, a, R, knockout = false) {
  const sh = c.clubs[h].str, sa = c.clubs[a].str;
  const lh = 1.25 * Math.exp(1.6 * (sh - sa)) + 0.12, la = 1.25 * Math.exp(1.6 * (sa - sh));
  const pois = l => { let k = 0, p = Math.exp(-l), s = p, u = R(); while (u > s && k < 8) { k++; p *= l / k; s += p; } return k; };
  let g1 = pois(lh), g2 = pois(la);
  if (g1 >= 3 || g2 >= 3) { if (g1 >= g2) { g1 = 3; g2 = Math.min(g2, 2); } else { g2 = 3; g1 = Math.min(g1, 2); } }
  if (knockout && g1 === g2) { const p = 0.5 + (sh - sa) * 0.6; return [g1, g2, R() < p ? 0 : 1]; }
  return [g1, g2, g1 > g2 ? 0 : g2 > g1 ? 1 : -1];
}

// What the player plays next: a league match or a cup tie.
function nextPending(c) {
  if (c.round >= ROUNDS && (c.cup.stage >= 3 || c.cup.winner != null)) { c.pending = null; c.seasonOver = true; return; }
  const cupDue = c.cup.stage < 3 && c.round >= CUP_AFTER[c.cup.stage] + 1 && c.cup.ties.length === c.cup.stage;
  if (cupDue) {
    drawCupStage(c);
    if (!c.cup.out) { const t = c.cup.ties[c.cup.stage].find(t => t.includes(0)); c.pending = { kind: 'cup', home: t[0], away: t[1], stage: c.cup.stage }; return; }
    playCupStage(c, null); return nextPending(c);
  }
  if (c.round < ROUNDS) {
    const m = c.fixtures[c.round].find(m => m.includes(0));
    c.pending = { kind: 'league', home: m[0], away: m[1], round: c.round };
    return;
  }
  // league done, cup stages left with the player already out
  if (c.cup.stage < 3) { drawCupStage(c); playCupStage(c, null); return nextPending(c); }
  c.pending = null; c.seasonOver = true;
}

function drawCupStage(c) {
  if (c.cup.ties.length > c.cup.stage) return;
  const a = c.cup.alive, ties = [];
  for (let i = 0; i < a.length; i += 2) ties.push([a[i], a[i + 1]]);
  c.cup.ties.push(ties);
  c.cup.results = c.cup.results || [];
}

function playCupStage(c, userRes) {
  const R = rng(c.seed + c.season * 131 + c.cup.stage * 17);
  const ties = c.cup.ties[c.cup.stage], res = [], alive = [];
  for (const [h, a] of ties) {
    let r;
    if (h === 0 && userRes) r = [userRes.gf, userRes.ga, userRes.won ? 0 : 1, userRes.note];
    else if (a === 0 && userRes) r = [userRes.ga, userRes.gf, userRes.won ? 1 : 0, userRes.note];
    else r = simScore(c, h, a, R, true);
    res.push([h, a, r[0], r[1], r[2], r[3] || '']);
    alive.push(r[2] === 0 ? h : a);
  }
  c.cup.results.push(res);
  c.cup.alive = alive;
  if (!alive.includes(0) && !c.cup.out) { c.cup.out = true; c.cup.outStage = c.cup.stage; }
  c.cup.stage++;
  if (c.cup.stage === 3) c.cup.winner = alive[0];
}

// Record the player's result. gf/ga from the player's point of view; won for knockouts (after golden goal or pens).
export function recordResult(c, gf, ga, opts = {}) {
  const p = c.pending; if (!p) return;
  const userHome = p.home === 0;
  const rec = c.records; rec.played++; rec.gf += gf; rec.ga += ga;
  const won = opts.won ?? (gf > ga ? true : gf < ga ? false : null);
  if (won === true) rec.w++; else if (won === false) rec.l++; else rec.d++;
  if (p.kind === 'league') {
    const R = rng(c.seed + c.season * 1009 + c.round * 31);
    const res = [];
    for (const [h, a] of c.fixtures[c.round]) {
      if (h === 0 || a === 0) res.push(userHome ? [h, a, gf, ga] : [h, a, ga, gf]);
      else { const r = simScore(c, h, a, R); res.push([h, a, r[0], r[1]]); }
    }
    c.results[c.round] = res;
    c.round++;
  } else {
    playCupStage(c, { gf, ga, won: !!won, note: opts.note || '' });
  }
  nextPending(c);
}

export function table(c, d = userDiv(c)) {
  const rows = {};
  for (const id of c.divs[d]) rows[id] = { id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
  for (const rnd of c.results) for (const [h, a, gh, ga] of rnd) {
    const H = rows[h], A = rows[a]; if (!H || !A) continue;
    H.p++; A.p++; H.gf += gh; H.ga += ga; A.gf += ga; A.ga += gh;
    if (gh > ga) { H.w++; A.l++; H.pts += 3; H.form.push('W'); A.form.push('L'); }
    else if (gh < ga) { A.w++; H.l++; A.pts += 3; H.form.push('L'); A.form.push('W'); }
    else { H.d++; A.d++; H.pts++; A.pts++; H.form.push('D'); A.form.push('D'); }
  }
  return Object.values(rows).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || c.clubs[x.id].name.localeCompare(c.clubs[y.id].name));
}

// Season end: final tables for every division (others simulated from strength), promotion and relegation,
// history, trophies and strength drift. Returns a summary for the season review screen.
export function endSeason(c) {
  const R = rng(c.seed + c.season * 4242);
  const ud = userDiv(c);
  const finals = c.divs.map((list, d) => {
    if (d === ud) return table(c, d).map(r => r.id);
    return list.map(id => [id, c.clubs[id].str + (R() - 0.5) * 0.25]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  });
  const t = table(c, ud), pos = t.findIndex(r => r.id === 0) + 1, me = t[pos - 1];
  let note = '';
  const next = finals.map(f => f.slice());
  for (let d = 0; d < DIVS; d++) {
    if (d > 0) { const up = finals[d].slice(0, 2); next[d] = next[d].filter(x => !up.includes(x)); next[d - 1].push(...up); }
    if (d < DIVS - 1) { const down = finals[d].slice(-2); next[d] = next[d].filter(x => !down.includes(x)); next[d + 1].push(...down); }
  }
  if (pos === 1 && ud === 0) { note = 'Champions'; c.trophies.league.push(c.season); c.records.titles++; }
  else if (pos <= 2 && ud > 0) { note = pos === 1 ? 'Champions, promoted' : 'Promoted'; c.records.promotions++; if (pos === 1) c.trophies.league.push(c.season); }
  else if (pos >= CLUBS - 1 && ud < DIVS - 1) { note = 'Relegated'; c.records.relegations++; }
  const cupWon = c.cup.winner === 0;
  if (cupWon) c.trophies.cup.push(c.season);
  c.history.push({ season: c.season, div: ud, pos, pts: me.pts, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga, note, cup: cupWon ? 'Winners' : c.cup.out ? `Out in the ${CUP_ROUNDS[c.cup.outStage].toLowerCase()}` : '' });
  c.divs = next.map(l => l.slice(0, CLUBS));
  // strength drift towards each club's new division, a little noise
  for (const [id, cl] of Object.entries(c.clubs)) {
    if (cl.user) continue;
    const d = c.divs.findIndex(l => l.includes(+id));
    cl.str = clamp(cl.str * 0.8 + base(d) * 0.2 + (R() - 0.5) * 0.06, 0.02, 0.98);
  }
  const nd = userDiv(c);
  c.records.bestDiv = Math.min(c.records.bestDiv, nd);
  const summary = { season: c.season, pos, div: ud, newDiv: nd, note, cupWon };
  c.season++;
  startSeason(c);
  return summary;
}

export const form = (c, id = 0) => (table(c).find(r => r.id === id)?.form || []).slice(-5);
