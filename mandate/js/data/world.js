// Static world data: ideologies, voter groups, party factions, manifesto promises,
// name pools and the fictional media. Everything here is original and fictional.

export const IDEOLOGIES = {
  progressive:  { label: 'Progressive',  lean: -2, blurb: 'Bold public investment, social justice and climate action.' },
  centreleft:   { label: 'Centre-left',  lean: -1, blurb: 'Strong public services paid for by a growing economy.' },
  centrist:     { label: 'Centrist',     lean:  0, blurb: 'Pragmatic, evidence-led government from the middle ground.' },
  centreright:  { label: 'Centre-right', lean:  1, blurb: 'Sound money, enterprise and modernised public services.' },
  conservative: { label: 'Conservative', lean:  2, blurb: 'Low taxes, order, tradition and a smaller state.' },
};

// Starting budget preferences by ideology. Totals are similar, so no ideology starts richer.
export const IDEOLOGY_BUDGET_TILT = {
  progressive:  { incomeTax: +2, corpTax: +3, welfare: +0.6, environment: +0.4, defence: -0.3 },
  centreleft:   { incomeTax: +1, corpTax: +1, health: +0.3, education: +0.2 },
  centrist:     {},
  centreright:  { incomeTax: -1, corpTax: -1, defence: +0.2, welfare: -0.3 },
  conservative: { incomeTax: -2, corpTax: -3, defence: +0.4, welfare: -0.6, environment: -0.2 },
};

// size: share of the electorate. lean: natural affinity, -1 (left) to +1 (right).
// concerns: what each group weighs when judging the government (weights sum to 1).
export const GROUPS = {
  young:      { label: 'Young adults',          size: 0.14, lean: -0.6, concerns: { housing: 0.3, environment: 0.25, education: 0.2, jobs: 0.15, taxes: 0.1 } },
  families:   { label: 'Working families',      size: 0.20, lean:  0.0, concerns: { prices: 0.25, education: 0.2, health: 0.2, taxes: 0.2, housing: 0.15 } },
  pensioners: { label: 'Pensioners',            size: 0.18, lean:  0.5, concerns: { health: 0.35, prices: 0.25, safety: 0.25, taxes: 0.15 } },
  business:   { label: 'Business owners',       size: 0.08, lean:  0.7, concerns: { corp: 0.35, economy: 0.4, transport: 0.15, taxes: 0.1 } },
  public:     { label: 'Public sector workers', size: 0.14, lean: -0.5, concerns: { health: 0.3, education: 0.3, services: 0.4 } },
  rural:      { label: 'Rural communities',     size: 0.10, lean:  0.6, concerns: { safety: 0.25, transport: 0.25, economy: 0.3, taxes: 0.2 } },
  urban:      { label: 'Urban communities',     size: 0.10, lean: -0.3, concerns: { housing: 0.3, transport: 0.3, environment: 0.2, safety: 0.2 } },
  lowincome:  { label: 'Low-income households', size: 0.06, lean: -0.6, concerns: { welfare: 0.4, health: 0.3, housing: 0.3 } },
};

// Faction archetypes. Party composition depends on ideology (FACTION_MIX).
export const FACTIONS = {
  left:      { name: 'Social Justice wing',  likes: ['spend', 'state', 'union', 'welfare'], dislikes: ['cut', 'taxdown', 'market'] },
  greens:    { name: 'Green caucus',          likes: ['green', 'state'], dislikes: ['dirty'] },
  modern:    { name: 'Modernisers',           likes: ['reform', 'tech', 'cautious'], dislikes: ['populist', 'spin'] },
  liberal:   { name: 'Liberal group',         likes: ['liberal', 'integrity', 'reform'], dislikes: ['hardline', 'spin'] },
  hawks:     { name: 'Fiscal hawks',          likes: ['cut', 'cautious'], dislikes: ['spend', 'borrow'] },
  trad:      { name: 'Traditionalists',       likes: ['hardline', 'defence', 'rural'], dislikes: ['liberal'] },
  market:    { name: 'Free Enterprise group', likes: ['market', 'taxdown', 'business'], dislikes: ['taxup', 'state'] },
  order:     { name: 'Law and Order group',   likes: ['hardline', 'defence'], dislikes: ['liberal', 'dovish'] },
};

export const FACTION_MIX = {
  progressive:  { left: 0.4, greens: 0.3, modern: 0.3 },
  centreleft:   { modern: 0.4, left: 0.35, liberal: 0.25 },
  centrist:     { modern: 0.4, liberal: 0.3, hawks: 0.3 },
  centreright:  { hawks: 0.35, modern: 0.35, trad: 0.3 },
  conservative: { trad: 0.4, market: 0.35, order: 0.25 },
};

// Manifesto promises. measure(s) returns progress 0..1 against the state when the term began (s.start).
const clamp01 = x => Math.max(0, Math.min(1, x));
export const MANIFESTO = [
  { id: 'debt',      label: 'Reduce national debt',        detail: 'Debt 5 points lower as a share of GDP',  measure: s => clamp01((s.start.debtRatio - s.econ.debtRatio) / 5) },
  { id: 'health',    label: 'Improve healthcare',          detail: 'Healthcare score up 12 points',           measure: s => clamp01((s.svc.health - s.start.svc.health) / 12) },
  { id: 'jobs',      label: 'Reduce unemployment',         detail: 'Unemployment 1.5 points lower',           measure: s => clamp01((s.start.unemployment - s.econ.unemployment) / 1.5) },
  { id: 'housing',   label: 'Build affordable housing',    detail: 'Housing score up 12 points',              measure: s => clamp01((s.svc.housing - s.start.svc.housing) / 12) },
  { id: 'education', label: 'Improve education',           detail: 'Education score up 12 points',            measure: s => clamp01((s.svc.education - s.start.svc.education) / 12) },
  { id: 'crime',     label: 'Reduce crime',                detail: 'Public safety score up 12 points',        measure: s => clamp01((s.svc.safety - s.start.svc.safety) / 12) },
  { id: 'tax',       label: 'Reduce taxation',             detail: 'Income tax 3 points lower, corporation tax not raised', measure: s => s.budget.corpTax > s.start.corpTax + 0.5 ? 0 : clamp01((s.start.incomeTax - s.budget.incomeTax) / 3) },
  { id: 'transport', label: 'Improve public transport',    detail: 'Transport score up 12 points',            measure: s => clamp01((s.svc.transport - s.start.svc.transport) / 12) },
  { id: 'carbon',    label: 'Reduce carbon emissions',     detail: 'Emissions 15% below the start of the term', measure: s => clamp01((s.start.emissions - s.econ.emissions) / (s.start.emissions * 0.15)) },
  { id: 'growth',    label: 'Increase economic growth',    detail: 'Average growth of 2.2% or more this term', measure: s => clamp01((s.termGrowthAvg - 0.4) / 1.8) },
  { id: 'balance',   label: 'Balance the budget',          detail: 'Deficit under 1% of GDP',                 measure: s => clamp01((s.start.deficitPct - s.econ.deficitPct) / Math.max(0.5, s.start.deficitPct - 1)) },
  { id: 'standing',  label: 'Restore global standing',     detail: 'Global influence up 10 points',           measure: s => clamp01((s.ind.influence - s.start.influence) / 10) },
];

export const ROLES = {
  chancellor: { label: 'Chancellor',            dept: 'Treasury' },
  home:       { label: 'Home Secretary',        dept: 'Home Office' },
  foreign:    { label: 'Foreign Secretary',     dept: 'Foreign Office' },
  health:     { label: 'Health Secretary',      dept: 'Health' },
  education:  { label: 'Education Secretary',   dept: 'Education' },
  defence:    { label: 'Defence Secretary',     dept: 'Defence' },
  transport:  { label: 'Transport Secretary',   dept: 'Transport' },
  environment:{ label: 'Environment Secretary', dept: 'Environment' },
};

export const FIRST = ['Adaeze','Alistair','Amara','Anwen','Arjun','Beatrix','Callum','Cerys','Dalia','Declan','Delphine','Eamon','Edith','Elias','Esme','Farid','Fenella','Gideon','Greer','Hamish','Hester','Idris','Imogen','Ines','Jasper','Jonah','Kasia','Kofi','Laurel','Lorcan','Maren','Marcus','Mina','Nadia','Niall','Odette','Orla','Osei','Petra','Quentin','Rhona','Rufus','Saoirse','Selim','Tamsin','Teodor','Una','Valentina','Wilfred','Yusuf','Zara','Bram','Clio','Darius','Elspeth','Florian','Gwen','Hugo','Isadora','Leopold','Malika','Rosalind','Soren','Thea'];
export const LAST = ['Abernethy','Achebe','Albright','Ashdown','Baptiste','Blackwood','Brennan','Carrow','Castellane','Cheng','Corrigan','Dacre','Delacroix','Draycott','Ellery','Faulkner','Fenwick','Garroway','Halloran','Hartigan','Ilesanmi','Kavanagh','Kestrel','Lindqvist','Lockhart','Maddox','Marchetti','Merrow','Nakamura','Northcote','Okafor','Pemberton','Quill','Radcliffe','Rasmussen','Ravenscroft','Sallow','Seraph','Sheridan','Strand','Thackeray','Underhill','Vance','Varga','Wakeling','Whitlock','Winterbourne','Yardley','Zielinski','Ashworth','Belmonte','Calloway','Dunmore','Everleigh','Fairbairn','Greaves','Holloway','Iverson','Juniper','Kettering'];

export const COUNTRIES = [
  { name: 'Calderra', adj: 'Calderran', capital: 'Port Avel' },
  { name: 'Northmere', adj: 'Northmerian', capital: 'Kingsholm' },
  { name: 'Vessaly', adj: 'Vessalian', capital: 'Arden Cross' },
  { name: 'Ostmark', adj: 'Ostmarkish', capital: 'Halden' },
  { name: 'Albrenne', adj: 'Albrennian', capital: 'St Corin' },
];
export const REGIONS = ['the Northern Uplands', 'the Eastern Fens', 'the Lowland Coast', 'the Midland Valleys', 'the Western Isles', 'the Southern Downs', 'the Iron Belt', 'the River Counties'];
export const FOREIGN = { rival: 'the Ostrian Federation', ally: 'Valmont', partner: 'Kessaria', neighbour: 'Halvard', bloc: 'the Concord of Nations', south: 'Teralia', unstable: 'Draven' };

export const PARTY_NAMES = {
  left: ['Progress Party', 'Labour Alliance', 'Common Future', 'People\'s Union', 'Social Democrats'],
  right: ['National Party', 'Unity Conservatives', 'Liberty Alliance', 'Commonwealth Party', 'Reform & Order'],
  centre: ['New Centre', 'Civic Alliance', 'Forward Party'],
};

export const PARTY_COLOURS = ['#B8434A', '#2F5DA8', '#C9A24B', '#3E8E63', '#7A4FA0', '#D07A2E', '#2E8A8A', '#5C6670'];

// Fictional media. lean: -1 left .. +1 right. kind: broadsheet, tabloid, broadcaster, financial, satire.
export const OUTLETS = [
  { id: 'meridian', name: 'The Meridian', lean: -0.6, kind: 'broadsheet' },
  { id: 'standard', name: 'Daily Sentinel', lean: 0.8, kind: 'tabloid' },
  { id: 'courier', name: 'The National Courier', lean: 0.5, kind: 'broadsheet' },
  { id: 'clarion', name: 'The Morning Clarion', lean: -0.8, kind: 'tabloid' },
  { id: 'ledger', name: 'The Ledger', lean: 0.2, kind: 'financial' },
  { id: 'nbs', name: 'NBS News', lean: 0, kind: 'broadcaster' },
  { id: 'lantern', name: 'The Lantern', lean: 0, kind: 'satire' },
];

export const DIFFICULTY = {
  easy:   { label: 'Relaxed',  start: +6, drift: 0.85, noise: 0.8, oppBase: 44, desc: 'Kinder starting conditions and a weaker opposition.' },
  normal: { label: 'Standard', start: 0,  drift: 1.0,  noise: 1.0, oppBase: 50, desc: 'The intended balance.' },
  hard:   { label: 'Brutal',   start: -6, drift: 1.15, noise: 1.2, oppBase: 56, desc: 'A weaker inheritance, sharper crises and a hungry opposition.' },
};
