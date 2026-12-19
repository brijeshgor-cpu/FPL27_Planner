// Creates a new career. Every random starting condition comes from the seed.
import { Rng } from './rng.js';
import { clamp, SVC_KEYS } from './core.js';
import { IDEOLOGIES, IDEOLOGY_BUDGET_TILT, COUNTRIES, DIFFICULTY, GROUPS, PARTY_NAMES, PARTY_COLOURS } from '../data/world.js';
import { BASE_SPEND, refreshFinances } from './economy.js';
import { initCabinet, refillBench } from './cabinet.js';
import { initFactions, votingIntention, seatsFrom } from './politics.js';

export const SAVE_VERSION = 1;

export function newState(o) {
  const seed = (o.seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
  const r = new Rng(seed);
  const D = DIFFICULTY[o.difficulty || 'normal'];
  const ideo = IDEOLOGIES[o.ideology] ? o.ideology : 'centrist';
  const lean = IDEOLOGIES[ideo].lean;
  const tilt = IDEOLOGY_BUDGET_TILT[ideo];
  const country = r.pick(COUNTRIES);
  const q = (a, b) => r.range(a, b);
  const st = D.start;

  const gdp = q(1300, 2700);
  const debtRatio = clamp(q(45, 110) - st * 1.5, 30, 130);
  const budget = {
    incomeTax: Math.round((30 + q(-3, 3) + (tilt.incomeTax || 0)) * 2) / 2,
    corpTax: Math.round((25 + q(-3, 3) + (tilt.corpTax || 0)) * 2) / 2,
  };
  for (const k in BASE_SPEND) budget[k] = Math.round((BASE_SPEND[k] * q(0.88, 1.1) + (tilt[k] || 0)) * 10) / 10;

  const oppLean = lean > 0 ? -1 - r.int(0, 1) : lean < 0 ? 1 + r.int(0, 1) : r.pick([-1, 1]);
  const oppName = r.pick(oppLean < 0 ? PARTY_NAMES.left : PARTY_NAMES.right);
  const partyName = o.party?.trim() || 'Your Party';
  const s = {
    v: SAVE_VERSION, id: 'c' + seed.toString(36) + Date.now().toString(36).slice(-4), seed, rng: (seed ^ 0x9e3779b9) >>> 0 || 7,
    mode: o.mode || 'campaign', difficulty: o.difficulty || 'normal', created: Date.now(), updated: Date.now(),
    pm: { name: o.name?.trim() || 'The Prime Minister' }, party: { name: partyName, colour: o.colour || '#2F5DA8', ideology: ideo, lean },
    country: { ...country },
    turn: 0, term: 1, termTurn: 0, startYear: 2027, startMonth: r.int(0, 11), phase: 'manifesto',
    econ: {
      gdp, growth: q(-0.6, 3) + st * 0.1, inflation: q(1.2, 6) - st * 0.1, unemployment: q(3.6, 9) - st * 0.15,
      debt: gdp * debtRatio / 100, debtRatio, revenue: 0, spending: 0, deficit: 0, deficitPct: 0, interest: 0,
      reserves: gdp * q(0.004, 0.012), rate: 0, avgRate: 0, premium: 0, confidence: q(38, 62) + st, prod: q(-0.4, 0.4), global: q(-1, 1),
      growthShock: 0, infShock: 0, unShock: 0, emissions: 100, eff: {}, termGrowthSum: 0, termGrowthN: 0, potential: 1.5,
    },
    budget, commitments: [],
    svc: {}, svcBase: {}, svcMod: {},
    ind: { approval: 0, economy: 50, loyalty: 0, services: 50, stability: 0, influence: q(35, 65) + st * 0.5 },
    cred: 58 + st * 0.5, honeymoon: 9, diplo: 0, strikes: 0, unrest: 0, green: 0,
    groups: Object.fromEntries(Object.keys(GROUPS).map(g => [g, { shock: 0 }])),
    opp: { name: oppName, colour: r.pick(PARTY_COLOURS.filter(c => c !== o.colour)), leader: '', lean: oppLean, strength: D.oppBase + q(-8, 8), since: 0, mod: 0 },
    parl: { total: 450, gov: 0, opp: 0, oth: 0, defeats: [], grudges: 0 },
    manifesto: [], start: null, origin: null, termGrowthAvg: 0,
    pending: [], queue: [], qi: 0, cool: {}, fired: {}, flags: {}, tagUse: [], storyActive: {},
    decisions: [], news: [], history: [], log: [], developments: [], termRecords: [], outcome: null,
    reshuffles: [], scandals: 0, brokenVotes: 0, challenges: 0, lastChallenge: -99, nextDyn: null,
    vi: null, seatsProj: null, diag: {}, campaign: null, lastElection: null, ended: null,
  };
  s.econ.rate = clamp(2 + 1.3 * (s.econ.inflation - 2), 0.5, 9);
  s.econ.avgRate = s.econ.rate + 0.6;
  for (const k in BASE_SPEND) s.econ.eff[k] = budget[k];
  for (const k of SVC_KEYS) { s.svcBase[k] = clamp(q(36, 62) + st); s.svcMod[k] = 0; s.svc[k] = s.svcBase[k] + q(-4, 4); }
  s.opp.leader = `${r.pick(['Ines', 'Callum', 'Rhona', 'Selim', 'Petra', 'Marcus', 'Odette', 'Kofi', 'Gwen', 'Hugo'])} ${r.pick(['Halloran', 'Whitlock', 'Varga', 'Draycott', 'Sheridan', 'Okafor', 'Belmonte', 'Greaves', 'Lindqvist'])}`;

  // Parliament: a fresh mandate, with a majority that varies by luck and difficulty.
  const govSeats = Math.round(q(229, 300) + st * 2);
  const oth = r.int(18, 46);
  s.parl.gov = govSeats; s.parl.oth = oth; s.parl.opp = 450 - govSeats - oth;

  refreshFinances(s);
  s.ind.economy = clamp(50 + (s.econ.growth - 1.5) * 7 - Math.abs(s.econ.inflation - 2.2) * 3.5 - (s.econ.unemployment - 5) * 3.5 - Math.max(0, s.econ.deficitPct - 3) * 2.5 + (s.econ.confidence - 50) * 0.25);
  const w = { health: 0.25, education: 0.2, transport: 0.15, housing: 0.15, safety: 0.15, environment: 0.1 };
  s.ind.services = SVC_KEYS.reduce((a, k) => a + w[k] * s.svc[k], 0);
  s.ind.stability = clamp(60 - (s.econ.unemployment - 5) * 3 + q(-8, 8) + st);
  s.ind.approval = clamp(54 + q(-6, 6) + st * 0.5);
  s.ind.loyalty = clamp(66 + q(-8, 8));

  // Seeded state continues from here: the career's own RNG.
  const r2 = { normal: () => r.normal(), pick: a => r.pick(a), range: (a, b) => r.range(a, b), int: (a, b) => r.int(a, b), chance: p => r.chance(p), next: () => r.next(), shuffle: a => r.shuffle(a), weighted: (a, f) => r.weighted(a, f) };
  initCabinet(s, r2); refillBench(s, r2); initFactions(s, r2);
  s.vi = votingIntention(s);
  s.seatsProj = seatsFrom(s, s.vi);
  return s;
}

// Pick a set of promises a fresh government might plausibly run on (for the auto-sim and quick start).
export function suggestManifesto(s, r) {
  const byIdeo = {
    progressive: ['health', 'housing', 'carbon', 'education', 'transport', 'jobs'],
    centreleft: ['health', 'education', 'jobs', 'housing', 'transport', 'carbon'],
    centrist: ['growth', 'health', 'education', 'balance', 'jobs', 'standing'],
    centreright: ['growth', 'debt', 'crime', 'tax', 'jobs', 'health'],
    conservative: ['tax', 'crime', 'debt', 'growth', 'standing', 'balance'],
  }[s.party.ideology];
  return r.shuffle(byIdeo).slice(0, 5);
}
