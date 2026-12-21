// Automated batters. They see the delivery and move the same virtual stick a player does; nothing else.
// Timing error stands in for human reactions, so scores are a guide to balance, not a prediction of real players.
import { World } from '../src/physics/world.js';
import { Innings } from '../src/game/innings.js';
import { RNG } from '../src/rng.js';
import { PHYSICS, FIELD, ZONES } from '../src/config.js';

const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
// lift the bat, sweep the stick from B to F in D seconds starting at t0, hold, return to guard
export const swing = (t0, B, F, D) => t => t < 0.12 ? lerp([0, 0], B, Math.max(0, t) / 0.12) : t < t0 ? B : t < t0 + D ? lerp(B, F, (t - t0) / D) : t < t0 + D + 0.25 ? F : [0, 0];
export const hold = p => t => t < 0 ? [0, 0] : t < 0.1 ? lerp([0, 0], p, t / 0.1) : p;
export const DRIVE = { B: [-0.85, 0.25], F: [0.85, 0.15], D: 0.1 }, PUSH = { B: [-0.3, 0], F: [0.45, -0.1], D: 0.12 }, HIGH = { B: [-0.7, 0.55], F: [0.9, 0.4], D: 0.1 };

export function tryBall(d, plan, P = PHYSICS) {
  const w = new World(P, { field: FIELD, zones: ZONES });
  for (let i = 0; i < 24; i++) w.step(); w.release(d);
  while (!w.done) { const s = plan(w.time); w.setStick(s[0], s[1]); w.step(); }
  return w.done;
}
const value = done => done.result === 'bowled' || done.result === 'caught' ? -30 : { one: 1, four: 4, six: 6 }[done.zone?.type] || 0;

const jit = (r, sd) => sd * (r.next() + r.next() + r.next() + r.next() - 2) * 1.73;
export const BOTS = {
  random: (d, r) => { // flails about without watching the ball
    const pts = []; let t = r.range(0, 0.3); while (t < 3) { pts.push([t, [r.range(-1, 1), r.range(-0.8, 0.8)]]); t += r.range(0.12, 0.45); }
    return t => { let p = [0, 0]; for (const [s, q] of pts) if (t >= s) p = q; return p; };
  },
  guard: () => () => [0, 0],
  block: (d, r) => hold([-0.12 + jit(r, 0.05), Math.max(-0.4, Math.min(0.9, (d.info.creaseY - 0.45) * 1.2 + jit(r, 0.15)))]), // gets behind the line, no swing
  timing: (d, r) => swing(d.info.creaseT - 0.17 + jit(r, 0.04), DRIVE.B, DRIVE.F, DRIVE.D),
  skilled: (d, r) => { // picks a shot for the height, plays late and along the ground, leaves what he can
    const y = d.info.creaseY, e = jit(r, 0.022);
    if (!d.info.hitsWicket && y > 0.95) return () => [-0.9, -0.3];
    const S = y > 0.85 ? HIGH : y < 0.25 ? PUSH : DRIVE;
    return swing(d.info.creaseT - 0.13 + e, S.B, S.F, S.D);
  },
  expert: (d, r) => { // looks ahead at a few shots and picks the one that stays safe if mistimed
    let best = null;
    if (!d.info.hitsWicket) best = { v: 0, plan: () => [-0.9, -0.3] };
    for (const S of [DRIVE, PUSH, HIGH]) for (let k = -0.26; k <= -0.02; k += 0.02) {
      const at = e => swing(d.info.creaseT + k + e, S.B, S.F, S.D); let v = 0; for (const e of [-0.02, -0.01, 0, 0.01, 0.02]) v += value(tryBall(d, at(e))) / 5;
      if (!best || v > best.v) best = { v, plan: at(jit(r, 0.013)) };
    }
    return best.plan;
  },
};

export function playInnings(bot, seed, rules = {}, cap = 300) {
  const r = new RNG(seed * 7919 + 13); let plan = null;
  const inn = new Innings(rules, seed, { onEvent: e => { if (e.type === 'release') plan = BOTS[bot](e.delivery, r); if (e.type === 'ready') plan = null; } });
  while (!inn.over && inn.balls < cap) { const s = plan && inn.phase === 'live' ? plan(inn.world.time) : [0, 0]; inn.setStick(s[0], s[1]); inn.step(); }
  return inn;
}
