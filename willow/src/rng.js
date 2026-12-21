// Deterministic random numbers (mulberry32). Same seed, same deliveries, on every device.
export class RNG {
  constructor(seed) { this.s = seed >>> 0; }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  bell(a, b) { return a + (b - a) * (this.next() + this.next() + this.next()) / 3; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  weighted(w) {
    let sum = 0; for (const k in w) sum += Math.max(0, w[k]);
    let r = this.next() * sum, last;
    for (const k in w) { if (w[k] <= 0) continue; last = k; r -= w[k]; if (r <= 0) return k; }
    return last;
  }
}
export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
