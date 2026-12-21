// Flick XI physics: deterministic circular-body engine with fixed timestep and substeps.
// No randomness, no frame-rate dependence: the same flick from the same position gives the same result.
import { MAT } from './config.js';

export const STEP = 1 / 120;   // fixed step (s)
export const SUB = 4;          // substeps per step (continuous enough: max travel per substep < smallest radius)
const MAX_SIM = 9;             // seconds before a hard stop (friction normally stops everything in 1-3 s)

export function makeWorld(fmt) {
  const gx0 = (fmt.W - fmt.goalW) / 2, gx1 = gx0 + fmt.goalW;
  return {
    fmt, W: fmt.W, H: fmt.H, gx0, gx1,
    posts: [[gx0, 0], [gx1, 0], [gx0, fmt.H], [gx1, fmt.H]],
    bodies: [], ball: null, t: 0, goal: -1, events: [], moving: false,
  };
}

// team: 0 home (bottom, attacks y=0), 1 away (top, attacks y=H), -1 ball
export function addBody(w, b) {
  const body = {
    id: w.bodies.length, x: b.x, y: b.y, vx: 0, vy: 0, r: b.r, m: b.m,
    k: b.k, mu: b.mu, team: b.team, role: b.role || 'BALL', n: b.n || 0,
    vmax: b.vmax || 0, curve: b.curve || 1, spin: 0, curl: 0, rot: 0,
  };
  w.bodies.push(body);
  if (b.team === -1) w.ball = body;
  return body;
}

export function cloneWorld(w) {
  const c = { ...w, bodies: w.bodies.map(b => ({ ...b })), events: [] };
  c.ball = c.bodies[w.ball.id];
  return c;
}

export function snapshot(w) { return w.bodies.map(b => [b.x, b.y]); }
export function restore(w, s) { w.bodies.forEach((b, i) => { b.x = s[i][0]; b.y = s[i][1]; b.vx = b.vy = 0; b.curl = 0; }); }

export function flick(w, id, angle, power, spin = 0) {
  const b = w.bodies[id];
  const p = Math.max(0, Math.min(1, power));
  const v = b.vmax * p;
  b.vx = Math.cos(angle) * v; b.vy = Math.sin(angle) * v;
  b.spin = Math.max(-1, Math.min(1, spin));
  w.t = 0; w.goal = -1; w.events = []; w.moving = true; w.flicked = id;
  w.ballStart = [w.ball.x, w.ball.y];
}

export function atRest(w) {
  for (const b of w.bodies) if (b.vx !== 0 || b.vy !== 0) return false;
  return true;
}

// Advance one fixed step. Returns true while anything is moving.
export function step(w) {
  const h = STEP / SUB;
  for (let s = 0; s < SUB; s++) {
    integrate(w, h);
    collide(w);
    walls(w);
    if (w.goal < 0) checkGoal(w);
  }
  w.t += STEP;
  if (w.t > MAX_SIM) for (const b of w.bodies) { b.vx = b.vy = 0; }
  w.moving = !atRest(w);
  return w.moving;
}

// Run to rest (AI and tests). stopOnGoal ends early once a goal is scored.
export function runToRest(w, stopOnGoal = true) {
  let n = 0;
  while (step(w)) {
    if (stopOnGoal && w.goal >= 0) break;
    if (++n > MAX_SIM / STEP + 5) break;
  }
  return w;
}

function integrate(w, h) {
  for (const b of w.bodies) {
    if (b.vx === 0 && b.vy === 0) continue;
    // Ball curl from controlled spin: small lateral push proportional to speed, decays quickly.
    if (b.curl) {
      const sp = Math.hypot(b.vx, b.vy);
      const a = b.curl * 0.9 * sp * h, ux = -b.vy / (sp || 1), uy = b.vx / (sp || 1);
      b.vx += ux * a; b.vy += uy * a;
      b.curl *= Math.exp(-1.6 * h);
      if (Math.abs(b.curl) < 0.01) b.curl = 0;
    }
    b.x += b.vx * h; b.y += b.vy * h;
    if (b.team === -1) b.rot += Math.hypot(b.vx, b.vy) * h / b.r;
    const sp = Math.hypot(b.vx, b.vy);
    const dec = (b.k * sp + b.mu) * h;
    if (dec >= sp || sp < MAT.stopV) { b.vx = 0; b.vy = 0; }
    else { const f = (sp - dec) / sp; b.vx *= f; b.vy *= f; }
  }
}

function collide(w) {
  const B = w.bodies, n = B.length;
  for (let i = 0; i < n; i++) {
    const a = B[i];
    for (let j = i + 1; j < n; j++) {
      const b = B[j];
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d;
      const ia = 1 / a.m, ib = 1 / b.m, sum = ia + ib;
      // positional correction (no overlap left behind)
      const ov = rr - d;
      a.x -= nx * ov * ia / sum; a.y -= ny * ov * ia / sum;
      b.x += nx * ov * ib / sum; b.y += ny * ov * ib / sum;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn >= 0) continue;
      const isBall = a.team === -1 || b.team === -1;
      const e = isBall ? MAT.eDiscBall : MAT.eDiscDisc;
      const jn = -(1 + e) * vn / sum;
      a.vx -= jn * nx * ia; a.vy -= jn * ny * ia;
      b.vx += jn * nx * ib; b.vy += jn * ny * ib;
      if (isBall) {
        const disc = a.team === -1 ? b : a, ball = a.team === -1 ? a : b;
        capBall(ball);
        if (disc.spin) { ball.curl = disc.spin * 0.6; disc.spin = 0; }
        w.events.push({ type: 'touch', t: w.t, id: disc.id, team: disc.team, x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy, imp: -vn });
      } else {
        w.events.push({ type: 'hit', t: w.t, a: a.id, b: b.id, imp: -vn });
      }
    }
  }
  // goalposts: static circles
  for (const b of B) {
    for (const p of w.posts) {
      const dx = b.x - p[0], dy = b.y - p[1], rr = b.r + w.fmt.postR;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1e-6, nx = dx / d, ny = dy / d;
      b.x = p[0] + nx * rr; b.y = p[1] + ny * rr;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= (1 + MAT.ePost) * vn * nx; b.vy -= (1 + MAT.ePost) * vn * ny;
        w.events.push({ type: 'post', t: w.t, id: b.id, imp: -vn });
      }
    }
  }
}

function bounce(w, b, axis, pos, e, kind) {
  const v = axis === 'x' ? b.vx : b.vy;
  if (axis === 'x') { b.x = pos; b.vx = -v * e; b.vy *= 0.97; } else { b.y = pos; b.vy = -v * e; b.vx *= 0.97; }
  if (Math.abs(v) > 30) w.events.push({ type: kind, t: w.t, id: b.id, team: b.team, imp: Math.abs(v), x: b.x, y: b.y, vx: b.vx, vy: b.vy });
}

function walls(w) {
  const { W, H, gx0, gx1 } = w, gd = w.fmt.goalD;
  for (const b of w.bodies) {
    const r = b.r;
    if (b.team !== -1) {
      // Discs never enter the goals: the whole rectangle is a wall for them.
      if (b.x < r && b.vx <= 0) bounce(w, b, 'x', r, MAT.eWallDisc, 'dwall'); else if (b.x < r) b.x = r;
      if (b.x > W - r && b.vx >= 0) bounce(w, b, 'x', W - r, MAT.eWallDisc, 'dwall'); else if (b.x > W - r) b.x = W - r;
      if (b.y < r && b.vy <= 0) bounce(w, b, 'y', r, MAT.eWallDisc, 'dwall'); else if (b.y < r) b.y = r;
      if (b.y > H - r && b.vy >= 0) bounce(w, b, 'y', H - r, MAT.eWallDisc, 'dwall'); else if (b.y > H - r) b.y = H - r;
      continue;
    }
    const inMouth = b.x > gx0 && b.x < gx1;
    if (b.y >= 0 && b.y <= H) {
      if (b.x < r && b.vx <= 0) bounce(w, b, 'x', r, MAT.eWallBall, 'wall'); else if (b.x < r) b.x = r;
      if (b.x > W - r && b.vx >= 0) bounce(w, b, 'x', W - r, MAT.eWallBall, 'wall'); else if (b.x > W - r) b.x = W - r;
      if (!inMouth) {
        if (b.y < r) { if (b.vy < 0) bounce(w, b, 'y', r, MAT.eWallBall, 'wall'); else b.y = r; }
        if (b.y > H - r) { if (b.vy > 0) bounce(w, b, 'y', H - r, MAT.eWallBall, 'wall'); else b.y = H - r; }
      }
    }
    // inside a goal: net sides (only once clear of the posts) and back of the net
    if (b.y < -r || b.y > H + r) {
      if (b.x < gx0 + r) { if (b.vx < 0) bounce(w, b, 'x', gx0 + r, MAT.eNet, 'net'); else b.x = gx0 + r; }
      if (b.x > gx1 - r) { if (b.vx > 0) bounce(w, b, 'x', gx1 - r, MAT.eNet, 'net'); else b.x = gx1 - r; }
    }
    if (b.y < -gd + r) { if (b.vy < 0) bounce(w, b, 'y', -gd + r, MAT.eNet, 'net'); else b.y = -gd + r; }
    if (b.y > H + gd - r) { if (b.vy > 0) bounce(w, b, 'y', H + gd - r, MAT.eNet, 'net'); else b.y = H + gd - r; }
  }
}

function capBall(b) {
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > MAT.maxBallV) { b.vx *= MAT.maxBallV / sp; b.vy *= MAT.maxBallV / sp; }
}

// A goal counts only once the whole ball is over the line.
// goal = team credited: 0 if the ball is in the top goal (home attacks up), 1 if in the bottom goal.
function checkGoal(w) {
  const b = w.ball;
  if (b.y + b.r < 0) { w.goal = 0; w.events.push({ type: 'goal', t: w.t, team: 0 }); }
  else if (b.y - b.r > w.H) { w.goal = 1; w.events.push({ type: 'goal', t: w.t, team: 1 }); }
}

// Distance a lone body travels from launch speed v0 under this friction model (continuous approximation).
export function travel(v0, k, mu) {
  if (v0 <= 0) return 0;
  const T = Math.log(1 + k * v0 / mu) / k;
  return (v0 + mu / k) / k * (1 - Math.exp(-k * T)) - mu * T / k;
}
export function speedFor(dist, k, mu) {
  let lo = 0, hi = 5000;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (travel(m, k, mu) < dist) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// Ray cast for the limited aiming preview: first body hit by a disc moving from (x,y) along angle.
export function firstContact(w, id, angle, maxDist) {
  const s = w.bodies[id], dx = Math.cos(angle), dy = Math.sin(angle);
  let best = maxDist, hit = null;
  for (const b of w.bodies) {
    if (b.id === id) continue;
    const rr = s.r + b.r, ox = b.x - s.x, oy = b.y - s.y;
    const t = ox * dx + oy * dy;
    if (t <= 0) continue;
    const d2 = ox * ox + oy * oy - t * t;
    if (d2 > rr * rr) continue;
    const tt = t - Math.sqrt(rr * rr - d2);
    if (tt < best && tt >= 0) { best = tt; hit = b; }
  }
  // walls
  const r = s.r;
  const tx = dx > 0 ? (w.W - r - s.x) / dx : dx < 0 ? (r - s.x) / dx : Infinity;
  const ty = dy > 0 ? (w.H - r - s.y) / dy : dy < 0 ? (r - s.y) / dy : Infinity;
  const tw = Math.min(tx, ty);
  if (tw < best) { best = Math.max(0, tw); hit = 'wall'; }
  return { dist: best, hit, x: s.x + dx * best, y: s.y + dy * best };
}
