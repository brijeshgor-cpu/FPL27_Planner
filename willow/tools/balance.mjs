import { playInnings, BOTS } from './bots.mjs';
export function balance(bot, n, from = 1) {
  const L = []; for (let i = 0; i < n; i++) L.push(playInnings(bot, from + i));
  const runs = L.map(i => i.runs).sort((a, b) => a - b), balls = L.reduce((s, i) => s + i.balls, 0), all = L.flatMap(i => i.log), ty = {};
  all.forEach(b => { const t = (ty[b.type] ||= [0, 0, 0]); t[0]++; t[1] += b.runs; t[2] += b.out; });
  return { bot, mean: +(runs.reduce((a, b) => a + b, 0) / n).toFixed(1), median: runs[n >> 1], p90: runs[Math.floor(n * 0.9)], max: runs[n - 1], centuries: runs.filter(r => r >= 100).length / n,
    balls: +(balls / n).toFixed(1), bowled: L.filter(i => i.out === 'bowled').length, caught: L.filter(i => i.out === 'caught').length,
    perBall: { dot: 0, one: 1, four: 4, six: 6 } && Object.fromEntries([[0, 'dot'], [1, 'one'], [4, 'four'], [6, 'six']].map(([r, k]) => [k, +(all.filter(b => !b.out && b.runs === r).length / all.length).toFixed(2)])),
    outRateByType: Object.fromEntries(Object.entries(ty).map(([k, t]) => [k, +(t[2] / t[0]).toFixed(2)])) };
}
if (process.argv[1]?.endsWith('balance.mjs')) {
  const n = +process.argv[2] || 200;
  for (const b of process.argv[3] ? [process.argv[3]] : Object.keys(BOTS)) { const { outRateByType, perBall, ...r } = balance(b, Math.min(n, { skilled: 80, expert: 16 }[b] ?? n)); console.log(JSON.stringify(r), JSON.stringify(perBall), '\n   out rate', JSON.stringify(outRateByType)); }
}
