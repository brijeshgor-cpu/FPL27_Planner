// Three stumps hinged in the turf and two bails resting on top. The wicket is broken when a bail leaves its groove.
import { sweepSegment, solveImpulse, closest } from './collide.js';

export class Wicket {
  constructor(P) { this.P = P; this.reset(); }
  reset() {
    const W = this.P.wicket;
    this.stumps = [-1, 0, 1].map(i => ({ x: W.x + i * W.spacing, a: 0, w: 0, loose: false }));
    this.bails = [-0.5, 0.5].map(i => ({ x: W.x + i * W.spacing, y: W.height + W.bailLift, a: 0, vx: 0, vy: 0, w: 0, off: false }));
    this.broken = false;
  }
  top(s) { const h = this.P.wicket.height; return { x: s.x + Math.sin(s.a) * h, y: Math.cos(s.a) * h }; }
  sweep(b, dt, slop, take) {
    const W = this.P.wicket;
    this.stumps.forEach((s, i) => { if (Math.abs(s.a) > 1.2) return; const t = this.top(s); take(sweepSegment(b, s.x, 0, t.x, t.y, W.stumpRadius, dt, slop), 'stump', i); });
    this.bails.forEach((l, i) => { if (!l.off) take(sweepSegment(b, l.x - W.spacing / 2, l.y, l.x + W.spacing / 2, l.y, W.bailRadius, dt, slop), 'bail', i); });
  }
  hit(b, hit) {
    const W = this.P.wicket, vb = { x: b.vx + b.w * b.r * hit.ny, y: b.vy - b.w * b.r * hit.nx };
    let j, speed;
    if (hit.kind === 'stump') {
      const s = this.stumps[hit.extra], I = W.stumpMass * W.height ** 2 / 3, rx = hit.x - s.x, ry = hit.y;
      // hinged at the turf: treat it as a body turning about its foot (positive a leans towards +x)
      const vs = { x: s.w * ry, y: -s.w * rx }, vrel = { x: vb.x - vs.x, y: vb.y - vs.y };
      speed = -(vrel.x * hit.nx + vrel.y * hit.ny);
      j = solveImpulse(b, { m: 1e9, I, x: s.x, y: 0 }, hit, vrel, W.restitution, W.friction);
      s.w -= (ry * j.jx - rx * j.jy) / I;
    } else {
      const l = this.bails[hit.extra], vrel = vb; speed = -(vrel.x * hit.nx + vrel.y * hit.ny);
      j = solveImpulse(b, { m: W.bailMass, I: W.bailMass * W.spacing ** 2 / 12 + 1e-5, x: l.x, y: l.y }, hit, vrel, 0.3, W.friction);
      const vx = -j.jx / W.bailMass, vy = -j.jy / W.bailMass;
      if (Math.hypot(vx, vy) > W.bailDislodge) this.lift(l, vx * 0.6, Math.abs(vy) * 0.6 + 0.6);
      else j = solveImpulse(b, null, hit, vrel, 0.3, W.friction); // still in its groove: as solid as the stumps under it
    }
    b.vx += j.jx / b.m; b.vy += j.jy / b.m; b.w += b.r * (hit.ny * j.jx - hit.nx * j.jy) / b.I;
    return { speed };
  }
  lift(l, vx, vy) { if (l.off) return; l.off = true; l.vx = vx; l.vy = vy; l.w = -vx * 9 + 3; this.broken = true; }
  step(dt, g) {
    const W = this.P.wicket, I = W.stumpMass * W.height ** 2 / 3;
    this.stumps.forEach((s, i) => {
      if (!s.a && !s.w) return;
      if (Math.abs(s.a) > W.looseAngle) s.loose = true;
      const grip = s.loose ? 0 : -W.groundStiffness * s.a;
      s.w += ((grip + W.stumpMass * g * W.height / 2 * Math.sin(s.a) - W.groundDamping * s.w) / I) * dt;
      s.a += s.w * dt;
      if (Math.abs(s.a) > 1.52) { s.a = Math.sign(s.a) * 1.52; s.w *= -0.25; if (Math.abs(s.w) < 0.4) s.w = 0; }
      const v = Math.abs(s.w * W.height);
      if (v > W.bailDislodge && Math.abs(s.a) > 0.01) this.bails.forEach((l, k) => { if (k === i || k === i - 1) this.lift(l, s.w * W.height * 0.45, 0.9 + v * 0.22); });
      // a stump leaning into its neighbour pushes it
      const n = this.stumps[i + Math.sign(s.a)];
      if (n && Math.abs(s.a - n.a) * W.height > W.spacing - 2 * W.stumpRadius && Math.sign(s.w - n.w) === Math.sign(s.a)) { const m = (s.w + n.w) / 2; s.w = m; n.w = m; n.a = n.a || 1e-4 * Math.sign(s.a); }
    });
    for (const l of this.bails) {
      if (!l.off) continue;
      l.vy -= g * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.a += l.w * dt;
      if (l.y < W.bailRadius) { l.y = W.bailRadius; l.vy *= -0.3; l.vx *= 0.6; l.w *= 0.4; if (Math.abs(l.vy) < 0.2) { l.vy = 0; l.vx = 0; l.w = 0; } }
    }
  }
  state() { return [...this.stumps.map(s => s.a), ...this.bails.flatMap(l => [l.x, l.y, l.a])]; }
}
export { closest };
