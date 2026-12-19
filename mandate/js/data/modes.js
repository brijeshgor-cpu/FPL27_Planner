// Crisis Mode scenarios and Daily Mandate settings. Each crisis reshapes a fresh
// country, sets a time limit and a goal, and seeds the storyline that caused it.
export const CRISES = [
  { id: 'recession', label: 'Economic recession', blurb: 'Output is falling, firms are failing and unemployment is climbing fast.', turns: 24,
    goal: 'Return growth above 1% with unemployment under 7% and economy above 45.',
    setup: s => { Object.assign(s.econ, { growth: -2.4, unemployment: 8.8, confidence: 28 }); s.econ.growthShock = -1.5; s.ind.economy = 26; s.ind.approval = 42; },
    check: s => s.econ.growth > 1 && s.econ.unemployment < 7 && s.ind.economy > 45 },
  { id: 'debt', label: 'Government debt crisis', blurb: 'Lenders are losing faith. Borrowing costs are soaring and the deficit is out of control.', turns: 24,
    goal: 'Bring the deficit under 3% of GDP and keep the market premium below 1 point.',
    setup: s => { s.econ.debt = s.econ.gdp * 1.32; s.econ.debtRatio = 132; s.budget.health += 0.8; s.budget.welfare += 1.6; s.econ.confidence = 25; s.cred = 34; s.econ.avgRate += 2.4; },
    check: s => s.econ.deficitPct < 3 && s.econ.premium < 1 },
  { id: 'health', label: 'Healthcare collapse', blurb: 'Hospitals are overwhelmed, staff are leaving and waiting lists are at record levels.', turns: 24,
    goal: 'Lift the healthcare score above 55 and keep stability above 45.',
    setup: s => { s.svc.health = 18; s.svcBase.health = 30; s.svcMod.health = -8; s.ind.approval = 40; s.strikes = 2; s.flags.healthStrain = 1; },
    check: s => s.svc.health > 55 && s.ind.stability > 45 },
  { id: 'hung', label: 'Hung parliament', blurb: 'You lead a minority government. Every vote is a negotiation and your party is restless.', turns: 24,
    goal: 'Survive 24 months and lead the opposition in the polls at the end.',
    setup: s => { s.parl.gov = 205; s.parl.oth = 52; s.parl.opp = 193; s.ind.loyalty = 48; s.ind.approval = 44; },
    check: s => s.vi.gov > s.vi.opp },
  { id: 'energy', label: 'National energy crisis', blurb: 'Gas prices have tripled, bills are unaffordable and industry is warning of shutdowns.', turns: 24,
    goal: 'Get inflation under 4% and stability above 50.',
    setup: s => { s.econ.inflation = 9.4; s.econ.infShock = 4; s.ind.stability = 36; s.ind.approval = 41; s.flags.energyCrisis = 1; },
    check: s => s.econ.inflation < 4 && s.ind.stability > 50 },
  { id: 'strikes', label: 'Widespread industrial action', blurb: 'Rail, health and education unions are striking together. The country is grinding to a halt.', turns: 24,
    goal: 'End the strike wave (stability above 55) without the deficit passing 5%.',
    setup: s => { s.strikes = 5; s.ind.stability = 30; s.ind.approval = 39; s.flags.strikeWave = 1; s.econ.inflation = 6.2; },
    check: s => s.ind.stability > 55 && s.econ.deficitPct < 5 },
];

export const DAILY = { turns: 12 };
