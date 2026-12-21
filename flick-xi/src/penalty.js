// Flick XI penalty shootout. Fair for humans and AI: the keeper commits a dive first, hidden, then the
// shooter flicks, and both move at the same instant in the real physics. Neither side ever sees the other's choice.
import { FORMATS, MAT } from './config.js';
import { buildWorld, effectivePower } from './match.js';
import { flick, step, cloneWorld, runToRest } from './physics.js';
import { rng } from './ai.js';

export const KEEPER_MAX = 0.55;           // keeper's dive power cap (input 0..1 is scaled to this)
export const KEEPER_CONE = 0.6;           // radians: the dive must stay within ~34° of the goal line

export function createShootout(o) {
  const s = {
    kind: 'pens', opts: { size: 5, rules: 'arcade', names: ['Home', 'Away'], colours: ['#D65B54', '#6EA6DB'], controllers: ['human', 'ai'], difficulty: 2, ...o },
    kicks: [[], []], shooter: o.first || 0, phase: 'keeper', dive: null, over: false, result: null, msg: '', round: 0,
  };
  s.fmt = FORMATS[s.opts.size];
  setupKick(s);
  return s;
}

// The shooting team attacks the goal it normally attacks: team 0 shoots up, team 1 shoots down.
export function setupKick(s) {
  const f = s.fmt, sh = s.shooter, up = sh === 0;
  const spotY = up ? f.penH * f.penSpot / f.H : 1 - f.penH * f.penSpot / f.H;
  const off = (f.discR * 2.4 + f.ballR) / f.H;      // a short run-up behind the ball
  s.opts.layout = {
    pieces: [
      { team: sh, role: 'STR', n: 9, x: 0.5, y: up ? spotY + off : spotY - off },
      { team: 1 - sh, role: 'GK', n: 1, x: 0.5, y: up ? (f.discR + 3) / f.H : 1 - (f.discR + 3) / f.H },
    ],
    ball: [0.5, spotY],
  };
  s.w = buildWorld({ ...s.opts, rules: 'arcade' }, [], null);
  s.shooterId = s.w.bodies.find(b => b.team === sh).id;
  s.keeperId = s.w.bodies.find(b => b.team === 1 - sh).id;
  s.phase = 'keeper'; s.dive = null; s.turn = 1 - sh;
}

export const actorTeam = s => s.phase === 'keeper' ? 1 - s.shooter : s.shooter;
export const allowedPiece = s => s.phase === 'keeper' ? s.keeperId : s.shooterId;

// Clamp a dive to the cone along the goal line.
export function clampDive(s, angle) {
  const a = ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const dl = Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI));   // distance from "left" (pi)
  const dr = Math.atan2(Math.sin(a), Math.cos(a));                       // distance from "right" (0)
  if (Math.abs(dr) <= Math.abs(dl)) return Math.max(-KEEPER_CONE, Math.min(KEEPER_CONE, dr));
  return Math.PI + Math.max(-KEEPER_CONE, Math.min(KEEPER_CONE, dl));
}

export function setDive(s, angle, power) {
  if (s.phase !== 'keeper') return false;
  s.dive = { angle: clampDive(s, angle), power: Math.max(0, Math.min(1, power)) * KEEPER_MAX };
  s.phase = 'shoot'; s.turn = s.shooter;
  return true;
}

export function shoot(s, angle, power) {
  if (s.phase !== 'shoot') return false;
  const b = s.w.bodies[s.shooterId];
  flick(s.w, s.shooterId, angle, effectivePower(b, power), 0);
  const k = s.w.bodies[s.keeperId], d = s.dive || { angle: 0, power: 0 };
  k.vx = Math.cos(d.angle) * k.vmax * d.power; k.vy = Math.sin(d.angle) * k.vmax * d.power;
  s.phase = 'sim'; s.shotPower = power;
  return true;
}

export function simStep(s) {
  if (s.phase !== 'sim') return true;
  const moving = step(s.w);
  if (s.w.goal >= 0) { s.goalT = s.goalT ?? s.w.t; return !moving || s.w.t - s.goalT > 0.6; }
  return !moving;
}

export function resolveKick(s) {
  const scored = s.w.goal === s.shooter;
  s.goalT = null;
  s.kicks[s.shooter].push(scored);
  s.msg = scored ? 'Scored' : (s.w.events.some(e => e.type === 'hit' || (e.type === 'touch' && e.team !== s.shooter)) ? 'Saved' : 'Missed');
  const [a, b] = s.kicks.map(k => k.filter(Boolean).length), na = s.kicks[0].length, nb = s.kicks[1].length;
  const first = s.opts.first || 0;
  let done = false;
  if (na <= 5 && nb <= 5) {
    // decided early: one side can't catch up with the kicks left
    const leftA = 5 - na, leftB = 5 - nb;
    if (a > b + leftB || b > a + leftA) done = true;
    if (na === 5 && nb === 5 && a !== b) done = true;
  } else if (na === nb && a !== b) done = true;   // sudden death: after equal kicks
  if (done) { s.over = true; s.phase = 'over'; s.result = { winner: a > b ? 0 : 1, score: [a, b] }; return; }
  s.shooter = s.shooter === first ? 1 - first : first;
  if (s.shooter === first) s.round++;
  setupKick(s);
}

export const tally = s => s.kicks.map(k => k.filter(Boolean).length);

// AI as keeper: picks a side without knowing the shot (it hasn't been chosen yet).
export function aiDive(s, seed) {
  const R = rng(seed), r = R();
  const side = r < 0.42 ? 0 : r < 0.84 ? Math.PI : null;
  if (side === null) return { angle: 0, power: 0 };
  return { angle: side + (R() - 0.5) * 0.4, power: 0.5 + R() * 0.4 };   // medium dives: a full-power dive flies past the post
}

// AI as shooter: aims at a chosen spot in the goal with level-dependent error. It never reads s.dive.
export function aiShot(s, level, seed) {
  const R = rng(seed), w = s.w, ball = w.ball, p = w.bodies[s.shooterId], f = s.fmt;
  const noise = [0.09, 0.06, 0.035, 0.02, 0.012][level] ?? 0.035;
  const goalY = s.shooter === 0 ? -10 : f.H + 10;
  const spread = (f.goalW / 2 - f.ballR * 1.6);
  const tx = f.W / 2 + (R() < 0.5 ? -1 : 1) * spread * (0.7 + 0.3 * R());   // go for a side
  const angle = aimFor(p, ball, tx, goalY) + (R() + R() + R() - 1.5) * noise;
  return { angle, power: 0.78 + R() * 0.22 };
}

// Which flick angle sends the ball towards (tx, ty)? Solve from the contact geometry: a disc moving along d
// first touches the ball where the ray meets the circle of radius (r + rb); the ball leaves along that normal.
export function aimFor(p, ball, tx, ty) {
  const R = p.r + ball.r, base = Math.atan2(ball.y - p.y, ball.x - p.x);
  const want = Math.atan2(ty - ball.y, tx - ball.x);
  let best = base, be = Infinity;
  for (let i = -120; i <= 120; i++) {
    const a = base + i * 0.005, dx = Math.cos(a), dy = Math.sin(a);
    const ox = ball.x - p.x, oy = ball.y - p.y, t = ox * dx + oy * dy, d2 = ox * ox + oy * oy - t * t;
    if (d2 > R * R) continue;
    const tc = t - Math.sqrt(R * R - d2), cx = p.x + dx * tc, cy = p.y + dy * tc;
    const n = Math.atan2(ball.y - cy, ball.x - cx), e = Math.abs(Math.atan2(Math.sin(n - want), Math.cos(n - want)));
    if (e < be) { be = e; best = a; }
  }
  return best;
}

// For tests and balancing: score rate of a shot against a dive, decided by the physics only.
export function trial(s, dive, shot) {
  const c = { ...s, w: cloneWorld(s.w), kicks: s.kicks.map(k => k.slice()) };
  setDive(c, dive.angle, dive.power);
  shoot(c, shot.angle, shot.power);
  runToRest(c.w, true);
  return c.w.goal === s.shooter;
}
