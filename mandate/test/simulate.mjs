// Automated career simulations for balancing. Usage: node test/simulate.mjs [careers] [--quiet]
// Runs careers across seven strategies, five ideologies and three difficulties, then
// reports career length, election results, challenges, economic stability, extreme
// values, event repetition, delayed consequences, legacy spread and possible exploits.
import * as G from '../js/engine/game.js';
import { Rng } from '../js/engine/rng.js';
import { MANIFESTO } from '../js/data/world.js';
import { STRATEGIES, pickOption, budgetFor, MANIFESTO_PREF } from './strategies.js';
import { writeFileSync } from 'node:fs';

const N = +(process.argv[2] || 1200);
const MAX_MONTHS = 240; // four terms; then the automated PM retires
const strategies = Object.keys(STRATEGIES);
const ideologies = ['progressive', 'centreleft', 'centrist', 'centreright', 'conservative'];
const diffs = ['easy', 'normal', 'normal', 'hard'];

function manifestoFor(s, r, strat) {
  if (strat === 'random' || strat === 'manifesto') return r.shuffle(MANIFESTO.map(m => m.id)).slice(0, 5);
  return MANIFESTO_PREF[strat];
}

function runCareer(i) {
  const r = new Rng(1000 + i);
  const strat = strategies[i % strategies.length];
  const ideology = ideologies[Math.floor(i / strategies.length) % ideologies.length];
  const difficulty = diffs[Math.floor(i / (strategies.length * ideologies.length)) % diffs.length];
  const s = G.newCareer({ name: 'Auto PM', party: 'Test Party', ideology, difficulty, seed: 50000 + i * 7919 });
  G.startTerm(s, manifestoFor(s, r, strat));
  const st = { strat, ideology, difficulty, elections: 0, won: 0, minority: 0, early: 0, extremes: 0, months: 0, budgetsDefeated: 0 };
  let guard = 0;
  while (s.phase !== 'ended' && guard++ < 6000) {
    switch (s.phase) {
      case 'brief': G.choose(s, pickOption(s, r, strat, s.queue[s.qi])); break;
      case 'outcome': case 'quiet': {
        if (s.turn >= MAX_MONTHS) { G.retire(s); break; }
        if (strat === 'survival' && s.termTurn >= 40 && s.turn % 3 === 0 && G.canCallEarly(s) && s.vi.gov - s.vi.opp > 6) { G.callEarly(s); st.early++; break; }
        G.proceed(s);
        if (s.history.length > st.months) { st.months = s.history.length; const h = s.history[s.history.length - 1]; if (Object.values(h.ind).some(v => v <= 5 || v >= 95)) st.extremes++; }
        break;
      }
      case 'budget': { const res = G.submitBudget(s, budgetFor(s, r, strat)); if (!res.pass) st.budgetsDefeated++; break; }
      case 'preelection': G.beginCampaign(s); break;
      case 'campaign': if (s.outcome) G.campaignNext(s); else G.campaignChoose(s, pickOption(s, r, strat, s.queue[s.qi])); break;
      case 'result': st.elections++; if (s.lastElection.result === 'won') st.won++; if (s.lastElection.result === 'minority') st.minority++; G.afterElection(s); break;
      case 'manifesto': G.startTerm(s, manifestoFor(s, r, strat)); break;
      default: throw new Error('Unknown phase ' + s.phase);
    }
  }
  const evCounts = Object.entries(s.fired);
  const nonRecur = evCounts.filter(([id]) => !G.LIB[id]?.recur && !G.LIB[id]?.dyn && !G.LIB[id]?.campaign);
  return {
    ...st, reason: s.ended.reason, score: s.ended.score, title: s.ended.title, turns: s.turn, challenges: s.challenges,
    scandals: s.scandals, confidence: s.lastConfidence !== undefined ? 1 : 0,
    maxRepeat: Math.max(0, ...nonRecur.map(([, n]) => n)), distinct: evCounts.length, decisions: s.decisions.length,
    pendingLeft: s.pending.length,
    growthSd: sd(s.history.map(h => h.g)), infMax: Math.max(...s.history.map(h => h.i)), unMax: Math.max(...s.history.map(h => h.u)), debtEnd: s.econ.debtRatio, debtStart: s.origin.debtRatio,
    approvalEnd: s.ind.approval, parts: s.ended.parts,
  };
}

const sd = a => { if (!a.length) return 0; const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const pct = (a, q) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; };
const f1 = v => Math.round(v * 10) / 10;

// Delayed-consequence accounting needs the engine's diagnostics, so tally them through a hook.
const t0 = Date.now();
const res = [];
for (let i = 0; i < N; i++) { const c = runCareer(i); if (!Number.isFinite(c.score)) console.error('NaN legacy in career', i, JSON.stringify(c.parts)); res.push(c); }
const secs = (Date.now() - t0) / 1000;

const by = (key) => { const o = {}; for (const r of res) (o[r[key]] ||= []).push(r); return o; };
const summary = rows => ({
  n: rows.length,
  monthsAvg: f1(mean(rows.map(r => r.turns))),
  electionWin: f1(100 * rows.reduce((a, r) => a + r.won + r.minority, 0) / Math.max(1, rows.reduce((a, r) => a + r.elections, 0))),
  firstTermSurvive: f1(100 * mean(rows.map(r => (r.turns >= 60 ? 1 : 0)))),
  ousted: f1(100 * mean(rows.map(r => (r.reason === 'ousted' ? 1 : 0)))),
  lost: f1(100 * mean(rows.map(r => (r.reason === 'lost' ? 1 : 0)))),
  retiredAtCap: f1(100 * mean(rows.map(r => (r.reason === 'retired' ? 1 : 0)))),
  challengesPerCareer: f1(mean(rows.map(r => r.challenges))),
  legacy: f1(mean(rows.map(r => r.score))),
  legacySd: f1(sd(rows.map(r => r.score))),
});

const report = {
  careers: N, seconds: secs,
  overall: summary(res),
  byStrategy: Object.fromEntries(Object.entries(by('strat')).map(([k, v]) => [STRATEGIES[k].label, summary(v)])),
  byIdeology: Object.fromEntries(Object.entries(by('ideology')).map(([k, v]) => [k, summary(v)])),
  byDifficulty: Object.fromEntries(Object.entries(by('difficulty')).map(([k, v]) => [k, summary(v)])),
  economy: {
    growthSdAvg: f1(mean(res.map(r => r.growthSd))), inflationMaxP90: f1(pct(res.map(r => r.infMax), 0.9)), unemploymentMaxP90: f1(pct(res.map(r => r.unMax), 0.9)),
    debtChangeAvg: f1(mean(res.map(r => r.debtEnd - r.debtStart))), debtEndP90: f1(pct(res.map(r => r.debtEnd), 0.9)), debtEndP10: f1(pct(res.map(r => r.debtEnd), 0.1)),
  },
  extremes: { monthsWithAnIndicatorAt5or95: f1(100 * res.reduce((a, r) => a + r.extremes, 0) / res.reduce((a, r) => a + r.months, 0)) + '%' },
  repetition: { maxRepeatOfNonRecurringEventP90: pct(res.map(r => r.maxRepeat), 0.9), maxRepeatMax: Math.max(...res.map(r => r.maxRepeat)), distinctEventsAvg: f1(mean(res.map(r => r.distinct))), decisionsAvg: f1(mean(res.map(r => r.decisions))) },
  legacy: {
    p10: pct(res.map(r => r.score), 0.1), p50: pct(res.map(r => r.score), 0.5), p90: pct(res.map(r => r.score), 0.9),
    titles: Object.fromEntries(Object.entries(by('title')).map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1])),
  },
  endings: Object.fromEntries(Object.entries(by('reason')).map(([k, v]) => [k, v.length])),
};

// Exploit check: a strategy that wins too reliably or scores far above the rest.
const strat = Object.entries(report.byStrategy);
const bestWin = strat.sort((a, b) => b[1].electionWin - a[1].electionWin)[0];
const bestLeg = [...strat].sort((a, b) => b[1].legacy - a[1].legacy)[0];
report.flags = [];
if (bestWin[1].electionWin > 80) report.flags.push(`Possible dominant strategy for elections: ${bestWin[0]} wins ${bestWin[1].electionWin}%`);
if (bestLeg[1].legacy - mean(strat.map(x => x[1].legacy)) > 10) report.flags.push(`Possible dominant strategy for legacy: ${bestLeg[0]}`);
const ideoWins = Object.values(report.byIdeology).map(x => x.electionWin);
if (Math.max(...ideoWins) - Math.min(...ideoWins) > 12) report.flags.push(`Ideology imbalance in election win rate: ${ideoWins.join(' / ')}`);
if (report.repetition.maxRepeatMax > 3) report.flags.push('A non-recurring event repeated more than 3 times in one career');

if (!process.argv.includes('--quiet')) console.log(JSON.stringify(report, null, 2));
writeFileSync(new URL('./last-report.json', import.meta.url), JSON.stringify(report, null, 2));
