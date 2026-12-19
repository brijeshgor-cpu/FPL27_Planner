// Automated players for balance testing. Each scores options from the qualitative
// shape of their effects (the same data the player sees as hints), not from hidden
// outcomes, so they play roughly like people with different priorities.
import { hintsFor } from '../js/engine/events.js';
import { LIB, budgetReview, projectBudget, minister, winChance, canCallEarly } from '../js/engine/game.js';
import { LIMITS } from '../js/engine/economy.js';

const SVC = ['health', 'education', 'transport', 'housing', 'safety', 'environment'];
const fxOf = o => (typeof o.fx === 'function' ? {} : o.fx || {});
const sumG = g => Object.values(g || {}).reduce((a, b) => a + b, 0);
const svcSum = fx => SVC.reduce((a, k) => a + (fx[k] || 0), 0) + (fx.services || 0) * 3;
const money = fx => (fx.cost || 0) + (fx.annual ? fx.annual[0] * fx.annual[1] / 12 : 0);

const MANI = { health: ['health'], education: ['education'], housing: ['housing', 'homes'], crime: ['safety'], transport: ['transport'], carbon: ['green', 'environment'], standing: ['influence'], growth: ['growth', 'economy'], jobs: ['unemployment'], debt: ['cost'], balance: ['cost'], tax: [] };

export const STRATEGIES = {
  popularity: { label: 'Popularity-first', score: (s, o, fx) => (fx.approval || 0) * 2 + sumG(fx.groups) * 0.3 + (fx.campaign || 0) * 60 - (o.vote ? 0.5 : 0) },
  fiscal: { label: 'Fiscal responsibility', score: (s, o, fx) => -money(fx) * 0.8 + (fx.credibility || 0) * 1.2 + (fx.economy || 0) + (fx.growth || 0) * 4 + (fx.approval || 0) * 0.3 },
  services: { label: 'Public service investment', score: (s, o, fx) => svcSum(fx) * 1.2 + (fx.homes || 0) * 3 + (fx.approval || 0) * 0.4 - money(fx) * 0.08 },
  survival: { label: 'Political survival', score: (s, o, fx) => (fx.loyalty || 0) * 2 + (fx.approval || 0) * 1.2 + (fx.credibility || 0) * 0.5 - (o.vote ? o.vote * 4 : 0) + (o.act === 'resign' ? -50 : 0) + (fx.campaign || 0) * 50 },
  manifesto: { label: 'Manifesto-focused', score: (s, o, fx) => s.manifesto.reduce((a, m) => a + (MANI[m] || []).reduce((b, k) => b + (k === 'cost' ? -money(fx) * 0.4 : k === 'unemployment' ? -(fx[k] || 0) * 8 : (fx[k] || 0)), 0), 0) * 1.5 + (fx.approval || 0) * 0.5 + (o.tags?.includes('taxdown') && s.manifesto.includes('tax') ? 3 : 0) },
  random: { label: 'Random', score: () => 0, random: true },
  hints: { label: 'Balanced (visible hints only)', hintsOnly: true },
  balanced: { label: 'Balanced', score: (s, o, fx) => (fx.approval || 0) + (fx.loyalty || 0) * 0.7 + svcSum(fx) * 0.5 + (fx.economy || 0) + (fx.stability || 0) + (fx.influence || 0) * 0.6 + (fx.credibility || 0) * 0.6 + (fx.growth || 0) * 3 - money(fx) * 0.25 + (fx.campaign || 0) * 40 - (o.vote ? 0.6 : 0) },
};

export function pickOption(s, r, strat, item) {
  const ev = LIB[item.id];
  const S = STRATEGIES[strat];
  if (S.random) return r.int(0, ev.opts.length - 1);
  if (S.hintsOnly) { // what a sensible player can infer from the briefing card alone
    const W = { good: 1, bad: -1.1, warn: -0.35, info: 0 };
    let best = 0, bv = -1e9;
    ev.opts.forEach((o, i) => { if (o.act === 'resign' || o.act === 'election') return; const v = hintsFor(s, o).reduce((a, h) => a + W[h.c], 0) + r.normal() * 0.5; if (v > bv) { bv = v; best = i; } });
    return best;
  }
  let best = 0, bv = -1e9;
  ev.opts.forEach((o, i) => {
    if (o.act === 'resign' || o.act === 'election') return;
    const v = S.score(s, o, fxOf(o)) + r.normal() * 0.6; // people are not perfectly consistent
    if (v > bv) { bv = v; best = i; }
  });
  return best;
}

const step = k => LIMITS[k][2];
export function budgetFor(s, r, strat) {
  const b = { ...s.budget };
  const P = () => projectBudget(s, b);
  const adj = (k, d) => { b[k] = Math.max(LIMITS[k][0], Math.min(LIMITS[k][1], b[k] + d)); };
  switch (strat) {
    case 'popularity': if (P().deficitPct < 5.5) adj('incomeTax', -1); adj('health', 0.2); break;
    case 'fiscal': { let n = 0; while (P().deficitPct > 1 && n++ < 12) { adj('welfare', -0.1); adj('incomeTax', 0.5); adj('defence', -0.05); } break; }
    case 'services': adj('health', 0.4); adj('education', 0.3); adj('infrastructure', 0.2); if (P().deficitPct > 5) adj('incomeTax', 1); break;
    case 'survival': break;
    case 'manifesto': {
      const m = s.manifesto;
      if (m.includes('health')) adj('health', 0.4); if (m.includes('education')) adj('education', 0.35);
      if (m.includes('housing') || m.includes('transport') || m.includes('growth')) adj('infrastructure', 0.35);
      if (m.includes('carbon')) adj('environment', 0.4); if (m.includes('standing')) adj('defence', 0.3);
      if (m.includes('crime')) adj('welfare', 0.2);
      if (m.includes('tax')) adj('incomeTax', -1);
      if (m.includes('debt') || m.includes('balance')) { let n = 0; while (P().deficitPct > 1.5 && n++ < 10) { adj('welfare', -0.1); adj('defence', -0.05); adj('corpTax', 0.5); } }
      break;
    }
    case 'random': for (const k in LIMITS) if (r.chance(0.3)) adj(k, (r.next() - 0.5) * 6 * step(k) * 2); break;
    case 'hints': case 'balanced': {
      const d = P().deficitPct;
      if (d > 3.5) { adj('incomeTax', 0.5); adj('welfare', -0.2); }
      else if (d < 1.5) { adj('health', 0.3); adj('education', 0.2); adj('infrastructure', 0.2); }
      else { adj('health', 0.1); adj('infrastructure', 0.1); }
      break;
    }
  }
  return b;
}

export const MANIFESTO_PREF = {
  popularity: ['health', 'tax', 'housing', 'jobs', 'crime'],
  fiscal: ['debt', 'balance', 'growth', 'jobs', 'standing'],
  services: ['health', 'education', 'transport', 'housing', 'crime'],
  survival: ['jobs', 'growth', 'crime', 'health', 'standing'],
  balanced: ['health', 'growth', 'education', 'jobs', 'carbon'],
  hints: ['health', 'growth', 'education', 'jobs', 'carbon'],
};
