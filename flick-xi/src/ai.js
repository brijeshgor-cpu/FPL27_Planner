// Flick XI AI: every candidate flick is played out on a copy of the world with the same physics the player uses.
// No cheating: same max power, same collision rules, same turn rules. Weaker levels see fewer options,
// judge positions more crudely and execute with more error (like a human's shaky aim).
import { cloneWorld, flick, runToRest, speedFor } from './physics.js';
import { analyseFlick, effectivePower } from './match.js';

export const LEVELS = [
  { name: 'Beginner', cand: 14, noiseA: 0.10, noiseP: 0.16, ev: 0, powers: [0.65, 0.95], targets: ['goal', 'rand'] },
  { name: 'Amateur', cand: 40, noiseA: 0.055, noiseP: 0.1, ev: 1, powers: [0.5, 0.75, 1], targets: ['goal', 'pass', 'def', 'gk', 'rand'] },
  { name: 'Professional', cand: 110, noiseA: 0.028, noiseP: 0.06, ev: 2, powers: [0.42, 0.62, 0.82, 1], targets: ['goal', 'post', 'bank', 'pass', 'def', 'gk', 'rand'] },
  { name: 'World Class', cand: 240, noiseA: 0.014, noiseP: 0.035, ev: 2, powers: [0.36, 0.5, 0.64, 0.78, 0.9, 1], targets: ['goal', 'post', 'bank', 'pass', 'def', 'gk', 'rand'], jitter: 1 },
  { name: 'Legendary', cand: 240, noiseA: 0.008, noiseP: 0.02, ev: 3, powers: [0.36, 0.5, 0.64, 0.78, 0.9, 1], targets: ['goal', 'post', 'bank', 'pass', 'def', 'gk', 'rand'], jitter: 1, look: { top: 5, opp: 30 } },
];

// Named strategies for balancing simulations (tests/sim.mjs).
export const STRATEGIES = {
  random: { name: 'Random', cand: 1, noiseA: 0, noiseP: 0, ev: 0, powers: [], targets: ['rand'] },
  direct: { name: 'Direct shooting', cand: 30, noiseA: 0.03, noiseP: 0.05, ev: 0, powers: [0.6, 0.8, 1], targets: ['goal', 'post'] },
  defensive: { name: 'Defensive', cand: 60, noiseA: 0.03, noiseP: 0.05, ev: 2, powers: [0.5, 0.75, 1], targets: ['goal', 'def', 'gk'], w: { danger: 420, chance: 30 } },
  passing: { name: 'Passing', cand: 60, noiseA: 0.03, noiseP: 0.05, ev: 2, powers: [0.45, 0.65, 0.85], targets: ['goal', 'pass'], w: { pass: 90 } },
  rebound: { name: 'Rebounds', cand: 60, noiseA: 0.03, noiseP: 0.05, ev: 1, powers: [0.7, 0.85, 1], targets: ['bank', 'def'] },
  advanced: { ...LEVELS[2], name: 'Advanced tactical' },
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const gauss = r => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

function candidates(s, team, L, R) {
  const w = s.w, f = w.fmt, ball = w.ball, rb = ball.r, out = [];
  const attY = team === 0 ? 0 : w.H, ownY = w.H - attY;
  const mine = w.bodies.filter(b => b.team === team);
  const T = new Set(L.targets);
  const aimAt = (p, tx, ty, tag, powers) => {
    const ux = tx - ball.x, uy = ty - ball.y, ul = Math.hypot(ux, uy) || 1;
    const gx = ball.x - ux / ul * (rb + p.r), gy = ball.y - uy / ul * (rb + p.r);
    const ax = gx - p.x, ay = gy - p.y, al = Math.hypot(ax, ay) || 1;
    if ((ax * ux + ay * uy) / (al * ul) < 0.3) return;      // cut too thin to control
    const ang = Math.atan2(ay, ax);
    for (const pw of powers) out.push({ id: p.id, angle: ang, power: pw, tag });
  };
  for (const p of mine) {
    if (T.has('goal')) aimAt(p, w.W / 2, attY, 'shot', L.powers);
    if (T.has('post')) { aimAt(p, w.gx0 + rb * 1.6, attY, 'shot', L.powers); aimAt(p, w.gx1 - rb * 1.6, attY, 'shot', L.powers); }
    if (T.has('bank')) {
      aimAt(p, 2 * rb - w.W / 2, attY, 'bank', L.powers.slice(-3));
      aimAt(p, 2 * (w.W - rb) - w.W / 2, attY, 'bank', L.powers.slice(-3));
    }
    if (T.has('pass')) for (const m of mine) if (m !== p && m.role !== 'GK') {
      const fwd = team === 0 ? -1 : 1;
      aimAt(p, m.x, m.y + fwd * m.r * 1.5, 'pass', [0.35, 0.5, 0.65]);
    }
    if (T.has('def') && p.role !== 'GK') {
      // block the line from ball to our goal
      const k = 0.38, bx = ball.x + (w.W / 2 - ball.x) * k, by = ball.y + (ownY - ball.y) * k;
      const d = Math.hypot(bx - p.x, by - p.y);
      if (d > p.r) {
        const v = speedFor(d, p.k, p.mu), pe = Math.min(1, v / p.vmax);
        out.push({ id: p.id, angle: Math.atan2(by - p.y, bx - p.x), power: Math.pow(pe, 1 / (p.curve || 1)), tag: 'block' });
      }
    }
    if (T.has('gk') && p.role === 'GK') {
      const gx = Math.max(w.gx0 + p.r * 0.6, Math.min(w.gx1 - p.r * 0.6, w.W / 2 + (ball.x - w.W / 2) * 0.35));
      const gy = team === 0 ? w.H - p.r - 4 : p.r + 4;
      const d = Math.hypot(gx - p.x, gy - p.y);
      if (d > 8) {
        const v = speedFor(d, p.k, p.mu), pe = Math.min(1, v / p.vmax);
        out.push({ id: p.id, angle: Math.atan2(gy - p.y, gx - p.x), power: Math.pow(pe, 1 / (p.curve || 1)), tag: 'keeper' });
      }
    }
  }
  if (L.jitter) {
    const base = out.filter(c => c.tag === 'shot' || c.tag === 'bank');
    for (const c of base) for (const da of [-0.035, 0.035]) out.push({ ...c, angle: c.angle + da, tag: c.tag });
  }
  // shuffle deterministically, keep the budget, then top up with random flicks
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  const keep = out.slice(0, T.has('rand') ? Math.max(0, L.cand - 4) : L.cand);
  if (T.has('rand')) while (keep.length < L.cand) {
    const p = mine[Math.floor(R() * mine.length)];
    keep.push({ id: p.id, angle: R() * Math.PI * 2, power: 0.3 + R() * 0.7, tag: 'random' });
  }
  return keep;
}

// One team's chance of scoring from the current position with a single flick (0..1), from geometry.
export function threat(w, team) {
  const ball = w.ball, rb = ball.r, attY = team === 0 ? 0 : w.H;
  const aims = [w.W / 2, w.gx0 + w.fmt.goalW * 0.22, w.gx1 - w.fmt.goalW * 0.22];
  let best = 0;
  for (const ax of aims) {
    const ux = ax - ball.x, uy = attY - ball.y, D = Math.hypot(ux, uy) || 1;
    let block = 1;
    for (const b of w.bodies) if (b.team !== -1 && segDist(ball.x, ball.y, ax, attY, b.x, b.y) < b.r + rb * 0.8) block *= 0.18;
    if (block < 0.01) continue;
    const dist = Math.exp(-D / (0.55 * w.H));
    for (const p of w.bodies) {
      if (p.team !== team) continue;
      const gx = ball.x - ux / D * (rb + p.r), gy = ball.y - uy / D * (rb + p.r);
      const axv = gx - p.x, ayv = gy - p.y, al = Math.hypot(axv, ayv) || 1;
      const cos = (axv * ux + ayv * uy) / (al * D);
      if (cos < 0.35) continue;
      let clear = 1;
      for (const b of w.bodies) if (b !== p && b.team !== -1 && segDist(p.x, p.y, gx, gy, b.x, b.y) < b.r + p.r * 0.9) clear *= 0.2;
      const acc = Math.exp(-al / (0.9 * w.H));
      best = Math.max(best, block * clear * dist * cos * cos * acc);
    }
  }
  return best;
}

function segDist(x1, y1, x2, y2, px, py) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / l2; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function evaluate(w, team, L, out, bonusNext) {
  if (w.goal >= 0) return w.goal === team ? 1000 : -1000;
  const ball = w.ball, ownY = team === 0 ? w.H : 0;
  const prog = Math.abs(ownY - ball.y) / w.H;
  let v = 30 * prog;
  if (L.ev === 0) return v + (out.touched ? 3 : 0);
  const W8 = { danger: 230, chance: 50, pass: 0, ...(L.w || {}) };
  const danger = threat(w, 1 - team), chance = threat(w, team);
  if (bonusNext) v += 260 * chance - 40 * danger + W8.pass * 0 + 20;
  else v += -W8.danger * danger + W8.chance * chance;
  if (out.pass) v += W8.pass;
  if (out.intercept) v -= 20;
  if (L.ev >= 2) {
    const gk = w.bodies.find(b => b.team === team && b.role === 'GK');
    if (gk) {
      const ix = Math.max(w.gx0, Math.min(w.gx1, w.W / 2 + (ball.x - w.W / 2) * 0.35));
      const iy = team === 0 ? w.H - gk.r : gk.r;
      v -= 0.04 * Math.hypot(gk.x - ix, gk.y - iy);
    }
    // a loose ball in our third with no piece of ours nearer than theirs is a risk the geometry may miss
    const near = nearest(w, ball.x, ball.y);
    if (near && near.team !== team && prog < 0.35) v -= 25;
  }
  return v;
}

function nearest(w, x, y) {
  let best = null, bd = Infinity;
  for (const b of w.bodies) if (b.team !== -1) { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; } }
  return best;
}

function playOut(w, c, team) {
  const cw = cloneWorld(w);
  const body = cw.bodies[c.id];
  flick(cw, c.id, c.angle, effectivePower(body, c.power), c.spin || 0);
  runToRest(cw, true);
  return { cw, out: analyseFlick(cw, team) };
}

// Generator: yields between candidates so the browser can stay responsive.
export function* think(s, levelOrStrategy, seed = 1) {
  const L = typeof levelOrStrategy === 'number' ? LEVELS[levelOrStrategy] : levelOrStrategy;
  const R = rng(seed);
  const team = s.turn, w = s.w, tactical = s.opts.rules === 'tactical';
  const cands = candidates(s, team, L, R);
  const canBonus = tactical && !s.seqBonusUsed && s.turnFlicks === 1;
  let scored = [];
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    const { cw, out } = playOut(w, c, team);
    const bonusNext = (canBonus && out.pass) || s.turnFlicks > 1;
    c.v = evaluate(cw, team, L, out, bonusNext) + (L.ev === 0 ? R() * 4 : 0);
    c.world = cw; c.bonusNext = bonusNext;
    scored.push(c);
    if (i % 6 === 5) yield i / cands.length;
  }
  scored.sort((a, b) => b.v - a.v);
  if (L.look && scored.length) {
    const oppL = { ...LEVELS[2], cand: L.look.opp, jitter: 0 };
    for (const c of scored.slice(0, L.look.top)) {
      if (c.v >= 900 || c.bonusNext) continue;
      const sim = { ...s, w: c.world, turn: 1 - team, seqBonusUsed: true, turnFlicks: 1 };
      const oc = candidates(sim, 1 - team, oppL, R);
      let best = -Infinity;
      for (const o of oc) {
        const { cw, out } = playOut(c.world, o, 1 - team);
        best = Math.max(best, evaluate(cw, 1 - team, oppL, out, false));
        if (best >= 900) break;
      }
      c.v = 0.4 * c.v - 0.6 * (best === -Infinity ? 0 : best);
      yield 1;
    }
    scored.sort((a, b) => b.v - a.v);
  }
  const pick = scored[0] || { id: w.bodies.find(b => b.team === team).id, angle: 0, power: 0.5 };
  // execution error: a human-like wobble on aim and power
  const angle = pick.angle + gauss(R) * L.noiseA;
  const power = Math.max(0.05, Math.min(1, pick.power * (1 + gauss(R) * L.noiseP)));
  return { id: pick.id, angle, power, spin: 0, tag: pick.tag, v: pick.v, considered: scored.length };
}

export function chooseSync(s, L, seed) {
  const g = think(s, L, seed); let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

export function chooseAsync(s, L, seed, onProgress) {
  return new Promise(res => {
    const g = think(s, L, seed);
    const pump = () => {
      const t0 = performance.now(); let r;
      do { r = g.next(); } while (!r.done && performance.now() - t0 < 14);
      if (r.done) res(r.value); else { onProgress && onProgress(r.value); setTimeout(pump, 0); }
    };
    setTimeout(pump, 0);
  });
}
