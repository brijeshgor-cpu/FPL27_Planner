import test from 'node:test';
import assert from 'node:assert/strict';
import { load, save, defaults, memoryStorage, SAVE_KEY } from '../src/app/save.js';
import { recordRun, view, currentStreak, prevDay } from '../src/app/stats.js';
import { compare } from './bots.mjs';

const run = (o) => ({ mode: 'classic', seed: 1, daily: null, practice: false, score: 10, dist: 8, near: 1, bestMult: 1.5, bestTier: 1, bestStreak: 1, crossings: 0, time: 20, cause: 'vehicle', causeText: '', biomes: ['suburbia'], moves: 9, ...o });

test('save: persists and restores, tolerates corrupt data', () => {
  const st = memoryStorage();
  const s = load(st); s.settings.sfx = 0.3; s.char = 'cat'; save(s, st);
  const r = load(st); assert.equal(r.settings.sfx, 0.3); assert.equal(r.char, 'cat'); assert.equal(r.settings.dpad, false);
  st.setItem(SAVE_KEY, '{not json'); assert.deepEqual(load(st), defaults());
  st.setItem(SAVE_KEY, JSON.stringify({ v: 1, settings: { sfx: 0.1 } })); const m = load(st);
  assert.equal(m.settings.sfx, 0.1); assert.equal(m.settings.haptics, true, 'missing fields filled from defaults');
});
test('stats: records, averages and causes are accurate', () => {
  const s = defaults();
  let r = recordRun(s, run({ score: 10, dist: 8 }), '2026-12-21');
  assert.ok(r.records.score && r.records.dist);
  r = recordRun(s, run({ score: 5, dist: 12, near: 0, cause: 'water' }), '2026-12-21');
  assert.ok(!r.records.score && r.records.dist && !r.records.near);
  const v = view(s, 'classic');
  assert.equal(v.runs, 2); assert.equal(v.bestScore, 10); assert.equal(v.bestDist, 12); assert.equal(v.totalRows, 20); assert.equal(v.avgDist, 10);
  assert.deepEqual(v.causes, { vehicle: 1, water: 1 });
  assert.ok(s.ach.first);
});
test('stats: Zen is kept apart from competitive records and achievements', () => {
  const s = defaults();
  recordRun(s, run({ mode: 'zen', score: 999, dist: 600, bestMult: 4 }), '2026-12-21');
  assert.equal(view(s, 'all').bestScore, 0);
  assert.equal(Object.keys(s.ach).length, 0);
  assert.equal(view(s, 'zen').bestScore, 999);
});
test('daily: first finished run is official, practice never overwrites it, streak counts days', () => {
  const s = defaults();
  recordRun(s, run({ mode: 'daily', daily: '2026-12-20', score: 50 }), '2026-12-20');
  recordRun(s, run({ mode: 'daily', daily: '2026-12-21', score: 40 }), '2026-12-21');
  recordRun(s, run({ mode: 'daily', daily: '2026-12-21', practice: true, score: 400 }), '2026-12-21');
  assert.equal(s.daily.results['2026-12-21'].score, 40);
  assert.equal(s.daily.streak, 2); assert.equal(s.daily.completed, 2);
  assert.equal(currentStreak(s, '2026-12-22'), 2); assert.equal(currentStreak(s, '2026-12-24'), 0);
  recordRun(s, run({ mode: 'daily', daily: '2026-12-23', score: 1 }), '2026-12-23');
  assert.equal(s.daily.streak, 1, 'a missed day restarts the streak'); assert.equal(s.daily.longest, 2);
  assert.equal(prevDay('2027-01-01'), '2026-12-31');
});
test('unlocks: characters unlock from real gameplay events', () => {
  const s = defaults();
  recordRun(s, run({ dist: 120, bestMult: 3, near: 30 }), '2026-12-21');
  for (const id of ['frog', 'rabbit', 'raccoon', 'duck']) assert.ok(s.unlocked.includes(id), id);
  assert.ok(!s.unlocked.includes('robot'));
});
test('bots: better decisions produce meaningfully better results', () => {
  const seeds = [11, 22, 33, 44, 55, 66];
  const r = compare(['random', 'riskAware', 'pathfinder'], seeds, { maxT: 90 });
  console.log(JSON.stringify(r));
  assert.ok(r.pathfinder.mean > r.riskAware.mean * 1.5);
  assert.ok(r.riskAware.mean > r.random.mean * 1.5);
});
