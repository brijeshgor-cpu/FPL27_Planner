// Industrial action: one template, many sectors. Each sector is a separate scenario
// with its own minister, service and affected voters; repeat strikes become likelier
// if a dispute is settled badly (later consequences).
import { ev, o } from './_h.js';

const SECTORS = [
  ['rail', 'Rail workers', 'Nationwide rail strike', 'transport', 'transport', 'urban', 'The transport minister is requesting additional funding to settle.'],
  ['nurses', 'Nurses', 'Nurses walk out over pay', 'health', 'health', 'pensioners', 'Hospitals will run emergency cover only.'],
  ['teachers', 'Teachers', 'Teachers strike over pay and workload', 'education', 'education', 'families', 'Parents face childcare chaos as schools close.'],
  ['doctors', 'Junior doctors', 'Junior doctors strike for five days', 'health', 'health', 'pensioners', 'Thousands of operations will be cancelled.'],
  ['bins', 'Refuse collectors', 'Rubbish piles up as bin workers strike', 'environment', 'environment', 'urban', 'Rats have been spotted in city centres.'],
  ['border', 'Border staff', 'Border staff strike at ports and airports', 'home', 'safety', 'business', 'Queues of up to eight hours are expected at airports.'],
  ['civil', 'Civil servants', 'Civil service strike halts passports and benefits', 'chancellor', 'safety', 'lowincome', 'Benefit payments may be delayed.'],
  ['lecturers', 'University lecturers', 'Lecturers strike over pensions', 'education', 'education', 'young', 'Students are demanding refunds.'],
  ['firefighters', 'Firefighters', 'Firefighters vote for strike action', 'home', 'safety', 'pensioners', 'The army may be needed to provide fire cover.'],
  ['dockers', 'Dock workers', 'Dock strike threatens supply chains', 'transport', 'transport', 'business', 'Supermarkets warn of empty shelves within a fortnight.'],
];

export default SECTORS.map(([id, who, title, min, svc, group, bg]) => ev('strike-' + id, 'Industrial action', min, title,
  `${who} have announced industrial action after pay negotiations broke down. Their union wants an 8% rise; the Treasury has offered 3%.`,
  [ o('Agree to the 8% pay increase', { annual: [1.4, 36], [svc]: 2, approval: 1, strikes: -1, inflation: 0.1, groups: { public: 4, [group]: 2 } }, { tags: ['union', 'spend'], lean: -1, out: 'The strike is called off. Other unions take note.', later: [{ ev: 'strike-parity', in: [3, 6], p: 0.45 }] }),
    o('Negotiate a phased settlement', { annual: [0.8, 36], [svc]: -1, strikes: 0.5 }, { tags: ['cautious'], risk: true, later: [{ fx: { [svc]: 1, strikes: -1 }, in: [1, 2], p: 0.65, note: `${who} accept a phased deal`, news: `${who} accept phased pay deal`, averted: `${who} reject the phased offer and strike again` }] }),
    o('Reject the demands', { [svc]: -3, approval: -2, strikes: 2, credibility: 1, groups: { public: -4, [group]: -3 } }, { tags: ['hardline', 'cut'], lean: 2, later: [{ ev: 'general-strike', in: [2, 4], p: s => (s.strikes || 0) > 3 ? 0.35 : 0.1 }] }),
    o('Commission an independent pay review', { [svc]: -1, strikes: 0.5, credibility: 1 }, { tags: ['reform', 'cautious'], later: [{ fx: { annual: [1, 36], strikes: -1.5, [svc]: 1 }, in: [3, 5], note: `The pay review body reports on ${who.toLowerCase()}` }] }) ],
  { bg, cd: 30, max: 3, w: s => 0.4 + (s.econ.inflation > 4 ? 0.4 : 0) + (s.flags.strikeWave ? 0.8 : 0) + (s.strikes || 0) * 0.1 }))
.concat([
  ev('strike-parity', 'Industrial action', 'chancellor', 'Other unions demand the same deal',
    'After one group of workers won a large rise, unions across the public sector are demanding parity.',
    [ o('Extend the deal across the public sector', { annual: [6, 36], approval: 2, services: 1, inflation: 0.3, credibility: -2, groups: { public: 6 } }, { tags: ['union', 'spend'], lean: -1 }),
      o('Say that deal was a one-off', { strikes: 1.5, groups: { public: -4 } }, { tags: ['cautious'] }),
      o('Link future rises to productivity reforms', { strikes: 0.5, credibility: 1 }, { tags: ['reform'] }) ],
    { chain: true, max: 3 }),
]);
