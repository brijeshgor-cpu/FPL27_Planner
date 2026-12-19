// Indicators, voters, party factions, opposition and parliament. Indicators are state
// variables that drift towards a target built from the rest of the state, so shocks
// fade (natural recovery) unless the underlying conditions change.
import { clamp, note, sigmoid, IND_KEYS } from './core.js';
import { GROUPS, FACTIONS, FACTION_MIX, IDEOLOGIES, MANIFESTO } from '../data/world.js';
import { minister } from './cabinet.js';

export function concernScores(s) {
  const e = s.econ, b = s.budget;
  return {
    housing: s.svc.housing, environment: s.svc.environment, education: s.svc.education, health: s.svc.health,
    transport: s.svc.transport, safety: s.svc.safety, services: s.ind.services, economy: s.ind.economy,
    jobs: clamp(50 - (e.unemployment - 5) * 7), prices: clamp(55 - (e.inflation - 2) * 8),
    taxes: clamp(50 - (b.incomeTax - 30) * 3), corp: clamp(50 - (b.corpTax - 25) * 3),
    welfare: clamp(50 + (e.eff.welfare - 9) * 6 - (e.unemployment - 5) * 3),
  };
}

export function groupConcern(s, gid, cs = concernScores(s)) {
  const c = GROUPS[gid].concerns; let v = 0;
  for (const k in c) v += c[k] * cs[k];
  return v;
}

// Each group's view of the government: overall approval, adjusted for how the
// government is doing on that group's own concerns, plus group-specific reactions.
export function groupApprovals(s) {
  const cs = concernScores(s);
  const gc = {}; let mean = 0;
  for (const g in GROUPS) { gc[g] = groupConcern(s, g, cs); mean += GROUPS[g].size * gc[g]; }
  const out = {};
  for (const g in GROUPS) out[g] = clamp(s.ind.approval + 0.55 * (gc[g] - mean) + s.groups[g].shock);
  return out;
}

// Party identification: ideology versus group lean, centred so no ideology gains overall.
export function affinity(s, gid) {
  const L = s.party.lean; let mean = 0;
  for (const g in GROUPS) mean += GROUPS[g].size * L * GROUPS[g].lean;
  return (L * GROUPS[gid].lean - mean) * 0.3;
}

export const manifestoDefs = s => (s.manifesto || []).map(id => MANIFESTO.find(m => m.id === id)).filter(Boolean);

export function manifestoScore(s) {
  const defs = manifestoDefs(s);
  if (!defs.length) return 0.5;
  return defs.reduce((a, m) => a + m.measure(s), 0) / defs.length;
}

// Voting intention. Distinct from approval: it includes party identification, the
// opposition's appeal, credibility, promises kept and time-for-a-change fatigue.
export function votingIntention(s, extra = 0, noise = null) {
  const ga = groupApprovals(s);
  const others = clamp(0.1 + Math.max(0, 45 - s.ind.approval) * 0.002 + Math.max(0, 45 - s.opp.strength) * 0.002, 0.06, 0.25);
  const fatigue = (s.term - 1) * 0.11 + s.termTurn / 60 * 0.08;
  const terms = { cred: (s.cred - 50) / 120, manifesto: (manifestoScore(s) - 0.5) * 0.35, opp: -(s.opp.strength - 50) / 28, fatigue: -fatigue, campaign: s.campaign?.bonus || 0, extra };
  let gov = 0; const byGroup = {};
  for (const g in GROUPS) {
    const n = noise ? noise(g) : 0;
    const x = (ga[g] - 50) / 26 + affinity(s, g) + terms.cred + terms.manifesto + terms.opp + terms.fatigue + terms.campaign + extra + n;
    const p = sigmoid(x);
    byGroup[g] = p * (1 - others) * 100;
    gov += GROUPS[g].size * p;
  }
  gov *= (1 - others);
  return { gov: gov * 100, opp: (1 - others - gov) * 100, oth: others * 100, byGroup, terms, groupApproval: ga };
}

// Seats: cube-law translation between the two main parties; smaller parties are inefficient.
export function seatsFrom(s, vi, r = null) {
  const T = s.parl.total;
  const oth = Math.round(T * (vi.oth / 100) * 0.5 + (r ? r.normal() * 3 : 0));
  const x = vi.gov / (vi.gov + vi.opp);
  const share = Math.pow(x, 2.4) / (Math.pow(x, 2.4) + Math.pow(1 - x, 2.4));
  const gov = Math.round((T - oth) * share + (r ? r.normal() * 6 : 0));
  return { gov: clamp(gov, 0, T - oth), opp: T - oth - clamp(gov, 0, T - oth), oth };
}

export const majority = s => s.parl.gov - (s.parl.total - s.parl.gov); // working majority over all others

export function initFactions(s, r) {
  const mix = FACTION_MIX[s.party.ideology];
  s.factions = Object.entries(mix).map(([id, share]) => ({ id, name: FACTIONS[id].name, share, support: Math.round(r.range(52, 68)) }));
}

export function factionAvg(s) { return s.factions.reduce((a, f) => a + f.share * f.support, 0); }

// A decision's tags move factions that like or dislike them.
export function factionReact(s, tags = [], weight = 1, cause = '') {
  const res = [];
  for (const f of s.factions) {
    const F = FACTIONS[f.id]; let d = 0;
    for (const t of tags) { if (F.likes.includes(t)) d += 4; if (F.dislikes.includes(t)) d -= 5; }
    if (d) { d *= weight; f.support = clamp(f.support + d); res.push({ f: f.name, d }); note(s, 'faction:' + f.id, d, cause); }
  }
  return res;
}

export function indicatorTick(s, r, D) {
  const e = s.econ, I = s.ind;
  const w = { health: 0.25, education: 0.2, transport: 0.15, housing: 0.15, safety: 0.15, environment: 0.1 };
  let sv = 0; for (const k in w) sv += w[k] * s.svc[k];
  I.services = clamp(I.services + (sv - I.services) * 0.5);

  const ecoT = 50 + (e.growth - 1.5) * 7 - Math.abs(e.inflation - 2.2) * 3.5 - (e.unemployment - 5) * 3.5 - Math.max(0, e.deficitPct - 3) * 2.5 - Math.max(0, e.debtRatio - 90) * 0.25 + (e.confidence - 50) * 0.25;
  I.economy = clamp(I.economy + (clamp(ecoT) - I.economy) * 0.3);

  s.strikes = (s.strikes || 0) * 0.9;
  s.unrest = (s.unrest || 0) * 0.92;
  const stT = 62 - (e.unemployment - 5) * 3 - Math.max(0, e.inflation - 3) * 3.5 + (s.svc.safety - 50) * 0.25 + (s.svc.housing - 50) * 0.1 - s.strikes * 3 - s.unrest + (I.approval - 50) * 0.1;
  I.stability = clamp(I.stability + (clamp(stT) - I.stability) * 0.08 * D.drift);

  s.diplo = (s.diplo || 0) * 0.985;
  const fs = minister(s, 'foreign');
  const inT = 45 + (e.eff.defence - 2.2) * 7 + (I.economy - 50) * 0.15 + s.diplo + ((fs?.comp ?? 50) - 50) * 0.12;
  I.influence = clamp(I.influence + (clamp(inT) - I.influence) * 0.04);

  s.honeymoon = (s.honeymoon || 0) * 0.9;
  const cab = Object.values(s.cabinet).map(id => s.people[id]);
  const cabPop = cab.reduce((a, p) => a + p.pop, 0) / Math.max(1, cab.length);
  const fatigue = (s.term - 1) * 3 + (s.termTurn / 60) * 5;
  const taxBite = -(s.budget.incomeTax - 30) * 0.5;
  // Rising expectations: voters judge the level of things and also the change against what
  // they have got used to, so a long run of good results stops lifting approval on its own.
  const X = s.expect || (s.expect = { economy: I.economy, services: I.services, stability: I.stability });
  const apT = 47 + 0.2 * (I.economy - 50) + 0.18 * (I.services - 50) + 0.12 * (I.stability - 50) + 0.05 * (I.influence - 50)
    + 0.3 * (I.economy - X.economy) + 0.3 * (I.services - X.services) + 0.15 * (I.stability - X.stability)
    + (s.cred - 50) * 0.15 + (cabPop - 50) * 0.08 + s.honeymoon - fatigue + taxBite;
  for (const k in X) X[k] += (I[k] - X[k]) * 0.025;
  s.diag.approvalTarget = apT;
  I.approval = clamp(I.approval + (clamp(apT) - I.approval) * 0.1 * D.drift);

  for (const f of s.factions) f.support = clamp(f.support + ((50 + (I.approval - 50) * 0.35) - f.support) * 0.05);
  const maj = majority(s);
  const gap = s.vi ? s.vi.gov - s.vi.opp : 0; // MPs watch the polls: their seats depend on them
  const loT = 0.4 * factionAvg(s) + 0.3 * I.approval + 0.15 * clamp(50 + maj * 0.4) + 0.15 * clamp(50 + gap * 2.5) - (s.parl.grudges || 0) * 1.5 - (s.term - 1) * 2;
  I.loyalty = clamp(I.loyalty + (loT - I.loyalty) * 0.1);

  s.cred = clamp(s.cred + (55 - s.cred) * 0.01);
  for (const g in s.groups) s.groups[g].shock *= 0.92;
}

// The opposition has its own simple life: it gains when the government struggles,
// launches policies, has gaffes and occasionally changes leader.
export function oppositionTick(s, r, D, news) {
  const o = s.opp;
  o.mod *= 0.95;
  const t = D.oppBase + (50 - s.ind.approval) * 0.35 + o.mod;
  o.strength = clamp(o.strength + (t - o.strength) * 0.06, 15, 85);
  if (r.chance(0.16)) {
    const roll = r.next();
    if (o.strength < 40 && s.turn - o.since > 10 && roll < 0.35) {
      o.leader = r.pick(['Ines', 'Callum', 'Rhona', 'Selim', 'Petra', 'Marcus', 'Odette', 'Kofi']) + ' ' + r.pick(['Halloran', 'Whitlock', 'Varga', 'Draycott', 'Sheridan', 'Okafor', 'Belmonte', 'Greaves']);
      o.since = s.turn; o.mod += 7;
      news(`${o.name} elects ${o.leader} as new leader after poor polling`, 'opp', -0.3);
    } else if (roll < 0.6) {
      o.mod += 3; news(r.pick([`${o.name} unveils eye-catching plan on ${r.pick(['housing', 'energy bills', 'childcare', 'rail fares', 'waiting lists'])}`, `${o.leader} lands blows at Leader's Questions`, `${o.name} conference hailed as its best in years`]), 'opp', -0.3);
    } else if (roll < 0.85) {
      o.mod -= 3; news(r.pick([`${o.leader} gaffe: costings of flagship policy "out by billions"`, `${o.name} frontbencher resigns over leaked messages`, `${o.leader} struggles to name the price of a loaf of bread`]), 'opp', 0.3);
    } else {
      o.mod -= 5; news(`Infighting erupts in ${o.name} over its policy direction`, 'opp', 0.4);
    }
  }
}

// Parliamentary votes on controversial measures. Rebels rise with controversy, low
// loyalty and backbench grudges; minor parties support a popular government more.
export function commonsVote(s, r, controversy) {
  const p = s.parl;
  const rebelRate = clamp(controversy * clamp((72 - s.ind.loyalty) / 100, 0.02, 0.6) * (1 + (p.grudges || 0) * 0.06), 0, 0.5);
  const rebels = Math.max(0, Math.round(p.gov * rebelRate + r.normal() * 2.5));
  const othFor = Math.round(p.oth * clamp(0.25 + (s.ind.approval - 50) / 100 - controversy * 0.2 + r.normal() * 0.08, 0, 0.9));
  const ayes = p.gov - rebels + othFor;
  const noes = p.total - ayes;
  const pass = ayes > noes;
  s.diag.lastVote = { controversy, rebelRate: Math.round(rebelRate * 1000) / 10, rebels, othFor, ayes, noes, pass };
  if (!pass) { p.defeats.push(s.turn); }
  return { pass, ayes, noes, rebels };
}

export { IND_KEYS, IDEOLOGIES };
