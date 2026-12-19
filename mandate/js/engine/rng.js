// Seeded random numbers. Every random draw in the simulation goes through an Rng
// whose state lives in the game state, so a save restores the exact sequence.

export function hashString(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}

export class Rng {
  constructor(seed) { this.s = (typeof seed === 'string' ? hashString(seed) : seed) >>> 0 || 1; }
  // mulberry32
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  // Approximate normal (sum of uniforms), mean 0, sd 1.
  normal() { let s = 0; for (let i = 0; i < 6; i++) s += this.next(); return (s - 3) * Math.SQRT2; }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  weighted(items, wf) {
    const ws = items.map(wf); const tot = ws.reduce((x, y) => x + y, 0);
    if (tot <= 0) return null;
    let r = this.next() * tot;
    for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
    return items[items.length - 1];
  }
}

// An Rng whose state is stored on a plain object (the game state), so it survives JSON saves.
export class StateRng extends Rng {
  constructor(holder) { super(1); this.h = holder; if (!this.h.rng) this.h.rng = 1; }
  next() {
    let t = (this.h.rng = (this.h.rng + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
