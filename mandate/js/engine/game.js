// Public API of the simulation. The UI and the automated tester only call these.
import { clamp, note, rng, dateLabel, SVC_KEYS, IND_KEYS, round1 } from './core.js';
import { Rng, hashString } from './rng.js';
import { DIFFICULTY, GROUPS, MANIFESTO, ROLES, REGIONS } from '../data/world.js';
import { CRISES, DAILY } from '../data/modes.js';
import { newState, suggestManifesto } from './state.js';
import { econTick, serviceTick, refreshFinances, projectBudget, LIMITS, BUDGET_KEYS } from './economy.js';
import { cabinetTick, dismiss, appoint, refillBench, minister, makePerson, reshuffleCost } from './cabinet.js';
import { indicatorTick, oppositionTick, votingIntention, seatsFrom, commonsVote, manifestoScore, manifestoDefs, factionReact, majority } from './politics.js';
import { LIB, processPending, pickRandomEvent, renderEvent, resolveEvent, applyFx } from './events.js';
import { makeNews, roundupNews } from './news.js';
import { snap, legacyParts, legacyTitle, assessment } from './legacy.js';
import { LIBRARY } from '../data/scenarios/index.js';

export const TERM_MONTHS = 60;
const Dof = s => DIFFICULTY[s.difficulty] || DIFFICULTY.normal;
const newsOf = s => makeNews(s, rng(s));

export { LIBRARY };
export function newCareer(opts) {
  const s = newState(opts);
  if (s.mode === 'crisis') {
    const c = CRISES.find(x => x.id === opts.crisis) || CRISES[0];
    c.setup(s); s.crisis = { id: c.id, label: c.label, goal: c.goal, turns: c.turns };
    refreshFinances(s); s.vi = votingIntention(s); s.seatsProj = seatsFrom(s, s.vi);
    s.honeymoon = 2;
  }
  if (s.mode === 'daily') {
    s.daily = { key: opts.dailyKey, turns: DAILY.turns };
    const r = new Rng('daily-seq-' + opts.dailyKey);
    const pool = LIBRARY.filter(e => !e.chain && !e.dyn && !e.campaign && !e.cond);
    s.daily.seq = r.shuffle(pool).slice(0, DAILY.turns).map(e => e.id);
  }
  return s;
}

export function dailyKey(d = new Date()) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function dailySeed(key) { return hashString('mandate-daily-' + key); }

export { suggestManifesto, MANIFESTO, CRISES };

export function startTerm(s, ids) {
  s.manifesto = ids.slice(0, 5);
  s.start = snap(s);
  if (!s.origin) s.origin = snap(s);
  s.econ.termGrowthSum = 0; s.econ.termGrowthN = 0;
  if (s.term > 1) s.honeymoon = 5;
  const news = newsOf(s);
  if (s.term === 1) news(`${s.pm.name} enters office promising "${MANIFESTO.find(m => m.id === ids[0])?.label.toLowerCase()}"`, 'gov', 0.6);
  beginMonth(s);
}

// ---------- month flow ----------
function isBudgetMonth(s) { return s.mode !== 'daily' && s.termTurn > 0 && s.turn % 12 === 3; }

export function beginMonth(s) {
  const r = rng(s), D = Dof(s), news = newsOf(s);
  s.queue = []; s.qi = 0; s.outcome = null;
  const forced = processPending(s, r, D, news);
  if (s.nextDyn) { forced.unshift({ id: s.nextDyn.ev, ctx: { m: s.nextDyn.m, m2: s.nextDyn.m2 } }); s.nextDyn = null; }
  if ((s.econ.debtRatio > 150 || s.econ.premium > 5.5) && (s.fired['dyn-bailout'] || 0) < 3 && s.turn - (s.lastBailout ?? -99) > 18) { forced.unshift({ id: 'dyn-bailout', ctx: {} }); s.lastBailout = s.turn; }
  if (s.forceConfidence) { forced.unshift({ id: 'dyn-confidence', ctx: {} }); s.forceConfidence = false; }
  const seen = new Set();
  for (const f of forced) { if (s.queue.length >= 2) break; if (seen.has(f.id)) continue; seen.add(f.id); s.queue.push(f); }
  if (s.queue.length < 2 && (s.queue.length === 0 || r.chance(0.3))) {
    let ev = null;
    if (s.mode === 'daily' && s.daily.seq[s.turn]) ev = LIB[s.daily.seq[s.turn]];
    else ev = pickRandomEvent(s, r, D, seen);
    if (ev) s.queue.push({ id: ev.id, ctx: { region: r.pick(REGIONS) } });
  }
  s.queue.forEach(q => { if (!q.ctx.region) q.ctx.region = r.pick(REGIONS); });
  s.phase = isBudgetMonth(s) ? 'budget' : s.queue.length ? 'brief' : 'quiet';
  s.updated = Date.now();
}

export function currentEvent(s) { const q = s.queue[s.qi]; return q ? renderEvent(s, q) : null; }

export function choose(s, idx) {
  const r = rng(s), D = Dof(s), news = newsOf(s);
  const item = s.queue[s.qi];
  const res = resolveEvent(s, r, D, item, idx, news, (act, ctx, result) => doAct(s, act, ctx, result));
  s.outcome = res;
  if (s.phase === 'brief') s.phase = 'outcome';
  if (s.ended) s.phase = 'ended';
  return res;
}

// Advance after an outcome: the next briefing, or the end of the month.
export function proceed(s) {
  if (s.phase === 'ended' || s.phase === 'preelection' || s.phase === 'campaign') return;
  if (s.phase === 'budget') { s.phase = s.queue.length ? 'brief' : 'quiet'; return; }
  s.qi++;
  if (s.qi < s.queue.length) { s.phase = 'brief'; s.outcome = null; return; }
  endMonth(s);
}

export function endMonth(s) {
  const r = rng(s), D = Dof(s), news = newsOf(s);
  const prevVi = s.vi && { ...s.vi };
  s.diag.monthStart = { ind: { ...s.ind }, svc: { ...s.svc } };
  econTick(s, r, D);
  serviceTick(s);
  indicatorTick(s, r, D);
  oppositionTick(s, r, D, news);
  const dyn = cabinetTick(s, r);
  if (dyn) s.nextDyn = dyn;
  refreshFinances(s);
  s.vi = votingIntention(s);
  s.seatsProj = seatsFrom(s, s.vi);
  // Record why indicators moved this month (drift towards conditions).
  for (const k of IND_KEYS) note(s, k, s.ind[k] - s.diag.monthStart.ind[k] - s.log.filter(l => l.t === s.turn && l.k === k).reduce((a, l) => a + l.d, 0), 'Monthly drift towards underlying conditions');
  roundupNews(s, r, news, prevVi);
  s.history.push({ t: s.turn, ind: Object.fromEntries(IND_KEYS.map(k => [k, Math.round(s.ind[k])])), svc: Object.fromEntries(SVC_KEYS.map(k => [k, Math.round(s.svc[k])])), g: round1(s.econ.growth), i: round1(s.econ.inflation), u: round1(s.econ.unemployment), d: Math.round(s.econ.debtRatio), def: round1(s.econ.deficitPct), vg: round1(s.vi.gov), vo: round1(s.vi.opp), cred: Math.round(s.cred), res: round1(s.econ.reserves) });
  s.turn++; s.termTurn++;
  s.developments = s.developments.filter(d => s.turn - d.t <= 3);
  refillBench(s, r);

  // Survival: repeated defeats or collapse in support bring a confidence vote.
  const recentDefeats = s.parl.defeats.filter(t => s.turn - t <= 12).length;
  if ((recentDefeats >= 3 || (s.ind.loyalty < 22 && s.ind.approval < 28)) && s.turn - (s.lastConfidence ?? -99) > 9) { s.forceConfidence = true; s.lastConfidence = s.turn; }

  if (s.mode === 'crisis' && s.turn >= s.crisis.turns) return finishCrisis(s);
  if (s.mode === 'daily' && s.turn >= s.daily.turns) return endCareer(s, 'daily');
  if (s.termTurn >= TERM_MONTHS) return callElection(s, false);
  beginMonth(s);
}

// ---------- actions from events ----------
function doAct(s, act, ctx, result) {
  const r = rng(s), news = newsOf(s);
  const p = ctx.m ? s.people[ctx.m] : null;
  switch (act) {
    case 'sack': {
      if (!p?.role) return '';
      const role = p.role;
      const rep = s.bench.map(id => s.people[id]).filter(x => !x.grudge).sort((a, b) => b.comp + b.loy - a.comp - a.loy)[0] || s.people[s.bench[0]];
      dismiss(s, role, rep.id, r);
      news(`${p.name} leaves the cabinet; ${rep.name} becomes ${ROLES[role].label}`, 'gov', -0.2);
      return ` ${rep.name} replaces ${p.name} as ${ROLES[role].label}.`;
    }
    case 'scandal': s.scandals++; return '';
    case 'sackChancellor': case 'sackHealth': {
      const role = act === 'sackChancellor' ? 'chancellor' : 'health';
      return doAct(s, 'sack', { ...ctx, m: s.cabinet[role] }, result);
    }
    case 'relup': if (p) p.rel = clamp(p.rel + 18); return '';
    case 'bluff': {
      if (!p?.role) return '';
      if (r.chance(clamp(p.loy / 100 + 0.15, 0.1, 0.9))) { p.rel = clamp(p.rel + 5); return ` ${p.name} backed down and stays in post.`; }
      const t = doAct(s, 'sack', ctx, result); news(`${p.name} quits the cabinet in protest`, 'party', -0.6); return ` ${p.name} resigned.` + t;
    }
    case 'cutSpend': {
      for (const k of ['health', 'education', 'infrastructure', 'welfare', 'environment', 'defence']) s.budget[k] = Math.round(s.budget[k] * 0.96 * 10) / 10;
      return ' Departmental budgets are cut by 4% from next month.';
    }
    case 'bailout': {
      for (const k of ['health', 'education', 'infrastructure', 'welfare', 'environment', 'defence']) s.budget[k] = Math.max(LIMITS[k][0], Math.round(s.budget[k] * 0.88 * 10) / 10);
      s.budget.incomeTax = Math.min(LIMITS.incomeTax[1], s.budget.incomeTax + 3);
      s.econ.debt -= s.econ.gdp * 0.1; s.econ.premium *= 0.4; s.econ.avgRate -= 1.5;
      return ' The loan arrives with conditions: spending is cut by 12% and income tax rises 3 points.';
    }
    case 'defenceUp': s.budget.defence = Math.min(5, Math.round((s.budget.defence + 0.4) * 10) / 10); return ' Defence spending rises in the budget.';
    case 'byelection': {
      const pr = clamp(0.25 + (s.ind.approval - 42) / 40 + (s.vi.gov - s.vi.opp) / 40 + (result.choice.includes('in person') ? (s.ind.approval > 45 ? 0.1 : -0.1) : 0), 0.05, 0.92);
      s.diag.lastByElection = { p: Math.round(pr * 100) };
      if (r.chance(pr)) { s.ind.loyalty = clamp(s.ind.loyalty + 3); news(`${s.party.name} holds on in by-election`, 'party', 0.4); return ' Your candidate held the seat.'; }
      s.parl.gov--; s.parl.opp++; s.ind.loyalty = clamp(s.ind.loyalty - 5); s.ind.approval = clamp(s.ind.approval - 1);
      news(`By-election shock: ${s.opp.name} seizes safe ${s.party.name} seat`, 'party', -0.8);
      return ' Your party lost the seat.';
    }
    case 'contest': {
      s.challenges++; s.lastChallenge = s.turn;
      const ch = p || { pop: 55, name: 'The challenger' };
      const prob = clamp(1 / (1 + Math.exp(-((s.ind.loyalty - 38) / 9 + (s.ind.approval - 40) / 16 - (ch.pop - 55) / 22 + (s.flags.campaignedHard ? 0.4 : 0)))), 0.05, 0.95);
      s.diag.lastContest = { prob: Math.round(prob * 100), loyalty: Math.round(s.ind.loyalty), approval: Math.round(s.ind.approval), challengerPop: ch.pop };
      if (r.chance(prob)) {
        s.ind.loyalty = clamp(s.ind.loyalty + 10); s.ind.approval = clamp(s.ind.approval + 2);
        if (p) { p.rel = 15; p.grudge = true; if (p.role) { const role = p.role; const rep = s.bench.map(id => s.people[id]).sort((a, b) => b.loy - a.loy)[0]; dismiss(s, role, rep.id, r); } }
        news(`${s.pm.name} sees off leadership challenge`, 'party', 0.6);
        return ` You won the leadership contest (your estimated chance was ${Math.round(prob * 100)}%). ${ch.name} returns to the backbenches.`;
      }
      news(`${s.pm.name} ousted as party leader after dramatic contest`, 'party', -1);
      endCareer(s, 'ousted', ch.name);
      return ` You lost the leadership contest. ${ch.name} will become Prime Minister.`;
    }
    case 'confidence': {
      const v = commonsVote(s, r, 0.35);
      if (v.pass) { s.ind.loyalty = clamp(s.ind.loyalty + 6); news(`Government survives confidence vote ${v.ayes}–${v.noes}`, 'party', 0.3); return ` The government survived, ${v.ayes}–${v.noes}.`; }
      news(`Government loses confidence vote; election called`, 'party', -1);
      callElection(s, true, 'confidence');
      return ` The government lost, ${v.ayes}–${v.noes}. A general election has been called.`;
    }
    case 'election': callElection(s, true); return ' Parliament will be dissolved for a snap election.';
    case 'resign': endCareer(s, 'resigned'); return '';
    case 'brokenVote': s.brokenVotes++; return '';
    default: return '';
  }
}

// ---------- budget ----------
export function budgetLimits() { return LIMITS; }
export { projectBudget, BUDGET_KEYS };

export function budgetReview(s, b) {
  const old = s.budget, pros = [], cons = [];
  const d = k => b[k] - old[k];
  const P = projectBudget(s, b);
  if (d('incomeTax') > 0.4) { cons.push('Higher income tax will hit working families and approval'); pros.push('Raises substantial revenue'); }
  if (d('incomeTax') < -0.4) { pros.push('Tax cut will be popular with families and business'); cons.push('Costs revenue and widens the deficit'); }
  if (d('corpTax') > 0.4) { cons.push('Business confidence and investment will suffer'); }
  if (d('corpTax') < -0.4) { pros.push('Businesses welcome it; investment should rise over time'); }
  for (const k of ['health', 'education', 'infrastructure', 'environment', 'welfare', 'defence']) {
    if (d(k) >= 0.3) pros.push({ health: 'Hospitals improve over the coming months', education: 'Schools improve slowly; productivity gains in years', infrastructure: 'Transport and housing improve; growth later', environment: 'Emissions fall; green groups pleased', welfare: 'Low-income households helped', defence: 'Standing abroad rises' }[k]);
    if (d(k) <= -0.3) cons.push({ health: 'Waiting lists will lengthen; strikes possible', education: 'Schools will decline; long-term skills suffer', infrastructure: 'Projects delayed; future growth weaker', environment: 'Emissions targets slip', welfare: 'Hardship rises; stability may suffer', defence: 'Allies will notice; influence falls' }[k]);
  }
  if (P.deficitPct > 5) cons.push('Markets will worry about a deficit this large: borrowing costs may rise');
  if (P.deficitPct < 1) pros.push('A near-balanced budget will reassure markets');
  if (b.incomeTax > 40) cons.push('At this rate avoidance rises and extra revenue is shrinking');
  return { P, pros, cons, controversy: budgetControversy(s, b) };
}

function budgetControversy(s, b) {
  const o = s.budget; let c = 0;
  c += Math.max(0, b.incomeTax - o.incomeTax) * 0.09 + Math.max(0, b.corpTax - o.corpTax) * 0.05;
  for (const k of BUDGET_KEYS) c += Math.max(0, (o[k] - b[k]) / o[k]) * 1.2;
  const P = projectBudget(s, b);
  c += Math.max(0, P.deficitPct - 5) * 0.06;
  return clamp(c, 0, 1);
}

export function submitBudget(s, b) {
  const r = rng(s), news = newsOf(s), D = Dof(s);
  for (const k in LIMITS) b[k] = clamp(Math.round(b[k] / LIMITS[k][2]) * LIMITS[k][2], LIMITS[k][0], LIMITS[k][1]);
  const o = { ...s.budget };
  const changed = Object.keys(LIMITS).some(k => Math.abs(b[k] - o[k]) > 0.01);
  if (!changed) { s.phase = s.queue.length ? 'brief' : 'quiet'; news(`Chancellor delivers a "steady as she goes" budget`, 'econ', 0); return { pass: true, unchanged: true }; }
  // Markets will not fund a budget with a deficit beyond 10% of GDP: no unlimited borrowing.
  if (projectBudget(s, b).deficitPct > 10) {
    applyFx(s, { credibility: -4, economy: -3, loyalty: -3 }, 'Budget pulled: markets would not fund it', { D });
    news('Budget pulled after bond markets refuse to fund record borrowing', 'econ', -1);
    s.phase = s.queue.length ? 'brief' : 'quiet';
    return { pass: false, markets: true };
  }
  const c = budgetControversy(s, b);
  const v = c > 0.15 ? commonsVote(s, r, c) : { pass: true };
  const tags = [];
  if (b.incomeTax > o.incomeTax + 0.4 || b.corpTax > o.corpTax + 0.4) tags.push('taxup');
  if (b.incomeTax < o.incomeTax - 0.4 || b.corpTax < o.corpTax - 0.4) tags.push('taxdown');
  const spendD = BUDGET_KEYS.reduce((a, k) => a + b[k] - o[k], 0);
  if (spendD > 0.4) tags.push('spend'); if (spendD < -0.4) tags.push('cut');
  if (b.environment > o.environment + 0.2) tags.push('green');
  if (b.defence > o.defence + 0.2) tags.push('defence');
  if (b.welfare > o.welfare + 0.3) tags.push('welfare');
  if (!v.pass) {
    applyFx(s, { approval: -3, loyalty: -5, credibility: -4, economy: -2 }, 'Budget defeated in parliament', { D });
    news(`Budget humiliation: government defeated by ${v.noes - v.ayes} votes`, 'gov', -1);
    s.phase = s.queue.length ? 'brief' : 'quiet';
    return { pass: false, vote: v };
  }
  // Public reaction. Tax rises sting now; spending gains arrive over months (economy.js eff lag).
  const fx = { approval: 0, groups: {} };
  const dIt = b.incomeTax - o.incomeTax, dCt = b.corpTax - o.corpTax;
  fx.approval += -dIt * 1.1 - Math.max(0, dCt) * 0.2;
  fx.groups.families = -dIt * 1.5; fx.groups.young = -dIt * 0.8; fx.groups.business = -dCt * 1.6 - dIt * 0.6;
  const cuts = BUDGET_KEYS.reduce((a, k) => a + Math.min(0, b[k] - o[k]), 0);
  fx.groups.public = (b.health - o.health + b.education - o.education) * 3;
  fx.groups.lowincome = (b.welfare - o.welfare) * 3;
  fx.groups.pensioners = (b.health - o.health) * 2;
  fx.approval += cuts * 0.6;
  const P = projectBudget(s, b);
  fx.credibility = P.deficitPct > 5 ? -3 : P.deficitPct < 2 ? 2 : 0;
  fx.economy = -Math.max(0, dCt) * 0.8 + Math.max(0, -dCt) * 0.6 - Math.max(0, P.deficitPct - 5) * 1.2;
  s.budget = { ...b };
  applyFx(s, fx, 'Annual budget', { D });
  factionReact(s, tags, 0.8, 'Annual budget');
  // Manifesto: raising income tax after promising cuts is a broken promise.
  if (s.manifesto.includes('tax') && dIt > 0.4) { s.cred = clamp(s.cred - 6); s.brokenVotes++; news(`${s.pm.name} accused of breaking election promise on tax`, 'gov', -0.9); }
  refreshFinances(s);
  const hl = tags.includes('taxdown') ? `Tax-cutting budget wins cheers${P.deficitPct > 4 ? ', but economists warn over borrowing' : ''}` : tags.includes('taxup') ? `Tax-raising budget sparks anger${spendD > 0.3 ? ' despite spending boost' : ''}` : spendD > 0.4 ? 'Big-spending budget pledges billions for public services' : spendD < -0.4 ? 'Austerity budget: departments face deep cuts' : 'Budget tweaks leave little to cheer';
  news(hl, 'econ', clamp(fx.approval / 3, -1, 1));
  s.decisions.push({ t: s.turn, id: 'budget', cat: 'Budget', title: 'Annual budget', choice: hl, impact: Math.abs(fx.approval) + Math.abs(spendD) * 2, passed: true, tags });
  s.phase = s.queue.length ? 'brief' : 'quiet';
  return { pass: true, vote: v };
}

// ---------- cabinet management from the UI ----------
export function reshuffle(s, role, pid) {
  const r = rng(s), news = newsOf(s);
  const old = minister(s, role);
  const target = s.people[pid];
  if (target.role) { // swap two serving ministers: cheaper, but still unsettling
    appoint(s, role, pid); s.reshuffles.push(s.turn);
    s.ind.loyalty = clamp(s.ind.loyalty - 1);
    news(`${target.name} and ${old.name} swap jobs in mini-reshuffle`, 'gov', 0);
    return { swapped: true };
  }
  const res = dismiss(s, role, pid, r);
  news(`${old.name} sacked as ${ROLES[role].label}; ${target.name} promoted`, 'gov', -0.2);
  return res;
}
export { reshuffleCost, minister };

// ---------- elections ----------
export function callElection(s, early, reason = 'early') {
  s.phase = 'preelection';
  s.electionReason = early ? reason : 'scheduled';
  s.campaign = null;
  s.queue = []; s.qi = 0;
}

export function canCallEarly(s) { return s.mode === 'campaign' && s.termTurn >= 24 && s.phase !== 'preelection' && s.phase !== 'campaign'; }
export function callEarly(s) { if (canCallEarly(s)) { newsOf(s)(`${s.pm.name} calls snap general election`, 'gov', 0); callElection(s, true, 'snap'); } }

export function electionBrief(s) {
  const defs = manifestoDefs(s);
  const ach = s.decisions.filter(d => d.impact >= 6).sort((a, b) => b.impact - a.impact).slice(0, 4);
  const controversies = s.decisions.filter(d => !d.passed || d.tags?.includes('spin')).slice(-3);
  return {
    vi: s.vi, seats: s.seatsProj, manifesto: defs.map(m => ({ label: m.label, p: m.measure(s) })), achievements: ach,
    controversies, scandals: s.scandals, economy: { growth: s.econ.growth, inflation: s.econ.inflation, unemployment: s.econ.unemployment, debtRatio: s.econ.debtRatio },
    opp: s.opp, winChance: winChance(s),
  };
}

export function beginCampaign(s) {
  const r = rng(s);
  const pool = LIBRARY.filter(e => e.campaign && (!e.cond || e.cond(s)));
  s.campaign = { step: 0, bonus: 0, items: r.shuffle(pool).slice(0, 3).map(e => ({ id: e.id, ctx: {} })) };
  s.queue = s.campaign.items; s.qi = 0; s.phase = 'campaign';
}

export function campaignChoose(s, idx) {
  const res = choose(s, idx);
  s.phase = 'campaign';
  return res;
}
export function campaignNext(s) {
  s.qi++; s.outcome = null;
  if (s.qi >= s.queue.length) { s.phase = 'election'; return runElection(s); }
}

// Monte Carlo estimate of the chance of winning a majority now (for the brief and diagnostics).
export function winChance(s, n = 200) {
  const r = new Rng(hashString('wc' + s.turn + s.seed));
  let win = 0, hung = 0;
  for (let i = 0; i < n; i++) {
    const sw = r.normal() * 0.26 * Dof(s).noise;
    const vi = votingIntention(s, sw, () => r.normal() * 0.15);
    const seats = seatsFrom(s, vi, r);
    if (seats.gov >= 226) win++; else if (seats.gov > seats.opp) hung++;
  }
  return { majority: win / n, hung: hung / n };
}

export function runElection(s) {
  const r = rng(s), news = newsOf(s);
  const swing = r.normal() * 0.26 * Dof(s).noise;
  const vi = votingIntention(s, swing, () => r.normal() * 0.15);
  const seats = seatsFrom(s, vi, r);
  let result;
  if (seats.gov >= 226) result = 'won';
  else if (seats.gov > seats.opp && seats.gov + seats.oth * 0.7 >= 226) result = 'minority';
  else result = 'lost';
  s.diag.lastElection = { swing: round1(swing * 100) / 100, vi: { gov: round1(vi.gov), opp: round1(vi.opp), oth: round1(vi.oth) }, terms: vi.terms, byGroup: Object.fromEntries(Object.entries(vi.byGroup).map(([k, v]) => [k, round1(v)])), seats, result };
  const kept = manifestoDefs(s).filter(m => m.measure(s) >= 0.999).map(m => m.label.toLowerCase());
  s.termRecords.push({ term: s.term, end: s.turn, manifesto: manifestoScore(s), kept, result, seats, vi: { gov: vi.gov, opp: vi.opp, oth: vi.oth } });
  s.lastElection = { seats, vi: { gov: vi.gov, opp: vi.opp, oth: vi.oth }, result, seed: r.int(1, 1e9), term: s.term, prevGov: s.parl.gov };
  if (result === 'lost') {
    news(`${s.opp.name} wins general election; ${s.opp.leader} to become Prime Minister`, 'gov', -1);
    s.phase = 'result';
  } else {
    news(result === 'won' ? `${s.pm.name} returned to office with ${seats.gov - (450 - seats.gov) > 0 ? 'a majority of ' + (seats.gov - (450 - seats.gov)) : 'a slim majority'}` : `Hung parliament: ${s.pm.name} to lead minority government`, 'gov', 0.8);
    s.phase = 'result';
  }
  return s.lastElection;
}

// After the results screen: continue (new term, new manifesto) or end the career.
export function afterElection(s) {
  const le = s.lastElection;
  if (le.result === 'lost') return endCareer(s, 'lost');
  s.parl.gov = le.seats.gov; s.parl.opp = le.seats.opp; s.parl.oth = le.seats.oth; s.parl.defeats = [];
  s.term++; s.termTurn = 0; s.campaign = null;
  s.ind.loyalty = clamp(s.ind.loyalty + (le.result === 'won' ? 14 : 3));
  if (le.result === 'minority') s.flags.minority = 1;
  s.opp.strength = clamp(s.opp.strength - 6); s.opp.mod = 0; s.opp.since = s.turn - 12;
  s.phase = 'manifesto';
}

// ---------- endings ----------
function finishCrisis(s) {
  const c = CRISES.find(x => x.id === s.crisis.id);
  s.crisis.success = !!c.check(s);
  return endCareer(s, 'crisis');
}

export function endCareer(s, reason, successor = null) {
  if (s.ended) return;
  const L = legacyParts(s);
  const [title, sub] = legacyTitle(s, L, reason);
  s.ended = { reason, successor, score: L.score, parts: L.parts, title, sub, text: assessment(s, L, reason), turn: s.turn, date: dateLabel(s) };
  if (s.mode === 'daily') s.ended.dailyScore = dailyScore(s, L);
  if (s.mode === 'crisis') s.ended.crisisSuccess = s.crisis.success;
  s.phase = 'ended';
}

export function retire(s) { endCareer(s, 'retired'); }

export function dailyScore(s, L = legacyParts(s)) {
  const I = s.ind;
  return Math.round(clamp(L.score * 0.5 + (I.approval + I.economy + I.services + I.stability + I.loyalty + I.influence) / 6 * 0.5) * 10);
}

export function provisionalLegacy(s) { const L = legacyParts(s); const [title, sub] = legacyTitle(s, L, null); return { ...L, title, sub }; }

export { dateLabel, LIB, manifestoDefs, majority, GROUPS, ROLES, applyFx };
