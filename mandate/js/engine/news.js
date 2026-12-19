// The media: every headline comes from something that happened in the game. Outlets
// cover stories through their own lean: good news for the government is carried by
// friendly titles, bad news by hostile ones.
import { OUTLETS } from '../data/world.js';

export function makeNews(s, r) {
  return (h, kind = 'gov', tone = 0, src = null) => {
    let outlet;
    if (kind === 'satire') outlet = OUTLETS.find(o => o.id === 'lantern');
    else {
      const lean = s.party.lean / 2; // -1..1
      const cands = OUTLETS.filter(o => o.kind !== 'satire').map(o => {
        const friendly = Math.sign(o.lean) === Math.sign(lean) || o.lean === 0 || lean === 0;
        const fit = tone > 0.2 ? (friendly ? 2 : 0.6) : tone < -0.2 ? (friendly ? 0.6 : 2) : 1;
        return { o, w: fit * (o.kind === 'broadcaster' ? 1.3 : 1) };
      });
      outlet = r.weighted(cands, x => x.w).o;
    }
    s.news.unshift({ t: s.turn, outlet: outlet.name, oid: outlet.id, h, tone: Math.round(tone * 10) / 10, kind, src });
    if (s.news.length > 160) s.news.length = 160;
  };
}

// Monthly round-up stories from the numbers (polls, the economy, services).
export function roundupNews(s, r, news, prev) {
  const vi = s.vi;
  if (prev && Math.abs(vi.gov - prev.gov) > 1.8) news(vi.gov > prev.gov ? `Poll boost for ${s.party.name} as lead ${vi.gov > vi.opp ? 'widens' : 'gap narrows'}` : `${s.opp.name} gains ground in latest polling`, 'poll', vi.gov > prev.gov ? 0.5 : -0.5);
  const e = s.econ;
  if (s.turn % 3 === 0) {
    if (e.growth < 0) news(`Economy shrinks: ${s.country.name} edges towards recession`, 'econ', -0.7);
    else if (e.growth > 2.8) news(`Growth beats forecasts as ${s.country.adj} economy accelerates`, 'econ', 0.6);
    if (e.inflation > 5) news(`Inflation at ${e.inflation.toFixed(1)}%: families feel the squeeze`, 'econ', -0.6);
    if (e.unemployment > 8) news(`Jobless total climbs as unemployment reaches ${e.unemployment.toFixed(1)}%`, 'econ', -0.6);
  }
  if (s.svc.health < 35 && r.chance(0.25)) news('Government faces growing pressure over hospital waiting lists', 'svc', -0.6);
  if (s.ind.loyalty < 35 && r.chance(0.3)) news(`Cabinet divided as backbench unrest grows`, 'party', -0.6);
  if (s.econ.premium > 1.5 && r.chance(0.3)) news(`Bond markets demand higher returns on ${s.country.adj} debt`, 'econ', -0.7);
}
