import test from 'node:test'; import assert from 'node:assert/strict';
import { world, settle, run, gap, straight, flat, PHYSICS, ZONES, FIELD } from './helpers.mjs';
import { crossZone } from '../src/physics/zones.js'; import { swing, DRIVE } from '../tools/bots.mjs';
const sp = v => Math.hypot(...v), deg = v => Math.atan2(v[1], v[0]) * 57.3;
const block = (y, v = 10, P) => { const w = world(P); settle(w, [0, 0]); w.release(straight(y, v, 1.8)); while (!w.contact && w.time < 1) w.step(); return w; };

test('a still bat blocks: the ball comes back slower than it arrived', () => { for (const y of [0.25, 0.36, 0.5]) { const c = block(y).contact; assert.ok(c, `y ${y}`); assert.ok(c.outV[0] > 0 && sp(c.outV) < 0.45 * sp(c.inV), `${sp(c.outV)}`); } });
test('swing speed, not a power value, decides pace', () => {
  const out = D => { let best = 0; for (let k = 0; k < 40; k++) { const w = world(); settle(w, [0, 0], 24); w.release(straight(0.75, 8, 7)); run(w, swing(0.25 + k * 0.012, DRIVE.B, DRIVE.F, D)); if (w.contact && Math.abs(w.contact.batA) < 0.3) best = Math.max(best, sp(w.contact.outV)); } return best; };
  const fast = out(0.08), mid = out(0.35), slow = out(0.8); assert.ok(fast > mid * 1.15 && mid > slow * 1.15, [fast, mid, slow].join());
});
test('blade facing up lofts, facing down keeps it down', () => { const d = {}; for (let k = 0; k < 45; k++) { const w = world(); settle(w, [0, 0], 24); w.release(straight(0.7, 9, 7)); run(w, swing(0.3 + k * 0.01, DRIVE.B, DRIVE.F, 0.1)); if (w.contacts[0]?.middle > 0.2) (d[w.contacts[0].batA > 0.25 ? 'up' : w.contacts[0].batA < -0.2 ? 'down' : 'flat'] ||= []).push(deg(w.contacts[0].outV)); } assert.ok(Math.min(...d.up) > Math.max(...d.down), JSON.stringify(d)); assert.ok(d.up.length > 2 && d.down.length > 2); });
test('middle beats toe and shoulder, and the change is smooth', () => {
  const P = flat(), at = s => { const w = world(P); settle(w, [0, 0]); const g = w.bat.grip().y; w.release(straight(g - s, 10, 1.8)); while (!w.contact && w.time < 1) w.step(); return w.contact.outV[0]; };
  const v = []; for (let s = 0.3; s <= 0.805; s += 0.01) v.push(at(s)); const m = v.indexOf(Math.max(...v)); assert.ok(m > 12 && m < 36, `peak ${0.3 + m * 0.01}`); assert.ok(v[m] > v.at(-1) + 1 && v[m] > v[0] + 0.5); for (let i = 1; i < v.length; i++) assert.ok(Math.abs(v[i] - v[i - 1]) < 0.45, `step at ${i}`);
});
test('glancing contact deflects and spins the ball', () => { const P = flat(), w = world(P); settle(w, [0, 0]); const toe = w.bat.at(PHYSICS.bat.bladeEnd).y - PHYSICS.bat.bladeRadius; w.release(straight(toe - PHYSICS.ball.radius + 0.03, 12, 1.8)); while (!w.contact && w.time < 1) w.step(); const c = w.contact; assert.ok(c.square < 0.8 && Math.abs(c.outW - c.inW) > 10 && c.outV[1] < -0.5, JSON.stringify([c.square, c.outW, c.outV])); });
test('backspin and topspin leave a still bat differently', () => { const o = s => { const P = flat(), w = world(P); settle(w, [0, 0]); w.release({ ...straight(0.4, 10, 1.8), spin: s }); while (!w.contact && w.time < 1) w.step(); return w.contact.outV[1]; }; assert.ok(Math.abs(o(80) - o(-80)) > 0.5); });
test('no tunnelling: 40,000 balls up to 5x match pace against a thrashing bat', () => {
  let s = 99, hits = 0; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, w = world();
  for (let i = 0; i < 40000; i++) {
    if (i % 5 === 0) { const a = r() * 6.283; w.setStick(Math.cos(a), Math.sin(a)); }
    for (let k = 0; k < 2; k++) { w.ball = null; w.step(); }
    const p = w.bat.at(0.3 + r() * 0.5), a = r() * 6.283, v = 10 + r() * 60, back = 0.02 + r() * 0.03;
    if (p.y < 0.25) continue;
    w.release({ x: p.x - Math.cos(a) * v * back, y: p.y - Math.sin(a) * v * back, vx: Math.cos(a) * v, vy: Math.sin(a) * v, spin: 0 }); if (gap(w) < 0.01 || w.ball.y < 0.1) continue;
    // side of the bat's axis the ball is on, at the height of the blade, must not flip without a contact
    const side = () => { const A = w.bat.at(0.29), B = w.bat.at(0.81), dx = B.x - A.x, dy = B.y - A.y, u = ((w.ball.x - A.x) * dx + (w.ball.y - A.y) * dy) / (dx * dx + dy * dy); return { s: Math.sign(dx * (w.ball.y - A.y) - dy * (w.ball.x - A.x)), u }; };
    for (let k = 0; k < 14 && w.ball.live && !w.contacts.length; k++) { const p0 = side(); w.step(); const p1 = side(); if (w.contacts.length) { hits++; break; } if (p0.u > 0.1 && p0.u < 0.9 && p1.u > 0.1 && p1.u < 0.9 && w.ball.live) assert.ok(p0.s === p1.s, `passed through at tick ${i}`); assert.ok(gap(w) > -1e-3); }
  }
  assert.ok(hits > 5000, `${hits}`);
});
test('no contact creates energy', () => { let n = 0; for (let k = 0; k < 400; k++) { const w = world(); settle(w, [0, 0], 24); w.release({ ...straight(0.2 + (k % 20) * 0.06, 6 + k % 9, 6), spin: (k % 7 - 3) * 40 }); run(w, swing(0.2 + (k % 37) * 0.02, DRIVE.B, DRIVE.F, 0.05 + (k % 5) * 0.05)); for (const c of w.contacts) { n++; assert.ok(c.sysAfter <= c.sysBefore + 1e-6, `${c.sysAfter - c.sysBefore}`); } } assert.ok(n > 200); });
test('one touch is one impulse: the ball leaves and does not stick', () => { let multi = 0, all = 0; for (let k = 0; k < 200; k++) { const w = world(); settle(w, [0, 0], 24); w.release(straight(0.3 + (k % 10) * 0.08, 10, 6)); run(w, swing(0.25 + (k % 50) * 0.01, DRIVE.B, DRIVE.F, 0.1)); if (!w.contacts.length) continue; all++; const [a, b] = w.contacts; if (b && b.time - a.time < 0.012) multi++; } assert.ok(multi / all < 0.06, `${multi}/${all}`); });
test('a ball pinned between bat and turf is never squeezed through either', () => { for (let k = 0; k < 60; k++) { const w = world(); settle(w, [-0.7, 0]); w.release({ x: 1.3 + k * 0.01, y: 0.07, vx: 0, vy: 0, spin: 0 }); for (let i = 0; i < 300 && w.ball.live; i++) { w.setStick(i < 60 ? 0 : 0.2, -1); w.step(); assert.ok(w.ball.y >= w.ball.r - 1e-6); assert.ok(gap(w) > -0.012, `overlap ${gap(w)}`); assert.ok(Math.hypot(w.ball.vx, w.ball.vy) < 25); } } });
test('a mistimed swing can send the ball behind', () => { let back = 0; for (let y = 0.5; y < 1.6; y += 0.05) for (let k = 0; k < 25; k++) { const w = world(); settle(w, [0, 0], 24); w.release(straight(y, 11, 6)); run(w, swing(0.15 + k * 0.012, DRIVE.B, DRIVE.F, 0.08)); if (w.done.zone?.edge === 'left' && w.done.struck) back++; } assert.ok(back > 5, `${back}`); });
test('zone lookup is exact at any speed', () => { for (const z of ZONES) for (const v of [5, 50, 5000]) { const m = (z.a + z.b) / 2, b = { r: 0.065, x: z.edge === 'top' ? m : z.edge === 'left' ? FIELD.left + 0.1 : FIELD.right - 0.1, y: z.edge === 'top' ? FIELD.top - 0.1 : m, vx: z.edge === 'left' ? -v : z.edge === 'right' ? v : 0, vy: z.edge === 'top' ? v : 0 }; assert.equal(crossZone(b, FIELD, ZONES, 0.05).extraZone, z); } });
test('zones cover every edge with no gaps', () => { for (const [e, a, b] of [['left', 0, FIELD.top], ['right', 0, FIELD.top], ['top', FIELD.left, FIELD.right]]) { const z = ZONES.filter(z => z.edge === e).sort((p, q) => p.a - q.a); assert.equal(z[0].a, a); assert.equal(z.at(-1).b, b); for (let i = 1; i < z.length; i++) assert.equal(z[i].a, z[i - 1].b); } });
test('a blocked ball is called dead quickly, and only when it really would have stopped', () => {
  let n = 0; for (let y = 0.15; y < 0.8; y += 0.02) for (const v of [7, 10, 13]) { const w = world(); settle(w, [0, 0], 60); w.release(straight(y, v, 5)); run(w); if (!w.done.struck || w.done.result !== 'dot') continue; n++; assert.ok(w.done.time - w.struckAt < 1.3, `${w.done.time - w.struckAt}`); w.bat.x = -50; for (let i = 0; i < 1500 && w.ball.live; i++) { w.bat.x = -50; w.step(); } assert.ok(w.ball.live && !w.wicket.broken); }
  assert.ok(n > 30, `${n}`);
});
