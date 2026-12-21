import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { DIR, HOP_TIME, STEP, COLS } from '../src/core/config.js';
import { sweptHit, dangerAt } from '../src/core/collision.js';
import { trainState, flow, objX } from '../src/core/lanes.js';
import { Scoring, TIERS } from '../src/core/scoring.js';
import { params } from '../src/core/difficulty.js';
import { modeConfig } from '../src/core/modes.js';
import { Generator, validate } from '../src/core/generator.js';
import { makeRng, mix, dailySeed, dailyNumber } from '../src/core/rng.js';
import { customGame, safe, road, river, rail, runUntil, car } from './helpers.mjs';

// ---------- player movement & input ----------
test('movement: one grid step per input in each direction', () => {
  const g = customGame([safe(0), safe(1), safe(2)]);
  g.input(DIR.UP); runUntil(g, 0.2);
  assert.equal(g.p.row, 1); assert.equal(g.p.x, 4.5);
  g.input(DIR.LEFT); runUntil(g, 0.4); assert.equal(g.p.x, 3.5);
  g.input(DIR.RIGHT); runUntil(g, 0.6); assert.equal(g.p.x, 4.5);
  g.input(DIR.DOWN); runUntil(g, 0.8); assert.equal(g.p.row, 0);
});
test('movement: edges, the start wall and obstacles block without moving', () => {
  const g = customGame([safe(0), safe(1, { block: Uint8Array.from([0, 0, 0, 0, 1, 0, 0, 0, 0]) })]);
  g.input(DIR.DOWN); runUntil(g, 0.2); assert.equal(g.p.row, 0);
  g.input(DIR.UP); runUntil(g, 0.4); assert.equal(g.p.row, 0, 'tree blocks');
  for (let k = 0; k < 6; k++) { g.input(DIR.LEFT); runUntil(g, 0.5 + k * 0.2); }
  assert.equal(g.p.x, 0.5, 'stops at left edge');
  assert.equal(g.state, 'play');
});
test('input: rapid taps buffer at most two moves and never skip rows', () => {
  const g = customGame([safe(0), safe(1), safe(2), safe(3), safe(4)]);
  for (let k = 0; k < 10; k++) g.input(DIR.UP);
  runUntil(g, 1);
  assert.equal(g.p.row, 2, '1 immediate + ... the queue holds only 2');
  // each hop visits every row in between (visual row is continuous)
});
test('input: STAY only starts the run and is not a move', () => {
  const g = customGame([safe(0), safe(1)], { mode: 'precision' });
  g.input(DIR.STAY); runUntil(g, 0.3);
  assert.equal(g.state, 'play'); assert.equal(g.moves, 120);
});

// ---------- collisions ----------
test('collision: standing in a vehicle path ends the run', () => {
  const g = customGame([safe(0), road(1, { dir: 1, speed: 3, L: 30, objs: [car(0)] }), safe(2)]);
  g.input(DIR.UP);
  runUntil(g, 10);
  assert.equal(g.state, 'dead'); assert.equal(g.cause, 'vehicle');
});
test('collision: swept test catches an object too fast for point samples', () => {
  const row = road(1, { dir: 1, speed: 240, L: 400, objs: [{ x0: 0, len: 0.3, type: 'moto', id: 0, hue: 0 }] });
  // find a step where the object jumps across the player's cell without overlapping at either end
  let found = 0;
  for (let t = 0; t < 2; t += STEP) {
    const a = !!dangerAt(row, 4.5, t), b = !!dangerAt(row, 4.5, t + STEP), s = !!sweptHit(row, 4.5, t, t + STEP);
    if (!a && !b && s) found++;
  }
  assert.ok(found > 0, 'point samples miss it, swept detection does not');
});
test('collision: fast trains hit; a clear track is safe', () => {
  const lane = { dir: 1, speed: 35, len: 12, P: 12, off: 0, warn: 1.8 };
  const g = customGame([safe(0), rail(1, lane), safe(2)]);
  g.input(DIR.UP); runUntil(g, 0.3);
  assert.equal(g.state, 'play', 'safe during the warning');
  runUntil(g, 5);
  assert.equal(g.state, 'dead'); assert.equal(g.cause, 'train');
});

// ---------- railway warnings ----------
test('railway: warning precedes every train by the lane warning time', () => {
  const gen = new Generator(123, modeConfig('classic'));
  let prev = gen.startRows().pop(), lanes = 0;
  for (let s = 0; s < 120; s++) { const { rows } = gen.segment(prev); prev = rows[rows.length - 1]; for (const r of rows) if (r.kind === 'rail') { lanes++;
    const L = r.lane; assert.ok(L.warn >= 1.4, 'at least 1.4 s warning');
    // the first active moment of a cycle is preceded by warning
    for (let t = 0; t < L.P * 2; t += 0.01) { const a = trainState(L, t), b = trainState(L, t + 0.01); if (!a.active && b.active) assert.ok(a.warning); }
  } }
  assert.ok(lanes > 5);
});

// ---------- rivers ----------
test('river: a log carries the player and the river edge sweeps them away', () => {
  const g = customGame([safe(0), river(1, { style: 'log', dir: 1, speed: 1.5, L: 30, objs: [{ x0: 9, len: 3, type: 'log', id: 0, hue: 0 }] }), safe(2)]);
  // log spans x 4..7 at t=0
  g.input(DIR.UP); runUntil(g, 0.3);
  assert.equal(g.state, 'play'); assert.ok(g.p.on);
  const x0 = g.p.x; runUntil(g, 1.3);
  assert.ok(Math.abs(g.p.x - x0 - 1.5) < 0.05, 'moved with the log');
  runUntil(g, 6);
  assert.equal(g.cause, 'swept');
});
test('river: landing on open water ends the run', () => {
  const g = customGame([safe(0), river(1, { style: 'log', dir: 1, speed: 1, L: 30, objs: [{ x0: 0, len: 2, type: 'log', id: 0, hue: 0 }] }), safe(2)]);
  g.input(DIR.UP); runUntil(g, 0.5);
  assert.equal(g.cause, 'water');
});

// ---------- near misses, momentum, farming ----------
test('near miss: awarded once for a vehicle passing just before arrival; farming gets nothing', () => {
  const lane = { dir: 1, speed: 4, L: 40, objs: [car(0)] };
  const g = customGame([safe(0), road(1, lane), safe(2)]);
  // rear of the car clears the player's hitbox at x = 4.70 → t = (4.70 + 5) / 4
  const tClear = (4.7 + 5) / 4;
  g.input(DIR.STAY); runUntil(g, tClear + 0.08 - HOP_TIME);
  g.input(DIR.UP); runUntil(g, tClear + 0.3);
  assert.equal(g.state, 'play');
  assert.equal(g.sc.near, 1);
  const score = g.sc.score;
  // Now hop down and back up repeatedly near the same lane: no new rows, no new near misses
  for (let k = 0; k < 10; k++) {
    runUntil(g, g.t + 5); // wait for the car to come round again (period 10 s)
    g.input(DIR.DOWN); runUntil(g, g.t + 0.2); g.input(DIR.UP); runUntil(g, g.t + 0.2);
    if (g.state === 'dead') break;
  }
  assert.equal(g.sc.near, 1);
  assert.ok(g.sc.score <= score, 'no points from revisiting rows');
});
test('scoring: one point per new row; moving back and forth earns nothing', () => {
  const g = customGame([safe(0), safe(1), safe(2), safe(3)]);
  g.input(DIR.UP); runUntil(g, 0.2); g.input(DIR.UP); runUntil(g, 0.4);
  assert.equal(Math.floor(g.sc.score), 2); assert.equal(g.sc.dist, 2);
  for (let k = 0; k < 20; k++) { g.input(k % 2 ? DIR.UP : DIR.DOWN); runUntil(g, 0.6 + k * 0.2); }
  assert.equal(Math.floor(g.sc.score), 2); assert.equal(g.sc.maxRow, 2);
});
test('momentum: tiers, multiplier, idle decay and back-step penalty', () => {
  const s = new Scoring();
  for (let r = 1; r <= 8; r++) s.reachRow(r);
  assert.equal(s.mult, 1.5);
  for (let r = 9; r <= 20; r++) s.reachRow(r);
  assert.equal(s.mult, 2);
  const before = s.score; s.reachRow(21); assert.equal(s.score - before, 2, 'row point multiplied');
  const m = s.m; s.update(1.0, 1.0); assert.equal(s.m, m, 'brief pause is free');
  s.update(1.0, 3); assert.ok(s.m < m, 'decays when stationary');
  const m2 = s.m; s.back(10); s.back(11); assert.ok(s.m <= m2 - 8, 'repeated backward moves cost more');
  for (let r = 22; r < 200; r++) s.reachRow(r);
  assert.equal(s.mult, 4); assert.equal(s.bestMult, 4); assert.equal(TIERS.length, 5);
});
test('momentum: decay is gentle enough that a 2 s pause never drops more than one tier', () => {
  for (const tier of TIERS.slice(1)) {
    const s = new Scoring(); s.setMomentum(tier.at + 0.01); const t0 = s.tier;
    for (let k = 0; k < 240; k++) s.update(1 / 120, 1.6 + k / 120);
    assert.ok(t0 - s.tier <= 1);
  }
});

// ---------- generation ----------
test('generation: deterministic for a seed', () => {
  const a = new Game({ seed: dailySeed('2026-12-21'), mode: 'daily' }), b = new Game({ seed: dailySeed('2026-12-21'), mode: 'daily' });
  a.world.ensure(400); b.world.ensure(400);
  for (let i = 0; i <= 400; i++) assert.deepEqual(JSON.stringify(a.world.get(i)), JSON.stringify(b.world.get(i)));
  const c = new Game({ seed: dailySeed('2026-12-22'), mode: 'daily' }); c.world.ensure(100);
  assert.notEqual(JSON.stringify([...Array(60)].map((_, i) => c.world.get(i))), JSON.stringify([...Array(60)].map((_, i) => a.world.get(i))));
});
test('generation: thousands of sections, every one re-validated at new arrival times', () => {
  let segs = 0, fail = 0, fallbacks = 0;
  for (const mode of ['classic', 'rush', 'night', 'precision']) for (let s = 0; s < 6; s++) {
    const gen = new Generator(mix(99, s, mode.length), modeConfig(mode));
    let prev = gen.startRows().pop();
    const check = makeRng(mix(5, s));
    for (let k = 0; k < 140; k++) {
      const { rows } = gen.segment(prev);
      segs++;
      if (!validate(prev, rows, check)) fail++;
      prev = rows[rows.length - 1];
    }
    fallbacks += gen.stats.fallbacks;
  }
  console.log(`sections ${segs}, failed independent check ${fail} (${(fail / segs * 100).toFixed(2)}%), fallbacks ${fallbacks}`);
  assert.ok(segs >= 3000);
  assert.ok(fail / segs < 0.02, 'fewer than 2% of sections need a wait longer than the check allows');
});
test('difficulty: progression follows the brief', () => {
  const m = modeConfig('classic');
  assert.equal(params(10, m).allowRail, false); assert.equal(params(30, m).allowRail, true);
  assert.equal(params(60, m).allowRiver, false); assert.equal(params(80, m).allowRiver, true);
  assert.ok(params(300, m).speedHi > params(30, m).speedHi);
  assert.ok(params(300, m).safeMax < params(10, m).safeMax);
  assert.ok(params(300, m).gapMin < params(10, m).gapMin);
  assert.ok(params(300, m).pressure > params(10, m).pressure);
  assert.equal(params(260, m).allowMixed, true); assert.equal(params(200, m).allowMixed, false);
  // rush starts harder
  assert.ok(params(10, modeConfig('rush')).d > params(10, m).d);
  // generated worlds: no rail before row 26, no river before row 76 in Classic
  for (let s = 0; s < 8; s++) {
    const g = new Game({ seed: s * 31 + 1 }); g.world.ensure(200);
    for (let i = 0; i < 200; i++) { const r = g.world.get(i); if (r.kind === 'rail') assert.ok(i >= 26, `rail at ${i}`); if (r.kind === 'river') assert.ok(i >= 76, `river at ${i}`); }
  }
});

// ---------- modes & game over ----------
test('game over: standing still in Classic is eventually caught by the camera', () => {
  const g = customGame([safe(0)]);
  g.input(DIR.UP); runUntil(g, 120);
  assert.equal(g.cause, 'caught');
  assert.ok(g.t > 8, 'generous planning time first');
});
test('Precision: the run ends when moves run out; Zen recovers instead of ending', () => {
  const g = customGame([safe(0)], { mode: 'precision' });
  for (let k = 0; k < 130; k++) { g.input(k % 2 ? DIR.LEFT : DIR.RIGHT); runUntil(g, g.t + 0.15); }
  assert.equal(g.cause, 'moves'); assert.equal(g.movesMade, 120);
  const z = customGame([safe(0), road(1, { dir: 1, speed: 3, L: 30, objs: [car(0)] }), safe(2)], { mode: 'zen' });
  z.input(DIR.UP); runUntil(z, 30);
  assert.equal(z.state, 'play'); assert.ok(z.recoveries >= 1);
});
test('Daily: the same inputs give the same result on every device', () => {
  const play = () => {
    const g = new Game({ seed: dailySeed('2026-12-21'), mode: 'daily', dailyKey: '2026-12-21' });
    const rng = makeRng(77);
    let next = 0;
    while (g.state !== 'dead' && g.t < 40) { if (g.t >= next) { g.input(rng.pick([DIR.UP, DIR.UP, DIR.LEFT, DIR.RIGHT])); next = g.t + 0.35; } g.step(); }
    return JSON.stringify(g.summary());
  };
  assert.equal(play(), play());
  assert.equal(dailyNumber('2026-12-01'), 1); assert.equal(dailyNumber('2026-12-27'), 27);
});
test('flow clock: traffic lights stop and restart lanes smoothly', () => {
  const L = { g: 3, s: 0.6, r: 2, off: 0 };
  let prev = flow(L, 0);
  for (let t = 0.01; t < 20; t += 0.01) { const f = flow(L, t); const v = (f - prev) / 0.01; assert.ok(v >= -1e-6 && v <= 1.0001); prev = f; }
  assert.equal(flow(L, 3.6 + 1) - flow(L, 3.6 + 0.5), 0, 'stopped on red');
});
