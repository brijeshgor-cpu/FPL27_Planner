// World store: rows generated ahead of the player, pruned behind the camera.
import { Generator, WALL_ROW } from './generator.js';
import { biomeAt } from './biomes.js';

export class World {
  constructor(seed, mode) {
    this.gen = new Generator(seed, mode);
    this.rows = new Map();
    this.groups = new Map();
    this.top = -1;
    for (const r of this.gen.startRows()) this.add(r);
  }
  add(r) { this.rows.set(r.i, r); this.top = Math.max(this.top, r.i); }
  get(i) {
    if (i < 0) return WALL_ROW;
    if (i > this.top) this.ensure(i);
    return this.rows.get(i) || null;
  }
  ensure(upTo) {
    while (this.top < upTo) {
      const prev = this.rows.get(this.top);
      const { rows, group } = this.gen.segment(prev);
      for (const r of rows) this.add(r);
      this.groups.set(group.id, group);
    }
  }
  groupEndingBelow(i) {
    // group whose last hazard row is i-1 (so row i is the first safe row after it)
    const r = this.rows.get(i - 1);
    return r && r.g ? this.groups.get(r.g) : null;
  }
  prune(below) {
    for (const k of this.rows.keys()) if (k < below) this.rows.delete(k);
    for (const [id, g] of this.groups) if (g.end < below - 5) this.groups.delete(id);
  }
  biome(i) { return biomeAt(i); }
  weather(i) { return this.gen.weatherFor(i); }
}
