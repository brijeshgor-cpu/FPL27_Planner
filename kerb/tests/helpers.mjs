import { Game } from '../src/core/game.js';
import { COLS } from '../src/core/config.js';
export const safe = (i, o = {}) => ({ i, kind: 'safe', type: 'grass', biome: 'suburbia', block: new Uint8Array(COLS), obst: [], ice: null, ...o });
export const road = (i, lane) => ({ i, kind: 'road', type: 'road', biome: 'suburbia', block: new Uint8Array(COLS), lane: { kind: 'road', cls: 'traffic', light: null, ...lane }, g: 0 });
export const river = (i, lane) => ({ i, kind: 'river', type: 'river', biome: 'suburbia', block: new Uint8Array(COLS), lane: { kind: 'river', ...lane }, g: 0 });
export const rail = (i, lane) => ({ i, kind: 'rail', type: 'rail', biome: 'suburbia', block: new Uint8Array(COLS), lane: { kind: 'rail', sub: 'train', ...lane }, g: 0 });
// A game whose first rows are replaced by hand-built ones (the rest is open grass).
export function customGame(rows, o = {}) {
  const g = new Game({ seed: 7, ...o });
  g.world.rows.clear();
  for (const r of rows) g.world.rows.set(r.i, r);
  for (let i = rows.length; i < 200; i++) g.world.rows.set(i, safe(i));
  g.world.top = 199;
  return g;
}
export function runUntil(g, t) { while (g.t < t && g.state !== 'dead') g.step(); }
export const car = (x0, len = 1.25) => ({ x0, len, type: 'car', id: 0, hue: 0 });
