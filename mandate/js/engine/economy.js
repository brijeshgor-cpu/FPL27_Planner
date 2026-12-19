// The economic model: a small, internally consistent macro loop. It is plausible,
// not a forecasting model. All rates are annual percentages; money in bn.
import { clamp, note, SVC_KEYS } from './core.js';
import { effComp } from './cabinet.js';

export const BUDGET_KEYS = ['health', 'education', 'defence', 'infrastructure', 'welfare', 'environment'];
export const BASE_SPEND = { health: 7.5, education: 5, defence: 2.2, infrastructure: 2.5, welfare: 9, environment: 0.8 };
export const OTHER_SPEND = 8.5; // pensions, administration and the rest, % of GDP
export const LIMITS = { incomeTax: [15, 50, 0.5], corpTax: [10, 40, 0.5], health: [4, 12, 0.1], education: [3, 8, 0.1], defence: [1, 5, 0.1], infrastructure: [1, 6, 0.1], welfare: [5, 14, 0.1], environment: [0.2, 3, 0.1] };
export const BUDGET_LABEL = { incomeTax: 'Income tax', corpTax: 'Corporation tax', health: 'Healthcare', education: 'Education', defence: 'Defence', infrastructure: 'Infrastructure', welfare: 'Welfare', environment: 'Environment' };

// Revenue: income tax loses yield above 36% (avoidance), corporation tax above 28%.
export function revenue(b, e) {
  const it = b.incomeTax / 100, ct = b.corpTax / 100;
  const inc = e.gdp * it * 0.62 * (1 - 1.1 * Math.max(0, it - 0.36)) * (1 - (e.unemployment - 5) * 0.012);
  const corp = e.gdp * ct * 0.22 * (1 - 1.4 * Math.max(0, ct - 0.28)) * (1 + (e.growth - 1.5) * 0.04);
  const other = e.gdp * (0.135 + (e.inflation - 2) * 0.001);
  return inc + corp + other;
}

export function welfareAuto(b, e) { return b.welfare + clamp((e.unemployment - 5) * 0.35, -1.5, 4); }

export function spending(s, b = s.budget, e = s.econ) {
  const pct = b.health + b.education + b.defence + b.infrastructure + welfareAuto(b, e) + b.environment + OTHER_SPEND;
  const interest = e.debt * e.avgRate / 100;
  const commits = s.commitments.reduce((a, c) => a + c.bn, 0);
  return { total: e.gdp * pct / 100 + interest + commits, interest, commits, pct };
}

export function refreshFinances(s) {
  const e = s.econ;
  e.revenue = revenue(s.budget, e);
  const sp = spending(s);
  e.spending = sp.total; e.interest = sp.interest;
  e.deficit = e.spending - e.revenue;
  e.deficitPct = e.deficit / e.gdp * 100;
  e.debtRatio = e.debt / e.gdp * 100;
}

// Projection for the budget screen: the same formulas, one year ahead, other things equal.
export function projectBudget(s, b) {
  const e = { ...s.econ };
  const rev = revenue(b, e);
  const sp = spending(s, b, e);
  const deficit = sp.total - rev;
  return { revenue: rev, spending: sp.total, interest: sp.interest, deficit, deficitPct: deficit / e.gdp * 100, debtRatio: (e.debt + deficit) / (e.gdp * (1 + (e.growth + e.inflation) / 100)) * 100 };
}

export function econTick(s, r, D) {
  const e = s.econ, b = s.budget;
  for (const k of BUDGET_KEYS) e.eff[k] += (b[k] - e.eff[k]) / 8; // spending takes months to reach the front line

  // Investment builds productive capacity slowly and decays slowly.
  e.prod += ((e.eff.infrastructure - 2.5) * 0.09 + (e.eff.education - 5) * 0.06 + (s.svc.health - 50) * 0.002 + (s.flags.techBoost || 0) * 0.02) / 12;
  e.prod = clamp(e.prod * 0.997, -1.5, 1.5);

  e.global = clamp(e.global * 0.96 + r.normal() * 0.16 * D.noise, -2.5, 2.5);
  e.growthShock *= 0.86; e.infShock *= 0.88; e.unShock *= 0.9;

  const impulse = clamp(e.deficitPct - 2, -4, 6);
  const taxDrag = -(b.incomeTax - 30) * 0.035 - (b.corpTax - 25) * 0.045;
  const conf = (e.confidence - 50) * 0.025;
  const rateDrag = -(e.avgRate - 4) * 0.12 - (e.rate - 3.5) * 0.12;
  const strikes = -(s.strikes || 0) * 0.15;
  const potential = 1.5 + e.prod + e.global * 0.5;
  const target = potential + impulse * 0.22 + taxDrag + conf + rateDrag + e.growthShock + strikes;
  e.growth = clamp(e.growth + (target - e.growth) * 0.22 + r.normal() * 0.07 * D.noise, -7, 8);
  e.potential = potential;

  const uT = clamp(5.2 - (e.growth - 1.6) * 0.9 + e.unShock, 2.5, 18);
  e.unemployment = clamp(e.unemployment + (uT - e.unemployment) * 0.07, 2, 20);

  const iT = 2 + (e.growth - potential) * 0.5 + impulse * 0.12 + e.infShock - (e.rate - 3.5) * 0.15;
  e.inflation = clamp(e.inflation + (iT - e.inflation) * 0.12 + r.normal() * 0.04, -2, 20);

  // The central bank is independent: it sets the policy rate from inflation and the output gap.
  const cb = clamp(2 + 1.3 * (e.inflation - 2) + 0.3 * (e.growth - potential), 0.25, 12);
  e.rate += (cb - e.rate) * 0.1;

  // Markets charge a premium for high debt, large deficits and low credibility. This is
  // what stops unlimited borrowing from being free.
  e.premium = Math.max(0, e.debtRatio - 80) * 0.025 + Math.max(0, e.deficitPct - 4) * 0.35 + Math.max(0, 50 - s.cred) * 0.012;
  e.premium = Math.min(e.premium, 9);
  e.avgRate = clamp(e.avgRate + ((e.rate + e.premium + 0.4) - e.avgRate) / 30, 0.3, 18);

  e.gdp *= 1 + (e.growth + e.inflation) / 1200;

  // Spending commitments made in events run for a number of months.
  for (const c of s.commitments) c.months--;
  s.commitments = s.commitments.filter(c => c.months > 0);

  refreshFinances(s);
  e.debt += e.deficit / 12;
  e.debtRatio = e.debt / e.gdp * 100;

  // Reserves: a contingency fund refilled slowly; events draw on it.
  e.reserves += e.gdp * 0.0004;
  e.reserves = Math.min(e.reserves, e.gdp * 0.015);

  const ch = effComp(s, 'chancellor');
  const cT = 50 + (e.growth - 1.5) * 5 - Math.max(0, e.deficitPct - 3) * 4 - Math.max(0, e.debtRatio - 90) * 0.3 - Math.max(0, e.inflation - 3) * 3 + (ch - 50) * 0.15 - e.premium * 3;
  e.confidence = clamp(e.confidence + (cT - e.confidence) * 0.1);

  // Emissions: growth adds, environmental spending and green policies cut.
  const de = e.growth * 0.3 - 1.0 - (e.eff.environment - 0.8) * 2.5 - (s.green || 0) * 0.6;
  e.emissions *= 1 + de / 1200;
  s.green = (s.green || 0) * 0.995;

  e.termGrowthSum += e.growth; e.termGrowthN++;
  s.termGrowthAvg = e.termGrowthSum / e.termGrowthN;
}

// Spend money from reserves; anything above them is borrowed and costs credibility.
export function spendBn(s, bn, cause) {
  const e = s.econ;
  if (bn <= 0) { e.reserves -= bn; return; }
  const fromRes = Math.min(Math.max(0, e.reserves), bn);
  e.reserves -= fromRes;
  const over = bn - fromRes;
  if (over > 0) {
    e.debt += over;
    const hit = Math.min(4, over / e.gdp * 400);
    s.cred = clamp(s.cred - hit);
    note(s, 'credibility', -hit, `${cause}: ${over.toFixed(1)}bn borrowed beyond reserves`);
  }
  note(s, 'reserves', -bn, cause);
}

export function serviceTargets(s) {
  const e = s.econ, base = s.svcBase, mod = s.svcMod;
  const c = role => (effComp(s, role) - 50);
  const t = Math.tanh;
  return {
    health: base.health + 42 * t(1.5 * (e.eff.health / 7.5 - 1)) + c('health') * 0.18 + mod.health,
    education: base.education + 42 * t(1.5 * (e.eff.education / 5 - 1)) + c('education') * 0.18 + mod.education,
    transport: base.transport + 40 * t(1.3 * (e.eff.infrastructure / 2.5 - 1)) + c('transport') * 0.16 + mod.transport,
    housing: base.housing + 26 * t(1.2 * (e.eff.infrastructure / 2.5 - 1)) + (s.flags.homes || 0) * 2.5 - Math.max(0, e.rate - 4) * 1.5 + mod.housing,
    safety: base.safety + c('home') * 0.22 + (s.ind.stability - 50) * 0.15 + 8 * t(1.2 * (e.eff.welfare / 9 - 1)) + mod.safety,
    environment: base.environment + 40 * t(1.3 * (e.eff.environment / 0.8 - 1)) + c('environment') * 0.15 + (100 - e.emissions) * 0.4 + mod.environment,
  };
}

export function serviceTick(s) {
  const T = serviceTargets(s);
  for (const k of SVC_KEYS) {
    s.svc[k] = clamp(s.svc[k] + (clamp(T[k], 3, 97) - s.svc[k]) * 0.05);
    s.svcMod[k] *= 0.985;
  }
}
