// The bowler. Chooses release conditions, checks the ball with the same physics the game runs, then commits to it.
// Nothing about a delivery changes after release.
import { World } from '../physics/world.js';
import { BOWLING as C, FIELD } from '../config.js';
import { TYPES, levelFor } from './difficulty.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Let the ball go with no batter and see where it travels.
export function preview(P, d, trace) {
  const w = new World(P, { field: FIELD, noBat: true }); w.release(d);
  const out = { creaseY: null, creaseT: null, bounceX: null, bounceT: null, hitsWicket: false, path: trace ? [] : null };
  w.onEvent = e => { if (e.type === 'bounce' && out.bounceX === null) { out.bounceX = e.x; out.bounceT = w.time; } };
  while (!w.done && w.time < 4 && w.ball.x > -0.4) { // past the stumps nothing more can happen
    w.step();
    if (trace && w.tick % 3 === 0) out.path.push([w.ball.x, w.ball.y]);
    if (out.creaseY === null && w.ball.x <= FIELD.creaseX) { out.creaseY = w.ball.y; out.creaseT = w.time; }
  }
  out.hitsWicket = w.done?.result === 'bowled';
  return out;
}

// Where the ball first lands (or its height at the crease), ignoring everything but flight.
function flight(P, d, atCrease) {
  const dt = 1 / 120, B = P.ball; let { x, y, vx, vy } = d;
  for (let i = 0; i < 600; i++) {
    const k = B.drag * Math.hypot(vx, vy), m = B.magnus * d.spin + d.lift, ax = -k * vx - m * vy, ay = -k * vy + m * vx - P.gravity;
    vx += ax * dt; vy += ay * dt; const ny = y + vy * dt, nx = x + vx * dt;
    if (atCrease) { if (nx <= FIELD.creaseX) return ny; } else if (ny <= B.radius) return x + (nx - x) * (y - B.radius) / (y - ny);
    x = nx; y = ny; if (atCrease && y < -3) return y;
  }
  return x;
}

// Find the release angle that lands the ball on its length at its pace.
function aim(P, d, speed, target, atCrease) {
  let lo = -0.75, hi = 0.6; // radians below / above horizontal
  for (let i = 0; i < 20; i++) {
    const a = (lo + hi) / 2; d.vx = -speed * Math.cos(a); d.vy = speed * Math.sin(a);
    const got = flight(P, d, atCrease);
    if (atCrease ? got < target : got > target) lo = a; else hi = a;
  }
  return d;
}

export class Bowler {
  constructor(P, rng, opts = {}) { this.P = P; this.rng = rng; this.opts = opts; this.recent = []; }

  // opts: types (restrict), mph (fix), pitch (condition multipliers)
  next(score = 0, wantThreat = null, tries = 0) {
    const L = levelFor(this.opts.level ?? score), r = this.rng, pitch = this.opts.pitch || {}, w = { ...L.w };
    if (this.opts.types) for (const t in w) w[t] = this.opts.types.includes(t) ? 1 : 0;
    else for (const t of this.recent) w[t] *= 0.55;
    wantThreat ??= r.next() < L.threat; // decided first, so the mix follows the difficulty table
    const type = r.weighted(w); let fallback = null, match = false;
    for (let i = 0; i < C.attempts; i++) {
      const d = this.draw(type, L, pitch), p = preview(this.P, d), T = TYPES[type];
      if (p.creaseY === null || p.creaseT < C.minReaction || p.creaseY > C.maxCreaseHeight) continue;
      if (T.crease && (p.creaseY < T.crease[0] || p.creaseY > T.crease[1])) continue;
      if (T.full && p.bounceX > FIELD.creaseX) continue; // too slow to carry: that is not a full toss
      d.info = p; fallback = d;
      match = T.crease || T.always || this.opts.types || p.hitsWicket === wantThreat; if (match || i > 7) break;
    }
    if (!fallback || (!match && tries < 3)) return this.next(score, wantThreat, tries + 1); // this type cannot do it at this pace: bowl another
    this.recent = [type, ...this.recent].slice(0, 2);
    return Object.freeze(fallback);
  }

  draw(type, L, pitch) {
    const T = TYPES[type], r = this.rng, G = this.P.pitch;
    const mph = this.opts.mph ?? clamp(r.bell(T.mph[0], T.mph[1]) + L.pace, C.minMph, C.maxMph);
    const mid = T.length && (T.length[0] + T.length[1]) / 2, half = T.length && (T.length[1] - T.length[0]) / 2 * clamp(L.spread, 0.5, 1.2);
    const e = (T.e ? r.range(...T.e) : pitch.restitution ?? G.restitution) + r.bell(-1, 1) * L.bounce * 1.7 * (pitch.bounceVar ?? 1);
    const d = { type, mph: Math.round(mph), x: FIELD.releaseX, y: r.range(1.85, 2.35), vx: 0, vy: 0, lift: 0, seam: 0,
      spin: r.range(-6, 6), restitution: clamp(e, 0.45, 0.94), friction: T.mu ?? pitch.friction ?? G.friction };
    if (T.spin) d.spin = r.sign() * r.range(...T.spin) * Math.min(1.35, L.move) * (pitch.spin ?? 1);
    if (T.seam) d.seam = r.sign() * r.range(...T.seam) * Math.min(1.3, L.move) * (pitch.seam ?? 1);
    else if (pitch.seam) d.seam = r.bell(-0.05, 0.05) * pitch.seam;
    if (T.lift) d.lift = r.sign() * r.range(...T.lift) * Math.min(1.3, L.move);
    if (T.cutChance && r.next() < T.cutChance) d.spin = r.sign() * r.range(20, 60);
    const v = mph * C.mphToSim;
    return T.full ? aim(this.P, d, v, r.range(...T.full), true) : aim(this.P, d, v, r.range(mid - half, mid + half), false);
  }
}
