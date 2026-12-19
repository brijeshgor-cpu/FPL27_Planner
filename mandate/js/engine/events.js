// The consequence engine: weighted event selection, effect application with
// ministerial competence, faction reactions, and a queue of delayed consequences
// whose probability is re-evaluated against the state when they fall due.
import { clamp, nudge, note, scaleBn, fmtBn, IND_KEYS, SVC_KEYS, IND_LABEL, SVC_LABEL } from './core.js';
import { spendBn } from './economy.js';
import { effComp, minister, adviceFor } from './cabinet.js';
import { factionReact, commonsVote } from './politics.js';
import { ROLES, REGIONS, FOREIGN, GROUPS, FACTIONS } from '../data/world.js';
import { LIBRARY } from '../data/scenarios/index.js';

export const LIB = Object.fromEntries(LIBRARY.map(e => [e.id, e]));

const val = (x, s, ctx) => (typeof x === 'function' ? x(s, ctx) : x);

export function fill(s, str, ctx = {}) {
  if (!str) return '';
  const m = ctx.m ? s.people[ctx.m] : null, m2 = ctx.m2 ? s.people[ctx.m2] : null;
  const adv = ctx.min ? minister(s, ctx.min) : null;
  const map = {
    country: s.country.name, adj: s.country.adj, capital: s.country.capital, party: s.party.name, pm: s.pm.name,
    opp: s.opp.name, oppLeader: s.opp.leader, region: ctx.region || REGIONS[0], min: adv?.name || 'The minister',
    mname: m?.name || '', mrole: m?.role ? ROLES[m.role].label : 'backbencher', m2name: m2?.name || '', m2role: m2?.role ? ROLES[m2.role].label : '',
    ...FOREIGN,
  };
  return str.replace(/\{(\w+)\}/g, (_, k) => (k in map ? map[k] : `{${k}}`));
}

// ---------- effects ----------
const GOOD_UP = new Set([...IND_KEYS, ...SVC_KEYS, 'credibility', 'growth']);
const FX_LABEL = { ...IND_LABEL, ...SVC_LABEL, credibility: 'Credibility', opposition: 'Opposition strength', growth: 'Growth', inflation: 'Inflation', unemployment: 'Unemployment' };

export function applyFx(s, fxIn, cause, opts = {}) {
  const fx = val(fxIn, s, opts.ctx) || {};
  const out = [];
  const comp = opts.role ? effComp(s, opts.role) : 55;
  const up = 0.75 + comp / 200, down = 1.25 - comp / 200;
  const D = opts.D || { drift: 1 };
  const dr = opts.dr ?? 1; // diminishing returns on repeated policy types
  const scale = (k, d) => {
    const good = (GOOD_UP.has(k) ? d > 0 : d < 0);
    return good ? d * up * dr : d * down * D.drift;
  };
  const push = (k, d) => { if (Math.abs(d) >= 0.05) { out.push({ k, label: FX_LABEL[k] || k, d }); note(s, k, d, cause); } };

  for (const k of IND_KEYS) if (fx[k]) {
    if (k === 'economy') {
      const d = scale(k, fx[k]);
      s.econ.confidence = clamp(s.econ.confidence + d * 1.5);
      const before = s.ind.economy; s.ind.economy = nudge(before, d * 0.6); push(k, s.ind.economy - before);
      continue;
    }
    const d = scale(k, fx[k]); const before = s.ind[k]; s.ind[k] = nudge(before, d); push(k, s.ind[k] - before);
  }
  if (fx.services) for (const k of SVC_KEYS) { const d = scale(k, fx.services); s.svc[k] = nudge(s.svc[k], d); }
  if (fx.services) push('services', scale('services', fx.services));
  for (const k of SVC_KEYS) if (fx[k]) { const d = scale(k, fx[k]); const b = s.svc[k]; s.svc[k] = nudge(b, d); push(k, s.svc[k] - b); }
  if (fx.mod) for (const k in fx.mod) s.svcMod[k] += fx.mod[k] * (fx.mod[k] > 0 ? up : down);
  if (fx.credibility) { const d = scale('credibility', fx.credibility); s.cred = nudge(s.cred, d); push('credibility', d); }
  if (fx.opposition) { const d = fx.opposition * (fx.opposition > 0 ? D.drift : 1); s.opp.mod += d; s.opp.strength = clamp(s.opp.strength + d * 0.5); push('opposition', d); }
  if (fx.growth) { const d = scale('growth', fx.growth); s.econ.growthShock += d; push('growth', d); }
  if (fx.inflation) { s.econ.infShock += fx.inflation; push('inflation', fx.inflation); }
  if (fx.unemployment) { s.econ.unShock += fx.unemployment; push('unemployment', fx.unemployment); }
  if (fx.cost) { const bn = scaleBn(s, fx.cost) * (fx.cost > 0 ? down : 1); spendBn(s, bn, cause); out.push({ k: 'cost', label: fx.cost > 0 ? 'One-off cost' : 'One-off saving', d: -bn, money: true }); }
  if (fx.annual) { const [bn, months] = fx.annual; const v = scaleBn(s, bn); s.commitments.push({ bn: v, months, why: cause }); out.push({ k: 'annual', label: v > 0 ? `Ongoing cost (${Math.round(months / 12 * 10) / 10} yrs)` : 'Ongoing saving', d: -v, money: true, perYear: true }); }
  if (fx.groups) for (const g in fx.groups) { s.groups[g].shock += fx.groups[g]; note(s, 'group:' + g, fx.groups[g], cause); }
  if (fx.strikes) s.strikes = Math.max(0, (s.strikes || 0) + fx.strikes);
  if (fx.unrest) s.unrest = Math.max(0, (s.unrest || 0) + fx.unrest);
  if (fx.green) s.green = (s.green || 0) + fx.green;
  if (fx.diplo) s.diplo = (s.diplo || 0) + fx.diplo;
  if (fx.homes) s.flags.homes = (s.flags.homes || 0) + fx.homes;
  if (fx.tech) s.flags.techBoost = (s.flags.techBoost || 0) + fx.tech;
  if (fx.seats) { const d = Math.max(-s.parl.gov + 1, fx.seats); s.parl.gov += d; s.parl.oth -= d; push('seats', d); }
  if (opts.advisor && (fx.rel || fx.pop)) { const p = s.people[opts.advisor]; if (p) { p.rel = clamp(p.rel + (fx.rel || 0)); p.pop = clamp(p.pop + (fx.pop || 0)); } }
  if (fx.campaign && s.campaign) { s.campaign.bonus += fx.campaign; out.push({ k: 'campaign', label: 'Campaign momentum', d: fx.campaign * 100 }); }
  if (fx.set) Object.assign(s.flags, fx.set);
  if (fx.inc) for (const k in fx.inc) s.flags[k] = (s.flags[k] || 0) + fx.inc[k];
  return out;
}

// Qualitative hints before a decision: no numbers, just the shape of the trade-off.
export function hintsFor(s, o) {
  if (o.hints) return o.hints;
  const fx = typeof o.fx === 'function' ? {} : (o.fx || {});
  const h = [];
  const big = v => Math.abs(v) >= 4;
  if (fx.cost > 0 || fx.annual?.[0] > 0) h.push({ t: (fx.cost || 0) + (fx.annual?.[0] || 0) * 2 > 6 ? 'Expensive' : 'Costs money', c: 'warn' });
  if (fx.cost < 0 || fx.annual?.[0] < 0) h.push({ t: 'Saves money', c: 'good' });
  if (fx.approval > 0) h.push({ t: big(fx.approval) ? 'Popular' : 'Plays well', c: 'good' });
  if (fx.approval < 0) h.push({ t: big(fx.approval) ? 'Unpopular' : 'Some backlash', c: 'bad' });
  if (fx.loyalty < 0 || (o.tags || []).some(t => s.factions.some(f => FACTIONS_DISLIKE(f.id).includes(t)))) h.push({ t: 'Divides the party', c: 'bad' });
  if (o.vote) h.push({ t: o.vote >= 0.6 ? 'Needs a tough vote' : 'Needs a vote', c: 'warn' });
  if (fx.credibility < 0) h.push({ t: 'Credibility risk', c: 'bad' });
  if (fx.economy > 0 || fx.growth > 0) h.push({ t: 'Good for business', c: 'good' });
  if (fx.economy < 0 || fx.growth < 0) h.push({ t: 'Economic drag', c: 'bad' });
  if (fx.influence > 0) h.push({ t: 'Raises standing abroad', c: 'good' });
  if (fx.influence < 0) h.push({ t: 'Costs standing abroad', c: 'bad' });
  if (o.risk) h.push({ t: 'Uncertain outcome', c: 'warn' });
  if (o.later?.length && o.showLater) h.push({ t: 'Long-term consequences', c: 'warn' });
  if (o.hint) h.unshift({ t: o.hint, c: 'info' });
  return h.slice(0, 4);
}
const FACTIONS_DISLIKE = id => FACTIONS[id].dislikes;

// ---------- selection ----------
// Lifetime cap: an event recurs only when the design says recurrence is justified.
export const maxFires = ev => ev.max ?? (ev.recur ? Infinity : ev.once ? 1 : 2);
export function eligible(s, ev, D) {
  if (ev.chain || ev.dyn || ev.campaign) return 0;
  if (ev.once && s.fired[ev.id]) return 0;
  if ((s.fired[ev.id] || 0) >= maxFires(ev)) return 0;
  if ((s.cool[ev.id] ?? -1) > s.turn) return 0;
  if (ev.cond && !ev.cond(s)) return 0;
  if (ev.modes && !ev.modes.includes(s.mode)) return 0;
  let w = val(ev.w ?? 1, s);
  if (w <= 0) return 0;
  const n = s.fired[ev.id] || 0;
  if (n && !ev.recur) w *= Math.pow(0.45, n);
  const recentCats = s.decisions.filter(d => s.turn - d.t <= 2).map(d => d.cat);
  if (recentCats.includes(ev.cat)) w *= 0.45;
  if (ev.story && s.storyActive?.[ev.story] && s.turn - s.storyActive[ev.story] < 4) w *= 0.3;
  return w;
}

export function pickRandomEvent(s, r, D, exclude = new Set()) {
  const pool = [];
  for (const ev of LIBRARY) { if (exclude.has(ev.id)) continue; const w = eligible(s, ev, D); if (w > 0) pool.push({ ev, w }); }
  const tot = pool.reduce((a, x) => a + x.w, 0);
  s.diag.weights = pool.sort((a, b) => b.w - a.w).slice(0, 14).map(x => ({ id: x.ev.id, cat: x.ev.cat, w: Math.round(x.w * 100) / 100, p: Math.round(x.w / tot * 1000) / 10 }));
  s.diag.poolSize = pool.length;
  const pick = r.weighted(pool, x => x.w);
  return pick ? pick.ev : null;
}

// Due consequences: effects are applied; events are re-checked now (eligibility and
// probability against today's state), so later decisions can prevent or worsen them.
export function processPending(s, r, D, news) {
  const due = s.pending.filter(p => p.due <= s.turn);
  s.pending = s.pending.filter(p => p.due > s.turn);
  const fired = [];
  s.diag.pendingChecks = [];
  for (const p of due) {
    if (p.direct) { if (LIB[p.direct] && (!LIB[p.direct].cond || LIB[p.direct].cond(s, p.ctx))) fired.push({ id: p.direct, ctx: p.ctx }); continue; }
    const L = laterDef(p);
    if (!L) continue;
    const prob = clamp(val(L.p ?? 1, s, p.ctx), 0, 1);
    const roll = r.next();
    const ok = roll < prob;
    const target = L.ev ? LIB[L.ev] : null;
    const condOk = (!target?.cond || target.cond(s, p.ctx)) && (!target || (s.fired[target.id] || 0) < maxFires(target));
    s.diag.pendingChecks.push({ what: L.ev || L.note || 'effect', from: p.src.ev, p: Math.round(prob * 100), fired: ok && condOk });
    if (!ok || !condOk) { if (L.averted) news(fill(s, L.averted, p.ctx), 'gov', 0.3, p.src.ev); continue; }
    if (L.fx) {
      const ch = applyFx(s, L.fx, `Later effect of "${LIB[p.src.ev]?.title}"`, { role: LIB[p.src.ev]?.min, D, ctx: p.ctx });
      s.developments.push({ t: s.turn, text: fill(s, L.note || 'A past decision is having an effect', p.ctx), changes: ch, src: p.src.ev });
      if (L.news) news(fill(s, L.news, p.ctx), 'gov', L.tone ?? 0, p.src.ev);
    }
    if (L.ev && target) fired.push({ id: L.ev, ctx: { ...p.ctx, from: p.src.ev } });
  }
  return fired;
}

export function laterDef(p) {
  const ev = LIB[p.src.ev]; if (!ev) return null;
  if (p.src.base) return ev.later?.[p.src.l];
  return ev.opts?.[p.src.o]?.later?.[p.src.l];
}

export function schedule(s, r, evId, oIdx, ctx, base = false) {
  const ev = LIB[evId];
  const list = base ? ev.later : ev.opts[oIdx].later;
  (list || []).forEach((L, l) => {
    const [a, b] = Array.isArray(L.in) ? L.in : [L.in, L.in];
    s.pending.push({ due: s.turn + r.int(a, b), src: { ev: evId, o: oIdx, l, base }, ctx: { ...ctx } });
  });
}

// ---------- presenting and resolving ----------
export function renderEvent(s, item) {
  const ev = LIB[item.id];
  const ctx = { ...item.ctx, min: ev.min };
  const opts = ev.opts.map((o, i) => ({ i, label: fill(s, o.label, ctx), hints: hintsFor(s, o), vote: !!o.vote }));
  const adv = ev.min ? adviceFor(s, ev, ev.opts) : null;
  return {
    id: ev.id, cat: ev.cat, title: fill(s, ev.title, ctx), text: fill(s, val(ev.text, s, ctx), ctx), bg: fill(s, val(ev.bg, s, ctx), ctx),
    min: ev.min, advice: adv && { ...adv, label: fill(s, ev.opts[adv.idx].label, ctx), say: fill(s, ev.say?.[adv.idx] || '', ctx) },
    opts, story: ev.story, followUp: !!item.ctx?.from,
  };
}

export function resolveEvent(s, r, D, item, idx, news, acts) {
  const ev = LIB[item.id];
  const o = ev.opts[idx];
  const ctx = { ...item.ctx, min: ev.min };
  const cause = `${fill(s, ev.title, ctx)}: ${fill(s, o.label, ctx)}`;
  const result = { title: fill(s, ev.title, ctx), choice: fill(s, o.label, ctx), changes: [], vote: null, text: '' };

  // Diminishing returns for repeating the same kind of policy within a year.
  const tag = o.tags?.[0];
  const n = tag ? s.tagUse.filter(x => x.tag === tag && s.turn - x.t < 12).length : 0;
  const dr = Math.pow(0.82, n);
  if (tag) s.tagUse.push({ t: s.turn, tag });
  s.tagUse = s.tagUse.filter(x => s.turn - x.t < 12);

  const advisor = minister(s, ev.min);
  let passed = true;
  if (o.vote) {
    const v = commonsVote(s, r, val(o.vote, s, ctx));
    result.vote = v; passed = v.pass;
  }
  if (passed) {
    result.changes = applyFx(s, o.fx, cause, { role: ev.min, D, dr, ctx, advisor: advisor?.id });
    if (o.act) { const t = acts(o.act, ctx, result); if (t) result.text += t; }
    schedule(s, r, ev.id, idx, ctx);
    factionReact(s, o.tags, 1, cause).forEach(x => result.changes.push({ k: 'faction', label: x.f, d: x.d, faction: true }));
    result.text = fill(s, val(o.out, s, ctx) || '', ctx) + result.text;
  } else {
    const fail = o.fail || { approval: -2, loyalty: -4, credibility: -2 };
    result.changes = applyFx(s, fail, `Defeated in parliament: ${cause}`, { D, ctx });
    result.text = `The measure was defeated ${result.vote.ayes}–${result.vote.noes}, with ${result.vote.rebels} of your own MPs voting against.`;
    news(`Government defeated in parliament over ${fill(s, ev.title, ctx).toLowerCase()}`, 'gov', -0.8, ev.id);
  }

  // A minister whose advice is ignored on a matter of conviction takes it personally.
  if (advisor) {
    const advIdx = adviceFor(s, ev, ev.opts)?.idx;
    if (advIdx === idx) advisor.rel = clamp(advisor.rel + 3);
    else if (o.lean !== undefined && Math.abs(o.lean - advisor.lean) >= 2) {
      advisor.rel = clamp(advisor.rel - 9);
      if (advisor.rel < 25 && advisor.amb > 50) s.pending.push({ due: s.turn + r.int(1, 3), direct: 'dyn-resign-threat', ctx: { m: advisor.id } });
    }
  }

  s.fired[ev.id] = (s.fired[ev.id] || 0) + 1;
  s.cool[ev.id] = s.turn + (ev.cd ?? 18);
  if (ev.story) { s.storyActive = s.storyActive || {}; s.storyActive[ev.story] = s.turn; }
  const impact = result.changes.filter(c => !c.money && !c.faction).reduce((a, c) => a + Math.abs(c.d), 0);
  s.decisions.push({ t: s.turn, id: ev.id, cat: ev.cat, title: result.title, choice: result.choice, impact: Math.round(impact * 10) / 10, passed, story: ev.story, tags: o.tags || [], lean: o.lean });
  if (passed) {
    const h = o.news ? fill(s, val(o.news, s, ctx), ctx) : autoHeadline(s, ev, o, ctx, result);
    const tone = clamp((result.changes.find(c => c.k === 'approval')?.d || 0) / 4 + (o.tone || 0), -1, 1);
    news(h, ev.cat === 'Satire' ? 'satire' : 'gov', tone, ev.id);
  }
  return result;
}

function autoHeadline(s, ev, o, ctx, res) {
  const ap = res.changes.find(c => c.k === 'approval')?.d || 0;
  const l = fill(s, o.label, ctx).replace(/\.$/, '');
  const lower = l.charAt(0).toLowerCase() + l.slice(1);
  if (ap > 2) return `${s.pm.name} wins praise as government moves to ${lower}`;
  if (ap < -2) return `Backlash as ministers ${lower}`;
  return `${fill(s, ev.title, ctx)}: government will ${lower}`;
}

export { GROUPS };
