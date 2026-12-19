// Legacy: separate from popularity and electoral success. It compares the country
// when the player took office with the country they leave, and reads their record.
import { clamp, round1 } from './core.js';
import { manifestoScore } from './politics.js';

export function snap(s) {
  return {
    t: s.turn, debtRatio: s.econ.debtRatio, unemployment: s.econ.unemployment, deficitPct: s.econ.deficitPct, emissions: s.econ.emissions,
    growth: s.econ.growth, inflation: s.econ.inflation, gdp: s.econ.gdp, incomeTax: s.budget.incomeTax, corpTax: s.budget.corpTax,
    influence: s.ind.influence, ind: { ...s.ind }, svc: { ...s.svc }, prod: s.econ.prod, cred: s.cred,
  };
}

export function legacyParts(s) {
  const o = s.origin, I = s.ind, e = s.econ;
  const months = Math.max(1, s.turn);
  const avgGrowth = s.history.length ? s.history.reduce((a, h) => a + h.g, 0) / s.history.length : e.growth;
  const terms = [...s.termRecords.map(t => t.manifesto), ...(s.phase !== 'ended' || !s.termRecords.find(t => t.term === s.term) ? [manifestoScore(s)] : [])];
  const manifesto = terms.length ? terms.reduce((a, b) => a + b, 0) / terms.length : 0.5;
  const pendingBad = s.pending.filter(p => p.src && !p.direct).length;
  const emCut = (o.emissions - e.emissions) / o.emissions;
  const parts = {
    economy: clamp(50 + (I.economy - o.ind.economy) * 1.1 + (avgGrowth - 1.5) * 6 - Math.max(0, e.unemployment - o.unemployment) * 3),
    services: clamp(50 + (I.services - o.ind.services) * 1.5),
    fiscal: clamp(50 - (e.debtRatio - o.debtRatio) * 0.9 - Math.max(0, e.deficitPct - 3) * 4 + (e.deficitPct < 1 ? 5 : 0)),
    stability: clamp(50 + (I.stability - o.ind.stability) * 1.2),
    influence: clamp(50 + (I.influence - o.ind.influence) * 1.2),
    manifesto: clamp(manifesto * 100),
    integrity: clamp(s.cred * 0.75 + 15 - s.scandals * 3 - s.brokenVotes * 1.5),
    longterm: clamp(50 + (e.prod - o.prod) * 25 + emCut * 150 - pendingBad * 1.5 + (s.svc.education - o.svc.education) * 0.4),
  };
  const W = { economy: 0.18, services: 0.18, fiscal: 0.12, stability: 0.1, influence: 0.08, manifesto: 0.14, integrity: 0.1, longterm: 0.1 };
  let score = 0; for (const k in W) score += W[k] * parts[k];
  // Short careers can't build much of a legacy either way: pull towards the middle.
  const conf = Math.min(1, months / 36);
  score = 50 + (score - 50) * (0.5 + 0.5 * conf);
  return { parts, score: Math.round(clamp(score)), avgGrowth, manifesto, emCut, months };
}

export const PART_LABEL = { economy: 'Economic improvement', services: 'Public services', fiscal: 'Fiscal sustainability', stability: 'Social stability', influence: 'International standing', manifesto: 'Promises delivered', integrity: 'Political integrity', longterm: 'Long-term foundations' };

export function legacyTitle(s, L, reason) {
  const P = L.parts, months = L.months;
  const best = Object.entries(P).sort((a, b) => b[1] - a[1])[0][0];
  const reforms = s.decisions.filter(d => d.tags.includes('reform')).length;
  const crises = s.decisions.filter(d => d.impact > 9).length;
  if (months < 18) return ['The Accidental Prime Minister', 'A premiership that ended almost before it began.'];
  if ((reason === 'ousted' || reason === 'confidence') && L.score < 55) return ['The Fallen Leader', 'Brought down by those who put them there.'];
  if (L.score >= 74 && best === 'economy') return ['The Economic Architect', 'Left the economy stronger than they found it.'];
  if (L.score >= 64 && Math.max(P.services, P.stability) >= 68 && P.services >= P.economy) return ["The People's Champion", 'Public services and daily life improved on their watch.'];
  if (L.emCut > 0.3 && L.score >= 60 && P.longterm >= 65) return ['The Green Pioneer', 'Set the country on a cleaner path.'];
  if (P.manifesto < 35 && P.integrity < 45) return ['The Broken Promise', 'Remembered for what was promised, not what was done.'];
  if (crises >= 6 && L.score >= 55) return ['The Crisis Manager', 'Steadied the ship through repeated storms.'];
  if (months >= 108 && L.score < 52) return ['The Great Survivor', 'Stayed in power long after the purpose had faded.'];
  if (reforms >= 8 && reforms / Math.max(1, s.decisions.length) >= 0.18 && L.score >= 55) return ['The Reluctant Reformer', 'Changed more than they ever promised to.'];
  if (P.fiscal < 32 && P.services > 58) return ['The Big Spender', 'Bought better services on borrowed money.'];
  if (P.fiscal > 62 && P.services < 47) return ['The Iron Treasurer', 'Balanced the books, and the public paid for it.'];
  if (L.score >= 62) return ['The Steady Hand', 'Competent, careful and quietly effective.'];
  if (L.score < 38) return ['The Lost Mandate', 'Had the power to change things, and the country went backwards.'];
  return ['The Caretaker', 'Kept the lights on; history will not linger long.'];
}

const pct = v => `${round1(v)}%`;
export function assessment(s, L, reason) {
  const o = s.origin, e = s.econ, yrs = Math.round(L.months / 12 * 10) / 10;
  const won = s.termRecords.filter(t => t.result === 'won').length;
  const out = [];
  out.push(`${s.pm.name} led the ${s.party.name} in government for ${yrs < 1 ? L.months + ' months' : yrs + ' years'}${won ? `, winning ${won === 1 ? 'one general election' : won + ' general elections'}` : ''}.`);
  const end = { lost: 'The premiership ended in defeat at the ballot box.', ousted: 'It ended in a leadership challenge from within the party.', confidence: 'It ended when parliament withdrew its confidence.', resigned: 'It ended in resignation.', retired: 'They chose the moment of their own departure.', crisis: 'Their task was to steer the country out of crisis.', daily: 'A single year in office, under the same conditions every leader faced that day.' }[reason] || '';
  if (end) out.push(end);
  const eco = e.growth > 1.5 && s.ind.economy > o.ind.economy ? 'grew more strongly' : s.ind.economy < o.ind.economy - 8 ? 'weakened markedly' : 'muddled along';
  out.push(`Under their leadership the economy ${eco}: unemployment moved from ${pct(o.unemployment)} to ${pct(e.unemployment)}, and debt from ${Math.round(o.debtRatio)}% to ${Math.round(e.debtRatio)}% of GDP.`);
  const svcD = s.ind.services - o.ind.services;
  out.push(svcD > 6 ? `Public services improved noticeably, with the services index up ${Math.round(svcD)} points.` : svcD < -6 ? `Public services deteriorated, the services index falling ${Math.round(-svcD)} points.` : 'Public services ended roughly where they began.');
  const big = [...s.decisions].sort((a, b) => b.impact - a.impact).slice(0, 3);
  if (big.length) out.push(`The defining calls: ${big.map(d => `choosing to "${d.choice.toLowerCase()}" over ${d.title.toLowerCase()}`).join('; ')}.`);
  const defs = s.termRecords.flatMap(t => t.kept || []);
  if (defs.length) out.push(`Promises kept: ${[...new Set(defs)].join(', ')}.`);
  if (s.scandals >= 3) out.push(`A run of ${s.scandals} ministerial scandals dented the government's reputation for integrity.`);
  if (L.emCut > 0.12) out.push(`Emissions fell by ${Math.round(L.emCut * 100)}%, a legacy that will outlast the headlines.`);
  if (L.parts.longterm < 40) out.push('Several of the bills for these years will fall due on their successors.');
  return out.join(' ');
}
