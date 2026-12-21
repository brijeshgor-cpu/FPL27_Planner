// The bat: a free rigid body held by two capped actuators (the hands). Nothing sets its pose directly.
// Angle 0 = toe straight down, positive = toe towards the bowler (+x). dir(angle) points from grip to toe.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const wristDir = a => ({ x: Math.sin(a), y: -Math.cos(a) });

export class Bat {
  constructor(P) { this.P = P; this.reset(); }
  reset() {
    const s = this.P.stance;
    this.a = 0; this.w = 0; // angle, angular velocity
    const d = wristDir(this.a), c = this.P.bat.com;
    this.x = s.x + d.x * c; this.y = s.y + d.y * c; // centre of mass
    this.vx = 0; this.vy = 0;
    this.torque = 0; this.fx = 0; this.fy = 0;
    this.target = { x: s.x, y: s.y, a: this.a };
    this.stickPos = { x: 0, y: -s.pivot };
  }
  // Point on the bat's axis, s metres from the grip, with the bat advanced by t seconds at its current velocity.
  at(s, t = 0) {
    const a = this.a + this.w * t, k = s - this.P.bat.com;
    return { x: this.x + this.vx * t + Math.sin(a) * k, y: this.y + this.vy * t - Math.cos(a) * k };
  }
  grip() { return this.at(0); }
  // Velocity of the material point at world position p. Positive w swings the toe towards +x.
  velAt(px, py) { return { x: this.vx - this.w * (py - this.y), y: this.vy + this.w * (px - this.x) }; }

  // Stick (unit disc) to intended pose. The blade points along the line from a pivot above the stick's centre to the
  // thumb, so the centre is guard, left is backlift and right is follow-through. Dragging across below the pivot
  // swings down through the ball; only a path above it goes over the top. The angle follows the straight line between
  // samples, so a flick gives the same swing whether the screen reports 60 or 120 positions a second.
  setStick(sx, sy) {
    const S = this.P.stance, m = Math.hypot(sx, sy);
    if (m > 1) { sx /= m; sy /= m; }
    const px = sx * S.stickGain, py = sy - S.pivot, q = this.stickPos;
    if (px !== q.x || py !== q.y) {
      if (Math.hypot(px, py) > 0.05) { // directly on the pivot there is no direction: hold the last one
        this.target.a += Math.atan2(q.x * py - q.y * px, q.x * px + q.y * py);
        q.x = px; q.y = py;
      }
      const T = 2 * Math.PI; // a full turn is the same pose: count from the nearer side
      if (this.target.a > 4) { this.target.a -= T; this.a -= T; } else if (this.target.a < -4) { this.target.a += T; this.a += T; }
    }
    this.target.x = S.x + sx * (sx < 0 ? S.reachBack : S.reachX); this.target.y = S.y + sy * S.reachY;
  }

  // Apply hand force and torque for one tick (inverse dynamics, then the caps).
  drive(dt, g) {
    const B = this.P.bat, H = this.P.hands, S = this.P.stance, c = B.com;
    const d = wristDir(this.a), gx = this.x - d.x * c, gy = this.y - d.y * c;
    const gv = this.velAt(gx, gy);
    // the hands lift by themselves so the toe can ride the turf without digging in
    const floorY = Math.max(B.bladeEnd * Math.cos(this.a), 0) + B.bladeRadius + S.toeClearance;
    const ty = Math.max(this.target.y, floorY);
    const wa = H.angleFreq, wg = H.gripFreq;
    // what the damped springs ask for...
    let alpha = wa * wa * (this.target.a - this.a) - 2 * H.angleDamp * wa * this.w;
    let ax = wg * wg * (this.target.x - gx) - 2 * H.gripDamp * wg * gv.x;
    let ay = wg * wg * (ty - gy) - 2 * H.gripDamp * wg * gv.y;
    // ...and what the hands can deliver: torque about the grip, force to carry the bat's mass. The caps act on the
    // demands, before the coupling terms, so a saturated swing stays stable instead of being flung by its own weight.
    const Ig = B.inertia + B.mass * c * c;
    const fade = Math.sign(alpha) === Math.sign(this.w) ? clamp(1 - Math.abs(this.w) / H.maxAngSpeed, 0, 1) : 1;
    const aMax = H.maxTorque * fade / Ig, gMax = H.maxForce / B.mass, ga = Math.hypot(ax, ay);
    alpha = clamp(alpha, -aMax, aMax);
    if (ga > gMax) { ax *= gMax / ga; ay *= gMax / ga; }
    // grip acceleration -> centre-of-mass acceleration (r = com - grip) -> force and torque
    const rx = d.x * c, ry = d.y * c;
    const cx = ax - alpha * ry - this.w * this.w * rx, cy = ay + alpha * rx - this.w * this.w * ry;
    const fx = B.mass * cx, fy = B.mass * (cy + g), tq = B.inertia * alpha + (rx * fy - ry * fx);
    this.fx = fx; this.fy = fy; this.torque = Ig * alpha;
    this.vx += fx / B.mass * dt; this.vy += (fy / B.mass - g) * dt;
    this.w += (tq - (rx * fy - ry * fx)) / B.inertia * dt;
  }
  impulse(px, py, jx, jy) {
    const B = this.P.bat;
    this.vx += jx / B.mass; this.vy += jy / B.mass;
    this.w += ((px - this.x) * jy - (py - this.y) * jx) / B.inertia;
  }
  advance(t) { this.x += this.vx * t; this.y += this.vy * t; this.a += this.w * t; }
  // The turf is solid: if the toe is below it, the turf pushes back.
  collideGround() {
    const B = this.P.bat, tip = this.at(B.bladeEnd), pen = B.bladeRadius - tip.y;
    if (pen <= 0) return;
    this.y += pen;
    const v = this.velAt(tip.x, 0);
    if (v.y < 0) {
      const rx = tip.x - this.x, k = 1 / B.mass + rx * rx / B.inertia;
      this.impulse(tip.x, 0, 0, -v.y / k);
    }
  }
  energy() { const B = this.P.bat; return 0.5 * B.mass * (this.vx ** 2 + this.vy ** 2) + 0.5 * B.inertia * this.w ** 2; }
  state() { return [this.x, this.y, this.a]; }
}
