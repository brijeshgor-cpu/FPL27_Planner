// Flick XI balancing simulations: node tests/sim.mjs [quick]
// Plays headless AI-vs-AI matches with the real physics and rules, and reports balance metrics.
import { createMatch, doFlick, simStep, resolve } from '../src/match.js';
import { chooseSync, LEVELS, STRATEGIES, rng } from '../src/ai.js';
import { FORMATIONS } from '../src/config.js';
import { writeFileSync } from 'fs';

const quick = process.argv.includes('quick');
const N = k => quick ? Math.max(4, Math.round(k / 4)) : k;

function playMatch(opts, A, B, seed) {
  const s = createMatch({ controllers: ['ai', 'ai'], ...opts });
  const R = rng(seed);
  let guard = 0, kickWins = null;
  const firstKick = s.turn;
  while (!s.over && guard++ < 400) {
    const L = s.turn === 0 ? A : B;
    const m = chooseSync(s, L, Math.floor(R() * 1e9));
    doFlick(s, m.id, m.angle, m.power, 0);
    let n = 0; while (!simStep(s)) if (++n > 3000) throw new Error('stuck sim');
    resolve(s);
  }
  return { s, firstKick };
}

function batch(label, opts, A, B, n, seed0 = 1) {
  const t0 = Date.now();
  const r = { label, n, aw: 0, bw: 0, d: 0, goals: 0, flicks: 0, og: 0, bonus: 0, kickW: 0, kickL: 0, firstGoalByKicker: 0, firstGoals: 0, shots: 0, onT: 0, rebound: 0 };
  for (let i = 0; i < n; i++) {
    // alternate sides and first kick so neither strategy gets a structural edge
    const swap = i % 2 === 1;
    const o = { ...opts, first: Math.floor(i / 2) % 2 };
    const { s, firstKick } = playMatch(o, swap ? B : A, swap ? A : B, seed0 + i * 101);
    const w = s.result.winner;
    const aTeam = swap ? 1 : 0;
    if (w === -1) r.d++; else if (w === aTeam) r.aw++; else r.bw++;
    if (w === firstKick) r.kickW++; else if (w === 1 - firstKick) r.kickL++;
    if (s.goalsLog.length) { r.firstGoals++; if (s.goalsLog[0].team === firstKick) r.firstGoalByKicker++; }
    r.goals += s.score[0] + s.score[1]; r.flicks += s.flicksUsed;
    for (const st of s.stats) { r.og += st.ownGoals; r.bonus += st.bonus; r.shots += st.shots; r.onT += st.onTarget; r.rebound += st.reboundGoals; }
  }
  r.secs = (Date.now() - t0) / 1000;
  const f = x => (x / n).toFixed(2);
  console.log(`${label.padEnd(44)} n=${n}  A ${r.aw}-${r.d}-${r.bw} B  goals/m ${f(r.goals)}  flicks/m ${f(r.flicks)}  OG/m ${f(r.og)}  bonus/m ${f(r.bonus)}  kicker W-L ${r.kickW}-${r.kickL}  ${r.secs.toFixed(0)}s`);
  return r;
}

const results = [];
const cheap = (L, cand) => ({ ...L, cand });
for (const size of [3, 5]) {
  console.log(`\n=== ${size}-a-side ===`);
  const base = { size, rules: 'arcade', length: 'ft3' };
  // physics sanity at volume: random play
  results.push(batch(`${size}v: random vs random (flick limit)`, { ...base, length: 'f20' }, STRATEGIES.random, STRATEGIES.random, N(400)));
  // strategy matrix against the advanced tactical player
  const adv = cheap(STRATEGIES.advanced, 60);
  for (const k of ['random', 'direct', 'defensive', 'passing', 'rebound']) results.push(batch(`${size}v: advanced vs ${k}`, base, adv, cheap(STRATEGIES[k], Math.min(STRATEGIES[k].cand, 50)), N(24)));
  // level ladder: each level against the one below
  for (let L = 1; L < 5; L++) {
    results.push(batch(`${size}v: ${LEVELS[L].name} vs ${LEVELS[L - 1].name}`, base, LEVELS[L], LEVELS[L - 1], N(30)));
  }
  results.push(batch(`${size}v: Legendary vs Beginner`, base, LEVELS[4], LEVELS[0], N(16)));
  // formations: each against balanced, same strategy
  for (const f of Object.keys(FORMATIONS[size])) {
    const def = size === 3 ? '1-1' : '2-1-1';
    if (f === def) continue;
    results.push(batch(`${size}v: formation ${f} vs ${def}`, { ...base, formations: [f, def] }, adv, adv, N(16)));
  }
  // tactical rules: bonus frequency
  results.push(batch(`${size}v: tactical, advanced vs passing`, { ...base, rules: 'tactical' }, adv, cheap(STRATEGIES.passing, 50), N(16)));
}
writeFileSync(new URL('../docs/sim-results.json', import.meta.url), JSON.stringify({ when: new Date().toISOString(), quick, results }, null, 1));
