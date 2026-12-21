// The batter is drawn from the bat, never the other way round: hands are wherever the physical grip is, arms reach
// them by two-bone inverse kinematics, and shoulders, hips and feet follow.
import { PHYSICS } from '../config.js';

const add = (p, q, k = 1) => ({ x: p.x + q.x * k, y: p.y + q.y * k });
const mix = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });

// Middle joint of a two-bone limb from a to b; side picks which way it bends.
export function joint(a, b, l1, l2, side) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.min(Math.hypot(dx, dy) || 1e-6, (l1 + l2) * 0.999), D = Math.hypot(dx, dy) || 1e-6;
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k)) * side, ux = dx / D, uy = dy / D;
  return { x: a.x + ux * k - uy * h, y: a.y + uy * k + ux * h };
}

export class Batter {
  constructor() { this.front = 1.06; this.back = 0.6; }
  // grip and dir come from the bat; dt only eases the feet, which plant rather than slide
  pose(grip, dir, dt) {
    const G = PHYSICS.stance, dx = grip.x - G.x, dy = grip.y - G.y;
    const wantF = 1.08 + Math.max(-0.12, dx * 0.95), wantB = 0.6 + Math.min(0, dx * 0.5), k = 1 - Math.exp(-dt * 14);
    this.front += (wantF - this.front) * k; this.back += (wantB - this.back) * k;
    let hip = { x: 0.79 + dx * 0.55, y: 0.9 + Math.min(0, dy) * 0.45 - Math.abs(dx) * 0.12 };
    let neck = { x: hip.x + 0.13 + dx * 0.25, y: hip.y + 0.5 + dy * 0.1 };
    const top = add(grip, dir, -0.05), low = add(grip, dir, 0.09), reach = 0.57;
    const d = Math.hypot(top.x - neck.x, top.y - neck.y);
    if (d > reach) { const s = { x: (top.x - neck.x) * (1 - reach / d), y: (top.y - neck.y) * (1 - reach / d) }; neck = add(neck, s); hip = add(hip, s, 0.45); }
    const near = add(neck, { x: -0.04, y: -0.05 }), far = add(neck, { x: 0.05, y: -0.045 });
    const foot = x => ({ x, y: 0.06 }), F = foot(this.front), B = foot(this.back);
    return { hip, neck, near, far, top, low, F, B, head: add(neck, { x: 0.075, y: 0.175 }),
      nearElbow: joint(near, low, 0.31, 0.31, -1), farElbow: joint(far, top, 0.3, 0.3, -1),
      kneeF: joint(add(hip, { x: 0.05, y: 0 }), F, 0.45, 0.45, 1), kneeB: joint(add(hip, { x: -0.04, y: 0 }), B, 0.45, 0.45, 1) };
  }
  draw(c, p, L) {
    const limb = (a, b, ra, rb, col) => { // tapered capsule
      const t = Math.atan2(b.y - a.y, b.x - a.x), n = t + Math.PI / 2; c.fillStyle = col; c.beginPath();
      c.arc(a.x, a.y, ra, n, n + Math.PI); c.arc(b.x, b.y, rb, n + Math.PI, n + 2 * Math.PI); c.closePath(); c.fill();
    };
    const shoe = (f, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(f.x - 0.075, 0); c.lineTo(f.x + 0.15, 0); c.quadraticCurveTo(f.x + 0.16, 0.06, f.x + 0.07, 0.08); c.lineTo(f.x - 0.05, 0.1); c.quadraticCurveTo(f.x - 0.1, 0.06, f.x - 0.075, 0); c.fill(); };
    const pad = (k, f, col, line) => { // leg guard on the front of the shin
      const a = add(mix(k, f, -0.16), { x: 0.025, y: 0 }), b = add(mix(k, f, 0.93), { x: 0.02, y: 0 });
      limb(a, b, 0.092, 0.07, col); c.strokeStyle = line; c.lineWidth = 0.012; c.lineCap = 'round';
      for (const s of [0.12, 0.34, 0.56, 0.78]) { const m = mix(a, b, s); c.beginPath(); c.moveTo(m.x - 0.055, m.y + 0.004); c.lineTo(m.x + 0.06, m.y - 0.012); c.stroke(); }
    };
    const { hip, neck } = p;
    // far side
    limb(add(hip, { x: -0.04, y: 0 }), p.kneeB, 0.105, 0.078, L.white3); limb(p.kneeB, p.B, 0.075, 0.05, L.white3); shoe(p.B, L.shoe2); pad(p.kneeB, p.B, L.white2, L.line);
    limb(p.far, p.farElbow, 0.062, 0.05, L.white3); limb(p.farElbow, p.top, 0.045, 0.036, L.skin2);
    // near leg
    limb(add(hip, { x: 0.03, y: 0 }), p.kneeF, 0.115, 0.085, L.white2); limb(p.kneeF, p.F, 0.08, 0.052, L.white2); shoe(p.F, L.shoe); pad(p.kneeF, p.F, L.white, L.line);
    // torso
    const ang = Math.atan2(neck.y - hip.y, neck.x - hip.x), len = Math.hypot(neck.x - hip.x, neck.y - hip.y);
    c.save(); c.translate(hip.x, hip.y); c.rotate(ang);
    const shape = () => { c.beginPath(); c.moveTo(-0.07, 0.1); c.bezierCurveTo(len * 0.3, 0.12, len * 0.6, 0.17, len * 0.93, 0.115); c.quadraticCurveTo(len + 0.05, 0.05, len + 0.03, -0.03); c.quadraticCurveTo(len * 0.95, -0.13, len * 0.7, -0.135); c.bezierCurveTo(len * 0.4, -0.13, len * 0.2, -0.12, -0.07, -0.115); c.closePath(); };
    shape(); c.fillStyle = L.white; c.fill(); c.save(); c.clip(); c.fillStyle = L.white2; c.beginPath(); c.moveTo(-0.1, 0.2); c.lineTo(len + 0.1, 0.2); c.lineTo(len + 0.1, 0.09); c.bezierCurveTo(len * 0.6, 0.07, len * 0.3, 0.02, -0.1, 0.02); c.fill();
    c.fillStyle = L.trim; c.fillRect(len * 0.86, -0.2, 0.02, 0.4); c.restore();
    c.fillStyle = L.trim; c.fillRect(-0.035, -0.117, 0.03, 0.222); c.restore();
    // head: face, helmet shell, peak, grille
    const h = p.head; limb(neck, add(h, { x: -0.02, y: -0.06 }), 0.055, 0.05, L.skin2);
    c.fillStyle = L.skin; c.beginPath(); c.ellipse(h.x + 0.015, h.y - 0.01, 0.088, 0.105, 0, 0, 7); c.fill();
    c.fillStyle = L.helmet; c.beginPath(); c.moveTo(h.x + 0.1, h.y + 0.03); c.lineTo(h.x + 0.175, h.y + 0.022); c.lineTo(h.x + 0.172, h.y + 0.042); c.quadraticCurveTo(h.x + 0.11, h.y + 0.13, h.x, h.y + 0.135); c.bezierCurveTo(h.x - 0.13, h.y + 0.13, h.x - 0.14, h.y - 0.02, h.x - 0.105, h.y - 0.09); c.lineTo(h.x - 0.035, h.y - 0.085); c.quadraticCurveTo(h.x - 0.03, h.y + 0.01, h.x + 0.03, h.y + 0.03); c.closePath(); c.fill();
    c.fillStyle = L.helmet2; c.beginPath(); c.ellipse(h.x + 0.01, h.y + 0.085, 0.06, 0.022, -0.15, 0, 7); c.fill();
    c.strokeStyle = L.grille; c.lineWidth = 0.009; for (const q of [0, 1, 2]) { c.beginPath(); c.moveTo(h.x + 0.155 - q * 0.008, h.y + 0.02 - q * 0.036); c.lineTo(h.x - 0.035, h.y - 0.02 - q * 0.032); c.stroke(); }
    c.beginPath(); c.moveTo(h.x + 0.157, h.y + 0.025); c.lineTo(h.x + 0.115, h.y - 0.085); c.lineTo(h.x - 0.05, h.y - 0.085); c.stroke();
  }
  // Near arm and gloves go over the bat handle.
  drawHands(c, p, L, dir) {
    const limb = (a, b, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); };
    const n = { x: -dir.y, y: dir.x };
    limb(p.near, p.nearElbow, 0.125, L.white); limb(mix(p.near, p.nearElbow, 0.1), mix(p.near, p.nearElbow, 0.95), 0.03, L.white2);
    limb(p.nearElbow, mix(p.nearElbow, p.low, 0.9), 0.085, L.skin);
    for (const [g, col] of [[p.top, L.glove2], [p.low, L.glove]]) { limb(add(g, n, -0.028), add(g, n, 0.028), 0.092, col); limb(add(g, n, -0.02), add(g, n, 0.035), 0.012, L.line); }
  }
}
