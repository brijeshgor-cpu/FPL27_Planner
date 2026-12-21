// Bowls N deliveries at each difficulty stage and reports the distributions the brief asks for.
import { Bowler } from '../src/game/bowling.js';
import { RNG } from '../src/rng.js';
import { PHYSICS } from '../src/config.js';
export function survey(n, score, seed = 7) {
  const b = new Bowler(PHYSICS, new RNG(seed)), o = [];
  for (let i = 0; i < n; i++) o.push(b.next(score)); return o;
}
export function summarise(o) {
  const q = (f, p) => { const v = o.map(f).filter(x => x != null).sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(p * v.length))]; };
  const row = f => [0, 0.1, 0.5, 0.9, 1].map(p => +q(f, p).toFixed(2)), types = {};
  o.forEach(d => types[d.type] = (types[d.type] || 0) + 1);
  let rep = 0; for (let i = 1; i < o.length; i++) if (o[i].type === o[i - 1].type && Math.abs(o[i].mph - o[i - 1].mph) < 3 && Math.abs((o[i].info.bounceX ?? 0) - (o[i - 1].info.bounceX ?? 0)) < 0.15) rep++;
  return { mph: row(d => d.mph), bounceX: row(d => d.info.bounceX), creaseY: row(d => d.info.creaseY), reaction: row(d => d.info.creaseT),
    hitsStumps: +(o.filter(d => d.info.hitsWicket).length / o.length).toFixed(3), leaveable: +(o.filter(d => !d.info.hitsWicket).length / o.length).toFixed(3),
    unreachable: o.filter(d => d.info.creaseY > 1.95 || d.info.creaseT < 0.5).length, nearRepeats: +(rep / o.length).toFixed(3),
    types: Object.fromEntries(Object.entries(types).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +(v / o.length).toFixed(3)])) };
}
if (process.argv[1]?.endsWith('bowling-report.mjs')) {
  const n = +process.argv[2] || 2000;
  console.log(`${n} deliveries a stage; rows are min, 10%, median, 90%, max`);
  for (const s of [0, 25, 50, 100, 150, 200]) console.log(`\nscore ${s}`, summarise(survey(n, s)));
}
