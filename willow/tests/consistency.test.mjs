import test from 'node:test'; import assert from 'node:assert/strict';
import { Innings } from '../src/game/innings.js'; import { FixedStep } from '../src/loop.js'; import { swing, DRIVE, tryBall } from '../tools/bots.mjs'; import { straight } from './helpers.mjs';
const stick = t => { const k = t % 1.7; return swing(0.75, DRIVE.B, DRIVE.F, 0.1)(k); };
const play = fps => { // same input timeline, different display rates (with uneven frames)
  const inn = new Innings({}, 42), L = new FixedStep(1 / 240, () => { const s = stick(inn.world.tick / 240); inn.setStick(s[0], s[1]); if (!inn.over) inn.step(); });
  let t = 0, i = 0; while (t < 40) { const d = (1 / fps) * (1 + 0.3 * Math.sin(i++)); L.advance(d); t += d; } return JSON.stringify(inn.log);
};
test('30, 60, 120 and 144 Hz displays give identical innings', () => { const a = play(60); assert.ok(a.length > 60); for (const f of [30, 120, 144]) { const b = play(f); const n = Math.min(a.length, b.length) - 1; assert.equal(a.slice(0, n), b.slice(0, n)); } });
test('identical input, identical result to the last digit', () => { const one = () => { const d = tryBall({ ...straight(0.8, 10, 8) }, swing(0.6, DRIVE.B, DRIVE.F, 0.1)); return JSON.stringify([d.x, d.y, d.time, d.contact]); }; assert.equal(one(), one()); });
test('one delivery, many outcomes', () => { const s = new Set(); for (let k = 0; k < 40; k++) { const d = tryBall(straight(0.8, 10, 8), swing(0.4 + k * 0.01, DRIVE.B, DRIVE.F, 0.1)); s.add(d.result + (d.zone?.type || '')); } assert.ok(s.size >= 4, [...s].join()); });
test('a long pause does not fast-forward play', () => { let n = 0; const L = new FixedStep(1 / 240, () => n++); L.advance(30); assert.ok(n <= 24); });
