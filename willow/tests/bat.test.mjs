import test from 'node:test'; import assert from 'node:assert/strict';
import { world, settle, PHYSICS, clone } from './helpers.mjs';
const trace = (from, to, ms, n = 120) => { const w = world(); settle(w, from); const o = []; for (let i = 0; i < n; i++) { const k = Math.min(1, i / (ms * 0.24)); w.setStick(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k); w.step(); o.push({ a: w.bat.a, w: w.bat.w, torque: w.bat.torque, t: w.bat.target.a }); } return o; };
test('holds any position without moving or finishing a swing', () => {
  for (const p of [[0, 0], [-0.8, 0.3], [0.6, 0], [0, 1], [0.7, 0.7], [0, -1], [-0.3, -0.8]]) { const w = world(); settle(w, p, 480); const a = w.bat.a; settle(w, p, 240); assert.ok(Math.abs(w.bat.a - a) < 1e-3 && Math.abs(w.bat.w) < 1e-2, `${p}`); assert.ok(Math.abs(w.bat.a - w.bat.target.a) < 0.02); }
});
test('responds within 50 ms and accelerates, it does not jump', () => {
  const o = trace([-0.85, 0.2], [0.85, 0.2], 80); assert.ok(o[12].w > 2, `w ${o[12].w}`);
  let last = -1.27; for (const s of o) { assert.ok(Math.abs(s.a - last) < 0.12); last = s.a; }
});
test('torque never exceeds its limit and speed stays within the hands', () => {
  for (const s of [...trace([-0.9, 0.3], [0.9, 0.3], 1), ...trace([0, 1], [0.9, -0.3], 1)]) { assert.ok(Math.abs(s.torque) <= PHYSICS.hands.maxTorque + 1e-9); assert.ok(Math.abs(s.w) < PHYSICS.hands.maxAngSpeed); }
});
test('settles without oscillating', () => { const o = trace([-0.85, 0.2], [0.85, 0.2], 60, 200), t = o.at(-1).t; assert.ok(Math.max(...o.map(s => s.a)) - t < 0.09, 'overshoot'); assert.ok(Math.abs(o[110].a - t) < 0.03); });
test('faster gestures make faster swings', () => { const p = ms => Math.max(...trace([-0.8, 0.2], [0.8, 0.1], ms, 300).map(s => s.w)); const v = [900, 450, 220, 90].map(p); assert.ok(v[1] > v[0] * 1.3 && v[2] > v[1] * 1.3 && v[3] > v[2], v.join()); /* the last step is near the torque limit */ });
test('reverses direction mid-swing', () => { const w = world(); settle(w, [-0.85, 0.2]); w.setStick(0.85, 0.2); for (let i = 0; i < 24; i++) w.step(); assert.ok(w.bat.w > 8); w.setStick(-0.5, 0); let n = 0; while (w.bat.w > 0 && n < 60) { w.step(); n++; } assert.ok(n > 4 && n < 30, `${n}`); });
test('a drag through the middle swings under, only a high path goes over the top', () => {
  const middle = y => { const w = world(); settle(w, [-0.7, y]); for (let i = 0; i <= 10; i++) { w.setStick(-0.7 + 0.07 * i, y); w.step(); } return Math.abs(w.bat.target.a); };
  for (const y of [-0.5, 0, 0.3, 0.5]) assert.ok(middle(y) < 0.1, `y ${y}`); assert.ok(middle(0.75) > 3);
});
test('sparse and dense stick samples lead to the same pose', () => { const e = n => { const w = world(); for (let i = 0; i <= n; i++) { w.bat.setStick(-0.8 + 1.6 * i / n, 0.3); } return w.bat.target.a; }; assert.ok(Math.abs(e(3) - e(60)) < 1e-9); });
test('never digs through the turf or reaches the stumps', () => {
  const w = world(); let s = 1; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 48000; i++) { if (i % 20 === 0) { const a = r() * 6.283, m = Math.sqrt(r()); w.setStick(Math.cos(a) * m, Math.sin(a) * m); } w.step(); const t = w.bat.at(PHYSICS.bat.bladeEnd), R = PHYSICS.bat.bladeRadius; assert.ok(t.y - R > -0.002, `toe ${t.y - R}`); if (t.y < 0.85) assert.ok(t.x - R > 0.085 + 0.018, `x ${t.x}`); }
});
test('heavier bats swing slower for the same hands', () => { const peak = m => { const P = clone(PHYSICS); P.bat.mass = m; const w = world(P); settle(w, [-0.85, 0.2]); let v = 0; w.setStick(0.85, 0.2); for (let i = 0; i < 60; i++) { w.step(); v = Math.max(v, w.bat.w); } return v; }; assert.ok(peak(0.9) > peak(1.2) && peak(1.2) > peak(2)); });
