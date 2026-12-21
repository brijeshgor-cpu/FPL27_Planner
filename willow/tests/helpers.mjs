import { PHYSICS, FIELD, ZONES, clone } from '../src/config.js';
import { World } from '../src/physics/world.js';
export { PHYSICS, FIELD, ZONES, clone };
export const world = (P = PHYSICS, o = {}) => new World(P, { field: FIELD, zones: ZONES, ...o });
export const straight = (y, v = 10, x = 4) => ({ x, y, vx: -v, vy: 0, spin: 0 });
export const flat = () => { const P = clone(PHYSICS); P.gravity = 0; P.ball.drag = 0; P.ball.magnus = 0; return P; };
export function run(w, stick = () => [0, 0], max = 2400) { let n = 0; while (!w.done && n++ < max) { const s = stick(w.time); w.setStick(s[0], s[1]); w.step(); } return w; }
export function settle(w, p, n = 240) { w.setStick(...p); for (let i = 0; i < n; i++) w.step(); }
// smallest gap between ball surface and bat surface (negative = overlapping)
export function gap(w) {
  const B = w.P.bat, b = w.ball; let g = 9;
  for (const [s0, s1, r] of [[B.bladeStart, B.bladeEnd, B.bladeRadius], [B.handleTop, B.handleEnd, B.handleRadius]]) {
    const a = w.bat.at(s0), c = w.bat.at(s1), dx = c.x - a.x, dy = c.y - a.y, u = Math.max(0, Math.min(1, ((b.x - a.x) * dx + (b.y - a.y) * dy) / (dx * dx + dy * dy)));
    g = Math.min(g, Math.hypot(b.x - a.x - dx * u, b.y - a.y - dy * u) - r - b.r);
  }
  return g;
}
