// Simulated players for balancing and fairness tests. Each bot sees the same analytic world the
// game uses and acts at a human-like tempo.
import { Game } from '../src/core/game.js';
import { DIR, STEP } from '../src/core/config.js';
import { transition, search } from '../src/core/pathfind.js';
import { makeRng } from '../src/core/rng.js';

const safe = (g, a, dt, m) => transition(g.getRow, g.p.row, g.p.x, g.t, a, dt, m);

export const BOTS = {
  random: { every: 0.3, decide(g, rng) { return rng.weighted({ [DIR.UP]: 45, [DIR.LEFT]: 15, [DIR.RIGHT]: 15, [DIR.DOWN]: 8, [DIR.STAY]: 17 }) | 0; } },
  aggressive: { every: 0.16, decide() { return DIR.UP; } },
  conservative: {
    every: 0.28,
    decide(g) {
      if (safe(g, DIR.UP, 0.7, 0.25)) return DIR.UP;
      if (g.p.on || g.cam.room(g.p.row) < 1.3) for (const a of [DIR.LEFT, DIR.RIGHT]) if (safe(g, a, 0.6, 0.2)) return a;
      return DIR.STAY;
    },
  },
  riskAware: {
    every: 0.2,
    decide(g) {
      if (safe(g, DIR.UP, 0.35, 0.05)) return DIR.UP;
      if (!safe(g, DIR.STAY, 0.35, 0.05)) for (const a of [DIR.LEFT, DIR.RIGHT, DIR.DOWN]) if (safe(g, a, 0.35, 0.05)) return a;
      return DIR.STAY;
    },
  },
  pathfinder: {
    every: 0.18,
    decide(g) {
      const camY = g.cam.y, sp = g.cam.speed;
      const res = search(g.getRow, g.p.row, g.p.x, g.t, g.p.row + 5, {
        dt: 0.18, maxT: 5, margin: 0.03, maxRow: g.p.row + 5,
        minRowAt: g.mode.zen ? null : (t) => Math.ceil(camY + sp * (t - g.t) + 0.6) });
      if (res.ok && res.path.length) return res.path[0];
      return BOTS.riskAware.decide(g);
    },
  },
};

export function runBot(name, seed, o = {}) {
  const bot = BOTS[name], rng = makeRng(seed ^ 0xA5A5);
  const g = new Game({ mode: o.mode || 'classic', seed, zenLevel: o.zenLevel });
  const maxT = o.maxT ?? 150, maxRow = o.maxRow ?? 600;
  let next = 0;
  g.input(DIR.STAY); // start the run
  while (g.state !== 'dead' && g.t < maxT && g.sc.maxRow < maxRow) {
    if (!g.p.hop && g.t >= next) {
      const a = bot.decide(g, rng);
      if (a !== DIR.STAY) g.input(a);
      next = g.t + bot.every;
    }
    g.step(STEP);
  }
  g.drain();
  return { ...g.summary(), alive: g.state !== 'dead' };
}

export function compare(names, seeds, o = {}) {
  const out = {};
  for (const n of names) {
    const runs = seeds.map((s) => runBot(n, s, o));
    const d = runs.map((r) => r.dist).sort((a, b) => a - b);
    const causes = {};
    for (const r of runs) causes[r.alive ? 'survived' : r.cause] = (causes[r.alive ? 'survived' : r.cause] || 0) + 1;
    out[n] = { mean: +(d.reduce((a, b) => a + b, 0) / d.length).toFixed(1), median: d[d.length >> 1], max: d[d.length - 1],
      score: Math.round(runs.reduce((a, r) => a + r.score, 0) / runs.length), near: +(runs.reduce((a, r) => a + r.near, 0) / runs.length).toFixed(1),
      mult: Math.max(...runs.map((r) => r.bestMult)), causes };
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const n = +(process.argv[2] || 20), mode = process.argv[3] || 'classic';
  const seeds = Array.from({ length: n }, (_, i) => 1000 + i * 7919);
  const t = Date.now();
  console.log(JSON.stringify(compare(Object.keys(BOTS), seeds, { mode }), null, 1));
  console.log('ms', Date.now() - t);
}
