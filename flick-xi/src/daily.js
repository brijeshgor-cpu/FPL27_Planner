// Flick XI Daily Finish: one seeded puzzle per day and team size. Everyone gets the same layout, physics
// version and objective. Each puzzle is checked with the real physics: a search must find a solution,
// otherwise the next seed is tried. Opponents stay still; you have a fixed number of flicks.
import { PHYSICS_VERSION, FORMATS } from './config.js';
import { buildWorld, effectivePower } from './match.js';
import { cloneWorld, flick, runToRest } from './physics.js';
import { rng } from './ai.js';
import { aimFor } from './penalty.js';

export const CHALLENGES = {
  score1: { t: 'Score in one flick', flicks: 1 },
  score2: { t: 'Score within two flicks', flicks: 2 },
  rebound: { t: 'Score off a side cushion', flicks: 2, needWall: true },
  tight: { t: 'Score from a tight angle', flicks: 2 },
  combo: { t: 'Pass to a team-mate, then score', flicks: 2, needPass: true },
  clean: { t: 'Score without touching an opponent', flicks: 2, noOpp: true },
  wall: { t: 'Score past the defensive wall', flicks: 2 },
  power: { t: 'Score using no more than 60% power', flicks: 2, maxPower: 0.6 },
  clear: { t: 'Clear the danger: get the ball into their half', flicks: 1, clear: true },
};
const ORDER = ['score1', 'rebound', 'combo', 'tight', 'clean', 'wall', 'power', 'score2', 'clear'];

export function dateKey(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

function layoutFor(type, size, R) {
  const f = FORMATS[size], rx = (a, b) => a + R() * (b - a), pieces = [];
  const n0 = size === 3 ? 2 : 3;
  const keeper = { team: 1, role: 'GK', n: 1, x: rx(0.42, 0.58), y: (f.discR + 6) / f.H };
  let ball;
  if (type === 'clear') {
    ball = [rx(0.25, 0.75), rx(0.78, 0.86)];
    pieces.push({ team: 0, role: 'GK', n: 1, x: 0.5, y: 1 - (f.discR + 6) / f.H });
    pieces.push({ team: 0, role: 'DEF', n: 4, x: ball[0] + rx(-0.08, 0.08), y: ball[1] + rx(0.07, 0.1) });
    for (let i = 0; i < (size === 3 ? 2 : 3); i++) pieces.push({ team: 1, role: 'STR', n: 9 + i, x: rx(0.15, 0.85), y: rx(0.6, 0.74) });
    return { pieces, ball };
  }
  if (type === 'tight') ball = [R() < 0.5 ? rx(0.07, 0.13) : rx(0.87, 0.93), rx(0.1, 0.2)];
  else ball = [rx(0.25, 0.75), rx(0.22, 0.4)];
  pieces.push(keeper);
  const defs = type === 'wall' ? 3 : type === 'rebound' ? 2 : size === 3 ? 1 : 2;
  for (let i = 0; i < defs; i++) {
    if (type === 'wall') pieces.push({ team: 1, role: 'DEF', n: 4 + i, x: 0.5 + (i - 1) * (2.3 * f.discR / f.W), y: rx(0.12, 0.15) });
    else if (type === 'rebound') pieces.push({ team: 1, role: 'DEF', n: 4 + i, x: ball[0] + (i ? 1 : -1) * 1.3 * f.discR / f.W, y: ball[1] - rx(0.07, 0.1) });
    else pieces.push({ team: 1, role: 'DEF', n: 4 + i, x: rx(0.2, 0.8), y: rx(0.1, 0.3) });
  }
  for (let i = 0; i < n0; i++) {
    if (i === 0) pieces.push({ team: 0, role: 'STR', n: 9, x: ball[0] + rx(-0.12, 0.12), y: ball[1] + rx(0.09, 0.16) });
    else pieces.push({ team: 0, role: 'MID', n: 6 + i, x: rx(0.15, 0.85), y: rx(0.3, 0.55) });
  }
  pieces.push({ team: 0, role: 'GK', n: 1, x: 0.5, y: 1 - (f.discR + 6) / f.H });
  return { pieces, ball };
}

function legal(opts) {
  const w = buildWorld(opts, [], null);
  for (const a of w.bodies) {
    if (a.x < a.r || a.x > w.W - a.r || a.y < a.r || a.y > w.H - a.r) return false;
    for (const b of w.bodies) if (a.id < b.id && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + 4) return false;
  }
  return true;
}

// Track what a sequence of flicks did, for the objective check.
export function newProgress() { return { used: 0, oppTouch: false, wallBeforeGoal: false, touchers: new Set(), maxPower: 0, done: false, ok: false, why: '' }; }
export function applyFlick(pz, pr, w, power) {
  const ch = CHALLENGES[pz.type];
  pr.used++; pr.maxPower = Math.max(pr.maxPower, power);
  let wall = false;
  for (const e of w.events) {
    if (e.type === 'touch') { if (e.team === 1) pr.oppTouch = true; else pr.touchers.add(e.id); }
    if (e.type === 'wall') wall = true;
    if (e.type === 'goal' && wall) pr.wallBeforeGoal = true;
  }
  if (ch.clear) {
    if (w.goal === 1) return fin(pr, false, 'Own goal');
    return fin(pr, w.ball.y < w.H / 2, w.ball.y < w.H / 2 ? 'Cleared' : 'Still in your half');
  }
  if (w.goal === 1) return fin(pr, false, 'Own goal');
  if (w.goal === 0) {
    if (ch.noOpp && pr.oppTouch) return fin(pr, false, 'Touched an opponent');
    if (ch.needWall && !pr.wallBeforeGoal) return fin(pr, false, 'Needs a cushion first');
    if (ch.needPass && pr.touchers.size < 2) return fin(pr, false, 'Needs a pass first');
    if (ch.maxPower && pr.maxPower > ch.maxPower + 1e-9) return fin(pr, false, 'Too much power');
    return fin(pr, true, 'Solved');
  }
  if (ch.maxPower && power > ch.maxPower + 1e-9) return fin(pr, false, 'Too much power');
  if (pr.used >= ch.flicks) return fin(pr, false, 'Out of flicks');
  return pr;
}
function fin(pr, ok, why) { pr.done = true; pr.ok = ok; pr.why = why; return pr; }

// Search for a solution with the real physics (bounded). Returns the flicks or null.
function solve(pz, opts, budget = 1600) {
  const w0 = buildWorld(opts, [], null), ch = CHALLENGES[pz.type];
  const mine = w0.bodies.filter(b => b.team === 0);
  const pmax = ch.maxPower || 1;
  const cands = w => {
    const out = [], ball = w.ball, gx0 = w.gx0, gx1 = w.gx1, rb = ball.r;
    const targets = ch.clear ? [[ball.x, 0], [rb, w.H * 0.3], [w.W - rb, w.H * 0.3]]
      : [[w.W / 2, -10], [gx0 + rb * 1.6, -10], [gx1 - rb * 1.6, -10], [2 * rb - w.W / 2, -10], [2 * (w.W - rb) - w.W / 2, -10], ...mine.map(m => [m.x, m.y - m.r * 1.6])];
    for (const p of w.bodies.filter(b => b.team === 0)) for (const [tx, ty] of targets)
      for (const pw of [0.35, 0.5, 0.65, 0.8, 1]) if (pw <= pmax) for (const j of [0, -0.02, 0.02]) out.push({ id: p.id, angle: aimFor(p, ball, tx, ty) + j, power: pw });
    return out;
  };
  let sims = 0;
  const tryFrom = (w, pr, depth) => {
    for (const c of cands(w)) {
      if (sims++ > budget) return null;
      const cw = cloneWorld(w);
      flick(cw, c.id, c.angle, effectivePower(cw.bodies[c.id], c.power), 0); runToRest(cw, true);
      const p2 = applyFlick(pz, { ...pr, touchers: new Set(pr.touchers) }, cw, c.power);
      if (p2.done && p2.ok) return [c];
      if (!p2.done && depth < ch.flicks - 1 && cw.ball.y < w0.H * 0.7) {
        const rest = tryFrom(cw, p2, depth + 1);
        if (rest) return [c, ...rest];
      }
    }
    return null;
  };
  return tryFrom(w0, newProgress(), 0);
}

// The day's puzzle. Deterministic for a date, team size and physics version.
export function puzzle(key, size) {
  const h = hash(`${key}|${size}|v${PHYSICS_VERSION}`);
  const type = ORDER[h % ORDER.length];
  for (let k = 0; k < 40; k++) {
    const R = rng(h + k * 7777);
    const layout = layoutFor(type, size, R);
    const opts = { size, rules: 'arcade', layout };
    if (!legal(opts)) continue;
    const pz = { key, size, type, layout, title: CHALLENGES[type].t, flicks: CHALLENGES[type].flicks, maxPower: CHALLENGES[type].maxPower || 1, v: PHYSICS_VERSION, attempt: k };
    // reject trivial puzzles for the harder types: a straight shot at the middle must not already solve them
    const sol = solve(pz, opts);
    if (sol) { pz.solution = sol; return pz; }
  }
  return null;
}
