// MANDATE user interface. Reads the game state and calls the engine API; never
// changes the simulation directly. Plain template strings, re-rendered per view.
import * as G from '../engine/game.js';
import { IND_KEYS, IND_LABEL, SVC_KEYS, SVC_LABEL, fmtBn, round1, dateOf, MONTHS } from '../engine/core.js';
import { IDEOLOGIES, PARTY_COLOURS, DIFFICULTY, MANIFESTO, ROLES, GROUPS, FACTIONS, REGIONS } from '../data/world.js';
import { BUDGET_LABEL, LIMITS } from '../engine/economy.js';
import { groupApprovals, factionAvg } from '../engine/politics.js';
import { PART_LABEL } from '../engine/legacy.js';
import { LIBRARY_STATS } from '../data/scenarios/index.js';
import { spark, lineChart, hemicycle, ring } from './charts.js';
import * as store from './store.js';

const VERSION = '1.0.0';
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const initials = n => esc(String(n).split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase());
const tone = v => (v >= 60 ? 'good' : v >= 40 ? 'warn' : 'bad');
const pct1 = v => `${round1(v)}%`;
const signed = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(Math.round(v * 10 ** d) / 10 ** d);

const I = {
  office: '<path d="M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6"/>',
  cabinet: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c.6-3.4 3-5.4 6-5.4s5.4 2 6 5.4"/><circle cx="17.5" cy="9" r="2.4"/><path d="M16 14.6c2.6.1 4.4 1.9 5 4.6"/>',
  treasury: '<path d="M4 10h16M6 10v8M10 10v8M14 10v8M18 10v8M3 21h18M12 3l9 5H3z"/>',
  news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2"/><path d="M7 9h7M7 12.5h7M7 16h4"/>',
  legacy: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  diag: '<path d="M4 18l5-6 4 3 7-9"/><circle cx="20" cy="6" r="1"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  up: '<path d="M7 14l5-5 5 5"/>', down: '<path d="M7 10l5 5 5-5"/>',
};
const icon = (k, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

// ---------- app state ----------
let S = null;
let screen = 'title';
let view = 'office';
const ui = { setup: null, budget: null, elec: null, sheet: null, diag: false };
try { ui.diag = new URLSearchParams(location.search).has('diag') || store.pref.get('diag') === '1'; } catch {}

function persist() { if (S) store.save(S, G.dateLabel(S)); }
function toast(msg) { document.querySelector('.toast')?.remove(); const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2700); }
function setTheme(t) { if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; store.pref.set('theme', t); }
const themeNow = () => store.pref.get('theme') || 'auto';

// Keep the current career open across a page reload inside the Claude viewer.
try { window.claude?.hot?.snapshot?.(() => ({ id: S?.id || null, view })); } catch {}

// ---------- rendering ----------
function render() {
  document.body.style.setProperty('--party', S?.party.colour || '#2F5DA8');
  if (screen === 'title') return renderTitle();
  if (screen === 'setup') return renderSetup();
  if (!S) { screen = 'title'; return renderTitle(); }
  if (S.phase === 'ended') return renderEnd();
  if (S.phase === 'result') return renderElection();
  if (S.phase === 'manifesto' && S.term > 1) return renderManifestoScreen();
  renderGame();
}

// ---------- title ----------
function renderTitle() {
  const saves = store.listSaves();
  const last = saves.find(x => !x.ended);
  app.innerHTML = `<div class="title screen">
    ${chamberArt()}
    <div class="hero fadein">
      <div class="wordmark">MAND<b>A</b>TE</div>
      <p class="tagline">Power is temporary. Your decisions aren’t.</p>
      <div class="menu">
        ${last ? `<button class="btn primary" data-a="continue" data-id="${esc(last.id)}">Continue<small>${esc(last.pm)} · ${esc(last.label || '')}</small></button>` : ''}
        <button class="btn ${last ? '' : 'primary'}" data-a="new" data-mode="campaign">New career<small>Campaign</small></button>
        <button class="btn" data-a="new" data-mode="crisis">Crisis Mode<small>24 months</small></button>
        <button class="btn" data-a="new" data-mode="daily">Daily Mandate<small>${esc(G.dailyKey())}</small></button>
        ${saves.length ? `<button class="btn" data-a="loads">Saved careers<small>${saves.length}</small></button>` : ''}
        <button class="btn" data-a="import">Import a save</button>
      </div>
    </div>
    <div class="foot"><span>${LIBRARY_STATS.playable} scenarios · ${LIBRARY_STATS.storylines} storylines · all characters fictional</span>
      <span><button data-a="theme">Theme: ${esc(themeNow())}</button> · <button data-a="ver">v${VERSION}${ui.diag ? ' · diagnostics on' : ''}</button></span></div>
  </div>`;
}
function chamberArt() {
  const pts = []; const rows = 9;
  for (let r = 0; r < rows; r++) { const rad = 120 + r * 26, n = Math.round(14 + r * 3.4); for (let j = 0; j < n; j++) { const a = Math.PI * (j / (n - 1)); pts.push([400 + rad * Math.cos(a), 420 - rad * Math.sin(a), r, j / n]); } }
  return `<svg class="chamber-art" viewBox="0 0 800 440" aria-hidden="true">${pts.map(([x, y, r, f]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="${f < 0.55 ? '#C9AE73' : '#2B4161'}" opacity="${(0.35 + r * 0.07).toFixed(2)}"/>`).join('')}<rect x="372" y="380" width="56" height="40" rx="4" fill="#C9AE73" opacity=".5"/></svg>`;
}

// ---------- new career setup ----------
function startSetup(mode) {
  const daily = mode === 'daily';
  ui.setup = { step: 1, mode, name: '', party: '', colour: PARTY_COLOURS[1], ideology: daily ? 'centrist' : 'centreleft', difficulty: 'normal', crisis: G.CRISES[0].id, seed: daily ? G.dailySeed(G.dailyKey()) : rand32(), picks: [] };
  screen = 'setup'; render();
}
const rand32 = () => (Math.random() * 2 ** 32) >>> 0;
function previewState() {
  const u = ui.setup;
  return G.newCareer({ name: u.name, party: u.party, colour: u.colour, ideology: u.ideology, difficulty: u.difficulty, seed: u.seed, mode: u.mode, crisis: u.crisis, dailyKey: G.dailyKey() });
}
function renderSetup() {
  const u = ui.setup;
  const steps = `<div class="steps">${[1, 2, 3].map(i => `<i class="${i <= u.step ? 'on' : ''}"></i>`).join('')}</div>`;
  const head = (t, sub) => `<header><button class="btn ghost" data-a="${u.step === 1 ? 'home' : 'sback'}" aria-label="Back">${icon('back')}</button><div><div class="label">${esc({ campaign: 'New career', crisis: 'Crisis Mode', daily: 'Daily Mandate ' + G.dailyKey() }[u.mode])}</div><h2>${t}</h2>${sub ? `<p class="muted" style="margin:4px 0 0">${sub}</p>` : ''}</div></header>${steps}`;
  let body = '';
  if (u.step === 1) {
    body = `${head('Your political career', u.mode === 'daily' ? 'Everyone plays the same country and the same challenges today. Only your name is yours.' : 'Who you are and what you stand for.')}
      <div class="card">
        <div class="field"><label for="f-name">Prime Minister’s name</label><input class="input" id="f-name" autocomplete="off" maxlength="40" placeholder="e.g. Eleanor Marsh" value="${esc(u.name)}"></div>
        <div class="field"><label for="f-party">Party name</label><input class="input" id="f-party" autocomplete="off" maxlength="40" placeholder="e.g. Civic Union" value="${esc(u.party)}"></div>
        <div class="field"><label>Party colour</label><div class="swatches">${PARTY_COLOURS.map(c => `<button data-a="colour" data-v="${c}" aria-label="Colour ${c}" aria-pressed="${u.colour === c}" style="background:${c}"></button>`).join('')}</div></div>
        ${u.mode === 'daily' ? '' : `<div class="field"><label>Political ideology</label><div class="ideo">${Object.entries(IDEOLOGIES).map(([k, v]) => `<button data-a="ideo" data-v="${k}" aria-pressed="${u.ideology === k}"><b>${v.label}</b><span>${v.blurb}</span></button>`).join('')}</div>
          <p class="xs" style="margin-top:8px">Ideology shapes your voters, your party’s factions and what they expect. None has an in-built advantage.</p></div>
        <div class="field"><label>Difficulty</label><div class="seg">${Object.entries(DIFFICULTY).map(([k, v]) => `<button data-a="diff" data-v="${k}" aria-pressed="${u.difficulty === k}">${v.label}</button>`).join('')}</div><p class="xs" style="margin-top:6px">${esc(DIFFICULTY[u.difficulty].desc)}</p></div>`}
        ${u.mode === 'crisis' ? `<div class="field"><label>Crisis</label><div class="ideo">${G.CRISES.map(c => `<button data-a="crisis" data-v="${c.id}" aria-pressed="${u.crisis === c.id}"><b>${esc(c.label)}</b><span>${esc(c.blurb)}</span></button>`).join('')}</div></div>` : ''}
      </div>
      <div class="sticky-actions"><button class="btn primary" data-a="s2">See the country you inherit</button></div>`;
  } else if (u.step === 2) {
    const p = previewState();
    u.preview = p;
    const maj = p.parl.gov - (450 - p.parl.gov);
    body = `${head(`The ${esc(p.country.adj)} inheritance`, `${esc(p.country.name)}, capital ${esc(p.country.capital)}. ${u.mode === 'crisis' ? esc(G.CRISES.find(c => c.id === u.crisis).goal) : 'Every new career deals a different hand.'}`)}
      <div class="card">
        <div class="facts">
          <div><span class="label">Growth</span><b>${pct1(p.econ.growth)}</b></div>
          <div><span class="label">Inflation</span><b>${pct1(p.econ.inflation)}</b></div>
          <div><span class="label">Unemployment</span><b>${pct1(p.econ.unemployment)}</b></div>
          <div><span class="label">National debt</span><b>${Math.round(p.econ.debtRatio)}% <small class="xs">of GDP</small></b></div>
          <div><span class="label">Deficit</span><b>${pct1(p.econ.deficitPct)}</b></div>
          <div><span class="label">Majority</span><b>${maj > 0 ? maj : 'None'}</b></div>
          <div><span class="label">Public services</span><b>${Math.round(p.ind.services)}</b></div>
          <div><span class="label">Social stability</span><b>${Math.round(p.ind.stability)}</b></div>
        </div>
        <p class="muted" style="margin:16px 0 0">The opposition is the <b>${esc(p.opp.name)}</b>, led by ${esc(p.opp.leader)}. ${p.ind.services < 45 ? 'Public services are already under strain.' : p.econ.debtRatio > 95 ? 'The public finances leave little room.' : p.econ.growth < 0.8 ? 'The economy is sluggish.' : 'The economy is in reasonable shape, for now.'}</p>
      </div>
      <div class="sticky-actions">${u.mode === 'daily' ? '' : `<button class="btn" data-a="reroll">Different country</button>`}<button class="btn primary" data-a="s3">Write the manifesto</button></div>`;
  } else {
    body = `${head('Your manifesto', 'Choose five promises. They are measured and tracked; voters will remember.')}
      ${manifestoPicker(u.picks, u.preview)}
      <div class="sticky-actions"><span class="muted" style="margin-right:auto;align-self:center">${u.picks.length} of 5 chosen</span><button class="btn primary" data-a="enter" ${u.picks.length === 5 ? '' : 'disabled'}>Enter office</button></div>`;
  }
  app.innerHTML = `<div class="screen setup"><div class="wrap fadein" style="max-width:820px">${body}</div></div>`;
}
function manifestoPicker(picks, s) {
  return `<div class="grid g2">${MANIFESTO.map(m => `<button class="promise" data-a="pick" data-v="${m.id}" aria-pressed="${picks.includes(m.id)}"><b>${esc(m.label)}</b><span>${esc(m.detail)}${s ? ' · ' + esc(startingNote(m.id, s)) : ''}</span></button>`).join('')}</div>`;
}
function startingNote(id, s) {
  const e = s.econ;
  return { debt: `now ${Math.round(e.debtRatio)}%`, health: `score ${Math.round(s.svc.health)}`, jobs: `now ${pct1(e.unemployment)}`, housing: `score ${Math.round(s.svc.housing)}`, education: `score ${Math.round(s.svc.education)}`, crime: `score ${Math.round(s.svc.safety)}`, tax: `now ${s.budget.incomeTax}%`, transport: `score ${Math.round(s.svc.transport)}`, carbon: 'from today', growth: `now ${pct1(e.growth)}`, balance: `deficit ${pct1(e.deficitPct)}`, standing: `now ${Math.round(s.ind.influence)}` }[id];
}

function renderManifestoScreen() {
  ui.picks ||= [];
  app.innerHTML = `<div class="screen setup"><div class="wrap fadein" style="max-width:820px">
    <header><div><div class="label">Term ${S.term} · ${esc(G.dateLabel(S))}</div><h2>A new manifesto</h2><p class="muted" style="margin:4px 0 0">You have a fresh mandate. Choose five promises for the next five years; progress is measured from today.</p></div></header>
    ${manifestoPicker(ui.picks, S)}
    <div class="sticky-actions"><span class="muted" style="margin-right:auto;align-self:center">${ui.picks.length} of 5 chosen</span><button class="btn primary" data-a="newterm" ${ui.picks.length === 5 ? '' : 'disabled'}>Begin term ${S.term}</button></div>
  </div></div>`;
}

// ---------- game shell ----------
function renderGame() {
  const views = { office: renderOffice, cabinet: renderCabinet, treasury: renderTreasury, news: renderNews, legacy: renderLegacy };
  if (!views[view]) view = 'office';
  const d = dateOf(S);
  const badge = { treasury: S.phase === 'budget', office: ['brief', 'preelection', 'campaign', 'quiet'].includes(S.phase) && view !== 'office' };
  app.innerHTML = `<div class="shell">
    <nav class="nav" aria-label="Sections">${[['office', 'Office'], ['cabinet', 'Cabinet'], ['treasury', 'Treasury'], ['news', 'News'], ['legacy', 'Legacy']].map(([k, l]) => `<button data-a="nav" data-v="${k}" ${view === k ? 'aria-current="page"' : ''}>${icon(k)}<span>${l}</span>${badge[k] ? '<i class="badge"></i>' : ''}</button>`).join('')}</nav>
    <header class="topbar"><div class="in">
      <span class="brand">MAND<b>A</b>TE</span>
      <span class="chip party-chip"><span class="party-dot"></span>${esc(S.party.name)}</span>
      <div class="when"><b>${MONTHS[d.month]} ${d.year}</b><span class="xs">${S.mode === 'crisis' ? `Crisis · month ${S.turn + 1} of ${S.crisis.turns}` : S.mode === 'daily' ? `Daily · month ${S.turn + 1} of ${S.daily.turns}` : `Term ${S.term} · month ${Math.min(60, S.termTurn + 1)} of 60`}</span></div>
      ${ui.diag ? `<button class="iconbtn" data-a="diag" aria-label="Diagnostics">${icon('diag')}</button>` : ''}
      <button class="iconbtn" data-a="menu" aria-label="Menu">${icon('menu')}</button>
    </div></header>
    <main class="main"><div class="wrap">${views[view]()}</div></main>
  </div>${ui.sheet ? sheetHTML() : ''}`;
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
}

// ---------- office ----------
function indicatorTiles() {
  const prev = S.history[S.history.length - 1]?.ind || null;
  return `<div class="inds">${IND_KEYS.map(k => {
    const v = S.ind[k], d = prev ? v - prev[k] : 0;
    const cls = Math.abs(d) < 0.5 ? 'flat' : d > 0 ? 'up' : 'down';
    return `<div class="ind" title="${esc(IND_LABEL[k])}"><span class="k">${esc(IND_LABEL[k])}</span><span class="v">${Math.round(v)}<span class="d ${cls}">${Math.abs(d) < 0.5 ? '' : signed(d, 0)}</span></span><div class="bar ${tone(v)}"><i style="width:${v}%"></i></div></div>`;
  }).join('')}</div>
  <div class="strip"><span>Treasury reserves <b>${fmtBn(S.econ.reserves)}</b></span><span>Majority <b>${G.majority(S) > 0 ? G.majority(S) : 'none (' + S.parl.gov + ' seats)'}</b></span><span>Voting intention <b>${Math.round(S.vi.gov)}%</b> vs ${esc(S.opp.name)} <b>${Math.round(S.vi.opp)}%</b></span></div>`;
}

function renderOffice() {
  return `${indicatorTiles()}
  <div class="office-grid">
    <div>${mainCard()}</div>
    <aside class="stack">${sideColumn()}</aside>
  </div>`;
}

function mainCard() {
  const p = S.phase;
  if (p === 'brief' || (p === 'campaign' && !S.outcome)) return briefingCard();
  if (p === 'outcome' || (p === 'campaign' && S.outcome)) return outcomeCard();
  if (p === 'budget') return `<div class="card fadein"><div class="meta row"><span class="chip gold">Budget day</span></div><h2 style="margin:8px 0 10px">The annual budget</h2>
    <p>Once a year the Chancellor presents the budget: taxes and departmental spending for the next twelve months. Changes take months to reach the front line, and big ones need parliament’s support.</p>
    <p class="muted">${esc(G.minister(S, 'chancellor')?.name || 'The Chancellor')} is waiting in the Treasury.</p>
    <div class="row" style="margin-top:14px"><button class="btn primary" data-a="nav" data-v="treasury">Open the budget</button><button class="btn" data-a="keepbudget">Keep the current budget</button></div></div>`;
  if (p === 'quiet') return `<div class="card fadein"><h2 style="margin-bottom:10px">A quiet month in ${esc(S.country.capital)}</h2><p class="muted">No crisis demands your attention. A good moment to review your cabinet or the public finances.</p><button class="btn primary" data-a="proceed">Continue to next month</button></div>`;
  if (p === 'preelection') return electionBrief();
  if (p === 'manifesto') return `<div class="card"><button class="btn primary" data-a="nav" data-v="office">Choose a manifesto</button></div>`;
  return `<div class="card"><p>Nothing to do. <button class="btn" data-a="proceed">Continue</button></p></div>`;
}

function briefingCard() {
  const e = G.currentEvent(S);
  if (!e) return `<div class="card"><button class="btn primary" data-a="proceed">Continue</button></div>`;
  const item = S.queue[S.qi];
  const from = item.ctx?.from ? G.LIB[item.ctx.from] : null;
  const n = S.queue.length, k = S.qi + 1;
  return `<article class="card brief fadein">
    <div class="head">
      <div class="meta"><span class="chip">${esc(e.cat)}</span>${from ? `<span class="chip warn" title="A consequence of an earlier decision">Follows: ${esc(from.title.replace(/\{[^}]+\}/g, '').slice(0, 42))}</span>` : ''}${S.phase === 'campaign' ? `<span class="chip gold">Campaign · ${k} of ${n}</span>` : n > 1 ? `<span class="xs">Briefing ${k} of ${n}</span>` : ''}</div>
      <h2>${esc(e.title)}</h2>
    </div>
    <div class="body"><p>${esc(e.text)}</p></div>
    ${e.bg ? `<details><summary>Background</summary><p class="muted" style="margin:6px 0 0">${esc(e.bg)}</p></details>` : ''}
    ${e.advice ? `<div class="advice"><span class="avatar" style="background:var(--navy-3)">${initials(e.advice.name)}</span><div><b>${esc(e.advice.name)}</b> <span class="xs">${esc(e.advice.role)}</span><br>${esc(e.advice.tone)} the minister recommends: <b>“${esc(e.advice.label)}”</b></div></div>` : ''}
    <div class="opts" role="list">${e.opts.map(o => `<button class="opt ${e.advice?.idx === o.i ? 'advised' : ''}" data-a="choose" data-v="${o.i}" role="listitem"><span class="l">${esc(o.label)}</span>${o.hints.length ? `<span class="chips">${o.hints.map(h => `<span class="chip ${h.c}">${esc(h.t)}</span>`).join('')}</span>` : ''}</button>`).join('')}</div>
  </article>`;
}

function outcomeCard() {
  const o = S.outcome;
  const main = o.changes.filter(c => !c.faction && c.k !== 'campaign');
  const fac = o.changes.filter(c => c.faction);
  const camp = o.changes.find(c => c.k === 'campaign');
  const goodUp = k => !['inflation', 'unemployment', 'opposition'].includes(k);
  const line = c => {
    const good = c.money ? c.d > 0 : goodUp(c.k) ? c.d > 0 : c.d < 0;
    const val = c.money ? `${c.d > 0 ? '+' : '−'}${fmtBn(Math.abs(c.d))}${c.perYear ? '/yr' : ''}` : c.k === 'growth' || c.k === 'inflation' || c.k === 'unemployment' ? `${signed(c.d)} pts` : signed(c.d, Math.abs(c.d) < 1 ? 1 : 0);
    return `<div class="chg"><span>${esc(c.label)}</span><b class="${good ? 'up' : 'down'}">${val}</b></div>`;
  };
  const last = S.phase === 'campaign' ? S.qi + 1 >= S.queue.length : S.qi + 1 >= S.queue.length;
  return `<article class="card outcome fadein">
    <div class="label">Decision</div>
    <h2 style="margin:6px 0 4px">${esc(o.choice)}</h2>
    <p class="muted">${esc(o.title)}</p>
    ${o.vote ? `<div class="vote"><span class="chip ${o.vote.pass ? 'good' : 'bad'}">${o.vote.pass ? 'Passed' : 'Defeated'}</span><span class="num">Ayes ${o.vote.ayes} · Noes ${o.vote.noes}${o.vote.rebels ? ` · ${o.vote.rebels} rebels` : ''}</span></div>` : ''}
    ${o.text ? `<p>${esc(o.text.trim())}</p>` : ''}
    ${camp ? `<div class="chg"><span>Campaign momentum</span><b class="${camp.d >= 0 ? 'up' : 'down'}">${camp.d >= 0 ? 'Gaining' : 'Losing'}</b></div>` : ''}
    ${main.length ? `<div class="changes">${main.map(line).join('')}</div>` : '<p class="muted">No immediate change. Some effects take time to appear.</p>'}
    ${fac.length ? `<details><summary class="xs">Party reaction</summary><div class="changes">${fac.map(c => `<div class="chg"><span>${esc(c.label)}</span><b class="${c.d > 0 ? 'up' : 'down'}">${c.d > 0 ? 'Pleased' : 'Unhappy'}</b></div>`).join('')}</div></details>` : ''}
    <p class="xs">Not every consequence is visible yet.</p>
    <button class="btn primary" data-a="${S.phase === 'campaign' ? 'campnext' : 'proceed'}">${S.phase === 'campaign' ? (last ? 'Go to the polls' : 'Next campaign decision') : last ? 'End the month' : 'Next briefing'}</button>
  </article>`;
}

function sideColumn() {
  const devs = S.developments.slice(-4).reverse();
  const news = S.news.slice(0, 4);
  const mani = G.manifestoDefs(S);
  return `${devs.length ? `<div class="card"><h3 style="margin-bottom:6px">Recent developments</h3><div class="list">${devs.map(d => `<div class="dev"><b>${esc(d.text)}</b>${d.changes?.length ? `<div class="xs">${d.changes.slice(0, 3).map(c => `${esc(c.label)} ${c.money ? '' : signed(c.d, 0)}`).join(' · ')}</div>` : ''}</div>`).join('')}</div></div>` : ''}
  <div class="card"><div class="row between"><h3>Headlines</h3><button class="btn ghost xs" data-a="nav" data-v="news">All news</button></div><div class="list">${news.map(headlineHTML).join('') || '<p class="muted">The press is waiting.</p>'}</div></div>
  <div class="card"><div class="row between"><h3>Manifesto</h3><button class="btn ghost xs" data-a="nav" data-v="legacy">Details</button></div>
    <div class="stack" style="margin-top:8px">${mani.map(m => { const v = m.measure(S) * 100; return `<div><div class="row between xs"><span style="color:var(--ink)">${esc(m.label)}</span><span>${Math.round(v)}%</span></div><div class="bar ${v >= 99 ? 'good' : v > 40 ? 'warn' : 'bad'}"><i style="width:${v}%"></i></div></div>`; }).join('')}</div></div>`;
}
const headlineHTML = n => `<div class="headline ${n.kind === 'satire' ? 'satire' : ''}"><span class="src"><span class="dot" style="background:${n.tone > 0.15 ? 'var(--good)' : n.tone < -0.15 ? 'var(--bad)' : 'var(--ink-3)'}"></span>${esc(n.outlet)} · ${esc(monthShort(n.t))}</span><span class="h">${esc(n.h)}</span></div>`;
const monthShort = t => { const m = (S.startMonth + t) % 12, y = S.startYear + Math.floor((S.startMonth + t) / 12); return `${MONTHS[m].slice(0, 3)} ${y}`; };

// ---------- elections ----------
function electionBrief() {
  const b = G.electionBrief(S);
  const wc = b.winChance;
  const seatColors = seatColours(b.seats);
  return `<article class="card fadein">
    <div class="meta row"><span class="chip gold">${S.electionReason === 'scheduled' ? 'General election' : S.electionReason === 'confidence' ? 'Election after confidence defeat' : 'Snap election'}</span></div>
    <h2 style="margin:8px 0 6px">Parliament is dissolved</h2>
    <p class="muted">Five weeks to polling day. This is the record you take to the country.</p>
    <div class="grid g2" style="margin-top:14px">
      <div>${hemicycle(seatColors)}<div class="row between xs" style="margin-top:6px"><span>${esc(S.party.name)} ${b.seats.gov}</span><span>Majority needs 226</span><span>${esc(S.opp.name)} ${b.seats.opp}</span></div></div>
      <div class="stack">
        <div class="proj"><div><span class="label">Your vote</span><b>${Math.round(b.vi.gov)}%</b></div><div><span class="label">${esc(S.opp.name)}</span><b>${Math.round(b.vi.opp)}%</b></div><div><span class="label">Majority chance</span><b>${Math.round(wc.majority * 100)}%</b></div></div>
        <p class="xs">Projection from current polling. Campaigns move votes, and polls are sometimes wrong.</p>
      </div>
    </div>
    <div class="grid g2" style="margin-top:16px">
      <div><h3>Manifesto record</h3><div class="stack" style="margin-top:8px">${b.manifesto.map(m => `<div><div class="row between xs"><span style="color:var(--ink)">${esc(m.label)}</span><span>${m.p >= 0.999 ? 'Delivered' : Math.round(m.p * 100) + '%'}</span></div><div class="bar ${m.p >= 0.999 ? 'good' : m.p > 0.4 ? 'warn' : 'bad'}"><i style="width:${m.p * 100}%"></i></div></div>`).join('')}</div></div>
      <div><h3>The economy</h3><div class="proj" style="margin-top:8px"><div><span class="label">Growth</span><b>${pct1(b.economy.growth)}</b></div><div><span class="label">Inflation</span><b>${pct1(b.economy.inflation)}</b></div><div><span class="label">Jobless</span><b>${pct1(b.economy.unemployment)}</b></div><div><span class="label">Debt</span><b>${Math.round(b.economy.debtRatio)}%</b></div></div>
        <p class="xs" style="margin-top:10px">Opposition strength: ${Math.round(b.opp.strength)} / 100 under ${esc(b.opp.leader)}.</p></div>
    </div>
    ${b.achievements.length ? `<h3 style="margin-top:16px">Defining decisions</h3><div class="list">${b.achievements.map(d => `<div class="xs"><b style="color:var(--ink)">${esc(d.title)}</b> · ${esc(d.choice)}</div>`).join('')}</div>` : ''}
    ${b.controversies.length || b.scandals ? `<h3 style="margin-top:12px">Controversies</h3><p class="xs">${b.scandals ? `${b.scandals} ministerial scandal${b.scandals > 1 ? 's' : ''}. ` : ''}${b.controversies.map(d => esc(d.title)).join(' · ')}</p>` : ''}
    <button class="btn primary" style="margin-top:14px" data-a="campaign">Begin the campaign</button>
  </article>`;
}
function seatColours(seats) {
  return [...Array(seats.gov).fill(S.party.colour), ...Array(seats.oth).fill('#8A93A3'), ...Array(seats.opp).fill(S.opp.colour)];
}

function renderElection() {
  const le = S.lastElection;
  if (!ui.elec || ui.elec.seed !== le.seed) {
    // A declaration order consistent with the final result, shuffled from the election's own seed.
    let x = le.seed >>> 0; const rnd = () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296);
    const order = [...Array(le.seats.gov).fill('g'), ...Array(le.seats.opp).fill('o'), ...Array(le.seats.oth).fill('x')];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const names = order.map((_, i) => `${['North', 'South', 'East', 'West', 'Central', 'Upper', 'Lower'][i % 7]} ${REGIONS[i % REGIONS.length].replace('the ', '')}`);
    ui.elec = { seed: le.seed, order, names, k: 0, done: false };
  }
  const E = ui.elec;
  const cnt = { g: 0, o: 0, x: 0 }; for (let i = 0; i < E.k; i++) cnt[E.order[i]]++;
  const colors = [...Array(cnt.g).fill(S.party.colour), ...Array(cnt.x).fill('#8A93A3'), ...Array(450 - cnt.g - cnt.o - cnt.x).fill('rgba(255,255,255,.08)'), ...Array(cnt.o).fill(S.opp.colour)];
  const verdict = le.result === 'won' ? `${esc(S.party.name)} wins a majority` : le.result === 'minority' ? 'Hung parliament: you can form a minority government' : `${esc(S.opp.name)} wins. Your premiership is over.`;
  const lastDecl = E.k ? E.order.slice(Math.max(0, E.k - 3), E.k).map((p, i) => `${esc(E.names[E.k - 3 + i] || '')}: ${p === 'g' ? esc(S.party.name) : p === 'o' ? esc(S.opp.name) : 'Independent'}`).reverse().join(' · ') : 'Polls have closed. The first results are expected shortly.';
  app.innerHTML = `<div class="election screen"><div class="wrap" style="max-width:860px">
    <div class="label" style="color:var(--gold-2)">Election night · ${esc(G.dateLabel(S))}</div>
    <h1 style="margin:6px 0 18px;color:#F4F2EC">${E.done ? verdict : 'The country has voted'}</h1>
    <div class="card">${hemicycle(colors, { blank: 'rgba(255,255,255,.08)' })}
      <div class="row between" style="margin-top:14px"><div><div class="bigcount" style="color:${S.party.colour}">${cnt.g}</div><small>${esc(S.party.name)}</small></div><div style="text-align:center"><div class="num" style="font-size:22px">${E.k} / 450</div><small>declared · 226 for a majority</small></div><div style="text-align:right"><div class="bigcount" style="color:${S.opp.colour}">${cnt.o}</div><small>${esc(S.opp.name)}</small></div></div>
      <div class="seatbar" style="margin-top:14px"><i style="width:${cnt.g / 4.5}%;background:${S.party.colour}"></i><i style="width:${cnt.x / 4.5}%;background:#8A93A3"></i><i style="flex:1"></i><i style="width:${cnt.o / 4.5}%;background:${S.opp.colour}"></i><span class="maj"></span></div>
      <p class="decl" style="margin-top:12px">${lastDecl}</p>
    </div>
    ${E.done ? `<div class="card fadein" style="margin-top:16px"><div class="proj"><div style="background:transparent"><span class="label">Vote share</span><b>${round1(le.vi.gov)}%</b></div><div style="background:transparent"><span class="label">${esc(S.opp.name)}</span><b>${round1(le.vi.opp)}%</b></div><div style="background:transparent"><span class="label">Others</span><b>${round1(le.vi.oth)}%</b></div><div style="background:transparent"><span class="label">Seats change</span><b>${signed(le.seats.gov - le.prevGov, 0)}</b></div></div>
      <button class="btn gold" style="margin-top:14px" data-a="afterelection">${le.result === 'lost' ? 'See your legacy' : 'Form a government'}</button></div>`
      : `<div class="row" style="margin-top:16px"><button class="btn" style="color:#EDEAE2;border-color:#2E4260;background:transparent" data-a="skipcount">Skip to the result</button></div>`}
  </div></div>`;
  if (!E.done && !E.timer) {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    E.timer = setInterval(() => { E.k = Math.min(450, E.k + (reduce ? 450 : E.k < 60 ? 3 : 9)); if (E.k >= 450) { E.done = true; clearInterval(E.timer); E.timer = null; } renderElection(); }, 90);
  }
}

// ---------- end of career ----------
function renderEnd() {
  const E = S.ended;
  const o = S.origin;
  const rows = [['Growth', pct1(o.growth), pct1(S.econ.growth)], ['Inflation', pct1(o.inflation), pct1(S.econ.inflation)], ['Unemployment', pct1(o.unemployment), pct1(S.econ.unemployment)], ['Debt (% of GDP)', Math.round(o.debtRatio), Math.round(S.econ.debtRatio)],
    ...IND_KEYS.map(k => [IND_LABEL[k], Math.round(o.ind[k]), Math.round(S.ind[k])]), ...SVC_KEYS.map(k => [SVC_LABEL[k], Math.round(o.svc[k]), Math.round(S.svc[k])])];
  const share = S.mode === 'daily' ? `MANDATE Daily ${S.daily.key}: ${E.dailyScore} points · "${E.title}" · legacy ${E.score}/100` : '';
  app.innerHTML = `<div class="screen setup"><div class="wrap fadein" style="max-width:900px">
    <div class="label">${esc(E.date)} · ${esc({ lost: 'Defeated at the polls', ousted: 'Removed by your party', confidence: 'Lost the confidence of parliament', resigned: 'Resigned', retired: 'Stepped down', crisis: E.crisisSuccess ? 'Crisis resolved' : 'Crisis unresolved', daily: 'Daily Mandate complete' }[E.reason] || '')}</div>
    <h1 style="margin:6px 0 22px">The verdict of history</h1>
    <div class="card legacy-hero">${ring(E.score)}<div><div class="label">Legacy</div><h2 style="margin:4px 0 6px">${esc(E.title)}</h2><p class="muted" style="margin:0">${esc(E.sub)}</p>
      ${S.mode === 'crisis' ? `<p style="margin:10px 0 0"><span class="chip ${E.crisisSuccess ? 'good' : 'bad'}">${E.crisisSuccess ? 'Goal met' : 'Goal missed'}</span> <span class="xs">${esc(S.crisis.goal)}</span></p>` : ''}
      ${S.mode === 'daily' ? `<p style="margin:10px 0 0"><b class="num" style="font-size:22px">${E.dailyScore}</b> <span class="muted">points today</span></p>` : ''}</div></div>
    <div class="card"><h3>Historical assessment</h3><p style="font-family:var(--serif);font-size:18px;line-height:1.55;margin-top:10px">${esc(E.text)}</p></div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h3>How the score was built</h3><div class="stack" style="margin-top:10px">${Object.entries(E.parts).map(([k, v]) => `<div><div class="row between xs"><span style="color:var(--ink)">${esc(PART_LABEL[k])}</span><span>${Math.round(v)}</span></div><div class="bar ${tone(v)}"><i style="width:${v}%"></i></div></div>`).join('')}</div><p class="xs" style="margin-top:10px">50 means the country is where you found it. Popularity and election wins are not part of the score.</p></div>
      <div class="card"><h3>The country, then and now</h3><table class="cmp" style="margin-top:8px"><thead><tr><th></th><th>Took office</th><th>Left office</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table></div>
    </div>
    ${share ? `<div class="card"><h3>Share your score</h3><p class="num" id="share-text">${esc(share)}</p><button class="btn" data-a="copyshare">Copy</button></div>` : ''}
    <div class="sticky-actions"><button class="btn" data-a="home">Title screen</button><button class="btn primary" data-a="new" data-mode="campaign">New career</button></div>
  </div></div>`;
}

// ---------- cabinet ----------
function attr(label, v) { return `<div class="attr"><span>${label}<b class="num">${Math.round(v)}</b></span><div class="bar ${tone(v)}"><i style="width:${v}%"></i></div></div>`; }
const leanLabel = l => ['Left wing', 'Centre-left', 'Centre', 'Centre-right', 'Right wing'][l + 2];
function renderCabinet() {
  const deptPerf = role => ({ chancellor: ['Economy', S.ind.economy], home: ['Public safety', S.svc.safety], foreign: ['Global influence', S.ind.influence], health: ['Healthcare', S.svc.health], education: ['Education', S.svc.education], defence: ['Global influence', S.ind.influence], transport: ['Transport', S.svc.transport], environment: ['Environment', S.svc.environment] }[role]);
  const relText = r => (r >= 70 ? 'Close ally' : r >= 50 ? 'Supportive' : r >= 32 ? 'Cool' : 'Hostile');
  return `<div class="sec-h" style="margin-top:4px"><h2>Cabinet</h2><span class="xs">Party loyalty ${Math.round(S.ind.loyalty)} · ${S.reshuffles.filter(t => S.turn - t < 12).length} changes this year</span></div>
  <div class="grid g3">${Object.keys(ROLES).map(role => {
    const p = G.minister(S, role); const [dl, dv] = deptPerf(role);
    const settling = S.turn - p.since < 3;
    return `<div class="card minister"><div class="top"><span class="avatar">${initials(p.name)}</span><div><b>${esc(p.name)}</b><div class="xs">${esc(ROLES[role].label)} · ${leanLabel(p.lean)} · ${p.exp} yrs in parliament</div></div></div>
      <div class="attrs">${attr('Competence', p.comp)}${attr('Loyalty', p.loy)}${attr('Ambition', p.amb)}${attr('Integrity', p.integ)}${attr('Popularity', p.pop)}${attr(esc(dl), dv)}</div>
      <div class="row between"><span class="rel">Relationship: <b>${relText(p.rel)}</b>${settling ? ' · <span class="chip warn">Settling in</span>' : ''}${p.amb > 75 && p.loy < 45 ? ' · <span class="chip bad">Leadership ambitions</span>' : ''}</span>
      <button class="btn" data-a="reshuffle" data-v="${role}" ${['campaign', 'preelection'].includes(S.phase) ? 'disabled' : ''}>Reshuffle</button></div></div>`;
  }).join('')}</div>
  <div class="sec-h"><h2>The party</h2><span class="xs">Factions react to the tags of your decisions</span></div>
  <div class="card"><div class="stack">${S.factions.map(f => `<div><div class="row between"><b>${esc(f.name)}</b><span class="xs">${Math.round(f.share * 100)}% of MPs · support ${Math.round(f.support)}</span></div><div class="bar ${tone(f.support)}"><i style="width:${f.support}%"></i></div><div class="xs">Likes ${FACTIONS[f.id].likes.join(', ')} · dislikes ${FACTIONS[f.id].dislikes.join(', ')}</div></div>`).join('')}</div>
    <p class="xs" style="margin-top:12px">${S.parl.grudges ? `${S.parl.grudges} sacked or overlooked MP${S.parl.grudges > 1 ? 's are' : ' is'} nursing a grudge on the backbenches. ` : ''}Recent parliamentary defeats: ${S.parl.defeats.filter(t => S.turn - t <= 12).length}.</p></div>`;
}
function reshuffleSheet(role) {
  const cur = G.minister(S, role);
  const cost = G.reshuffleCost(S, cur.id);
  const cands = [...S.bench.map(id => S.people[id]), ...Object.keys(ROLES).filter(r => r !== role).map(r => G.minister(S, r))];
  return `<h2>${esc(ROLES[role].label)}</h2><p class="muted">Replace ${esc(cur.name)} from the backbenches, or swap with another cabinet minister.</p>
    <div class="vote" style="display:block"><b>If you sack ${esc(cur.name)}:</b> <span class="muted">${cost.loyalty < -5 ? 'Party loyalty will fall sharply' : 'Party loyalty will dip'}${cost.approval < -1.5 ? '; voters will see chaos' : cost.approval > 0.5 ? '; voters will welcome it' : ''}${cost.grudge ? '; they will become a backbench critic' : ''}. New ministers need three months to settle in.</span></div>
    <div>${cands.map(p => `<div class="cand"><span class="avatar">${initials(p.name)}</span><div><b>${esc(p.name)}</b> ${p.role ? `<span class="chip">${esc(ROLES[p.role].label)}</span>` : p.grudge ? '<span class="chip bad">Grudge</span>' : ''}<div class="mini-attrs"><span>Competence ${p.comp}</span><span>Loyalty ${p.loy}</span><span>Ambition ${p.amb}</span><span>Integrity ${p.integ}</span><span>${leanLabel(p.lean)}</span></div></div><button class="btn" data-a="appoint" data-role="${role}" data-v="${esc(p.id)}">${p.role ? 'Swap' : 'Appoint'}</button></div>`).join('')}</div>`;
}

// ---------- treasury ----------
function renderTreasury() {
  const e = S.econ, H = S.history.slice(-36);
  const st = (label, val, key, color, note = '') => `<div class="card stat"><span class="label">${label}</span><b>${val}</b>${key ? spark(H.map(h => h[key]), color) : ''}${note ? `<span class="xs">${note}</span>` : ''}</div>`;
  const nextBudget = (() => { let t = S.turn; while (t % 12 !== 3 || t === 0) t++; const m = (S.startMonth + t) % 12; return `${MONTHS[m]} ${S.startYear + Math.floor((S.startMonth + t) / 12)}`; })();
  return `<div class="sec-h" style="margin-top:4px"><h2>Treasury</h2><span class="xs">Figures in billions of crowns, annual rates</span></div>
  <div class="stats">
    ${st('GDP growth', pct1(e.growth), 'g', 'var(--good)')}
    ${st('Inflation', pct1(e.inflation), 'i', 'var(--warn)')}
    ${st('Unemployment', pct1(e.unemployment), 'u', 'var(--bad)')}
    ${st('National debt', Math.round(e.debtRatio) + '% of GDP', 'd', 'var(--info)', fmtBn(e.debt))}
    ${st(e.deficit >= 0 ? 'Budget deficit' : 'Budget surplus', pct1(Math.abs(e.deficitPct)) + ' of GDP', 'def', 'var(--gold)', fmtBn(Math.abs(e.deficit)) + ' a year')}
    ${st('Treasury reserves', fmtBn(e.reserves), 'res', 'var(--gold)', 'Pays for emergencies; beyond it, you borrow')}
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>Government finances</h3><table class="cmp" style="margin-top:8px"><tbody>
      <tr><td>Revenue</td><td>${fmtBn(e.revenue)}</td></tr><tr><td>Spending</td><td>${fmtBn(e.spending)}</td></tr><tr><td>of which debt interest</td><td>${fmtBn(e.interest)}</td></tr>
      <tr><td>Ongoing commitments from decisions</td><td>${fmtBn(S.commitments.reduce((a, c) => a + c.bn, 0))}</td></tr><tr><td>GDP</td><td>${fmtBn(e.gdp)}</td></tr>
      <tr><td>Central bank rate</td><td>${pct1(e.rate)}</td></tr><tr><td>Average cost of government borrowing</td><td>${pct1(e.avgRate)}</td></tr>
      <tr><td>Business confidence</td><td>${Math.round(e.confidence)}</td></tr></tbody></table>
      ${e.premium > 1 ? `<p class="xs" style="margin-top:10px;color:var(--bad)">Markets are charging a risk premium of ${round1(e.premium)} points on new borrowing.</p>` : ''}</div>
    <div class="card"><h3>Economy over time</h3>${H.length > 1 ? lineChart([{ label: 'Growth', color: 'var(--good)', values: H.map(h => h.g) }, { label: 'Inflation', color: 'var(--warn)', values: H.map(h => h.i) }, { label: 'Unemployment', color: 'var(--bad)', values: H.map(h => h.u) }], { min: Math.min(-2, ...H.map(h => Math.min(h.g, h.i))), max: Math.max(10, ...H.map(h => Math.max(h.i, h.u))), ticks: [0, 5, 10], h: 180, xLabel: i => monthShort(H[i]?.t ?? 0) }) : '<p class="muted">History builds up month by month.</p>'}</div>
  </div>
  <div class="sec-h"><h2>${S.phase === 'budget' ? 'Budget day' : 'The budget'}</h2><span class="xs">${S.phase === 'budget' ? 'Set taxes and spending for the year' : 'Next budget: ' + nextBudget}</span></div>
  ${budgetPanel()}`;
}
function budgetPanel() {
  const editing = S.phase === 'budget';
  if (editing && !ui.budget) ui.budget = { ...S.budget };
  const b = editing ? ui.budget : S.budget;
  const rv = editing ? G.budgetReview(S, b) : null;
  const P = rv ? rv.P : G.projectBudget(S, b);
  const unit = k => (k === 'incomeTax' || k === 'corpTax' ? '% rate' : '% of GDP');
  return `<div class="grid g2">
    <div class="card">${Object.keys(LIMITS).map(k => {
      const [lo, hi, step] = LIMITS[k]; const d = b[k] - S.budget[k];
      return `<div class="slider"><div class="top"><label for="b-${k}"><b>${BUDGET_LABEL[k]}</b> <span class="xs">${unit(k)}</span></label><span class="num"><b>${round1(b[k])}</b> ${Math.abs(d) > 0.01 ? `<span class="delta ${(k.includes('Tax') ? d < 0 : d > 0) ? 'up' : 'down'}">${signed(d)}</span>` : ''}</span></div>
        ${editing ? `<input type="range" id="b-${k}" data-k="${k}" min="${lo}" max="${hi}" step="${step}" value="${b[k]}">` : `<div class="bar"><i style="width:${(b[k] - lo) / (hi - lo) * 100}%"></i></div>`}
        <span class="xs">${k.includes('Tax') ? '' : fmtBn(S.econ.gdp * b[k] / 100) + ' a year'}</span></div>`;
    }).join('')}</div>
    <div class="stack">
      <div class="card"><h3>${editing ? 'Projected next year' : 'This year'}</h3><div class="proj" style="margin-top:10px"><div><span class="label">Revenue</span><b>${fmtBn(P.revenue)}</b></div><div><span class="label">Spending</span><b>${fmtBn(P.spending)}</b></div><div><span class="label">${P.deficit >= 0 ? 'Deficit' : 'Surplus'}</span><b class="${P.deficitPct > 5 ? 'down' : ''}">${pct1(Math.abs(P.deficitPct))}</b></div><div><span class="label">Debt</span><b>${Math.round(P.debtRatio)}%</b></div></div>
        <p class="xs" style="margin-top:10px">A projection: the economy will respond over the coming months, and spending reaches services gradually.</p></div>
      ${editing ? `<div class="card pc"><h3>What the Treasury expects</h3>
        ${rv.pros.length ? `<ul>${rv.pros.map(x => `<li><span class="up">+</span>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${rv.cons.length ? `<ul>${rv.cons.map(x => `<li><span class="down">−</span>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${!rv.pros.length && !rv.cons.length ? '<p class="muted">No significant changes.</p>' : ''}
        <p class="xs">${rv.controversy > 0.15 ? `Needs a parliamentary vote: ${rv.controversy > 0.5 ? 'a serious rebellion is likely' : 'some MPs may rebel'}.` : 'Uncontroversial: no rebellion expected.'}</p>
        <div class="row" style="margin-top:6px"><button class="btn primary" data-a="submitbudget">Present to parliament</button><button class="btn" data-a="resetbudget">Reset</button></div></div>` : ''}
      ${S.commitments.length ? `<div class="card"><h3>Commitments from decisions</h3><div class="list">${S.commitments.slice(0, 8).map(c => `<div class="row between xs"><span style="color:var(--ink)">${esc(c.why.split(':')[0])}</span><span>${fmtBn(c.bn)}/yr · ${c.months} mo left</span></div>`).join('')}</div></div>` : ''}
    </div></div>`;
}

// ---------- news ----------
function renderNews() {
  const H = S.history.slice(-60);
  const ga = groupApprovals(S);
  const vi = S.vi;
  return `<div class="sec-h" style="margin-top:4px"><h2>News & polling</h2><span class="xs">${esc(S.country.name)} · ${esc(G.dateLabel(S))}</span></div>
  <div class="grid g2">
    <div class="card"><h3>Voting intention</h3>${H.length > 1 ? lineChart([{ label: S.party.name, color: S.party.colour, values: H.map(h => h.vg) }, { label: S.opp.name, color: S.opp.colour, values: H.map(h => h.vo) }], { min: 0, max: 70, ticks: [0, 20, 40, 60], h: 190, xLabel: i => monthShort(H[i]?.t ?? 0) }) : `<p class="muted">Polling builds up month by month.</p>`}
      <div class="proj" style="margin-top:12px"><div><span class="label">${esc(S.party.name)}</span><b>${round1(vi.gov)}%</b></div><div><span class="label">${esc(S.opp.name)}</span><b>${round1(vi.opp)}%</b></div><div><span class="label">Others</span><b>${round1(vi.oth)}%</b></div></div>
      <p class="xs" style="margin-top:8px">Approval is not the same as votes: party loyalties, the opposition’s appeal, credibility and promises kept all count.</p></div>
    <div class="card"><h3>If an election were held today</h3>${hemicycle(seatColours(S.seatsProj))}<div class="row between xs" style="margin-top:8px"><span>${esc(S.party.name)} <b>${S.seatsProj.gov}</b></span><span>Others <b>${S.seatsProj.oth}</b></span><span>${esc(S.opp.name)} <b>${S.seatsProj.opp}</b></span></div>
      <div style="margin-top:14px"><div class="row between"><b>${esc(S.opp.name)}</b><span class="xs">Led by ${esc(S.opp.leader)}</span></div><div class="bar ${S.opp.strength > 55 ? 'bad' : S.opp.strength > 42 ? 'warn' : 'good'}"><i style="width:${S.opp.strength}%"></i></div><span class="xs">Opposition strength ${Math.round(S.opp.strength)}</span></div></div>
  </div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>How each group sees you</h3><div class="stack" style="margin-top:10px">${Object.entries(GROUPS).map(([g, d]) => `<div><div class="row between xs"><span style="color:var(--ink)">${esc(d.label)}</span><span>Approval ${Math.round(ga[g])} · votes ${Math.round(vi.byGroup[g] / (1 - vi.oth / 100))}%</span></div><div class="bar ${tone(ga[g])}"><i style="width:${ga[g]}%"></i></div></div>`).join('')}</div></div>
    <div class="card"><h3>Headlines</h3><div class="list">${S.news.slice(0, 24).map(headlineHTML).join('')}</div></div>
  </div>`;
}

// ---------- legacy ----------
function renderLegacy() {
  const L = G.provisionalLegacy(S);
  const H = S.history;
  const mani = G.manifestoDefs(S);
  const big = [...S.decisions].sort((a, b) => b.impact - a.impact).slice(0, 10).sort((a, b) => a.t - b.t);
  const refs = S.termRecords.map(t => ({ i: Math.max(0, H.findIndex(h => h.t >= t.end - 1)), label: 'Election' }));
  return `<div class="sec-h" style="margin-top:4px"><h2>Legacy</h2><span class="xs">Provisional: history is still being written</span></div>
  <div class="card legacy-hero">${ring(L.score)}<div><div class="label">If you left office today</div><h2 style="margin:4px 0 6px">${esc(L.title)}</h2><p class="muted">${esc(L.sub)}</p>
    ${S.mode === 'campaign' && !['campaign', 'preelection'].includes(S.phase) ? `<div class="row"><button class="btn" data-a="stepdown">Step down</button>${G.canCallEarly(S) ? '<button class="btn" data-a="early">Call an early election</button>' : ''}</div>` : ''}</div></div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>Legacy components</h3><div class="stack" style="margin-top:10px">${Object.entries(L.parts).map(([k, v]) => `<div><div class="row between xs"><span style="color:var(--ink)">${esc(PART_LABEL[k])}</span><span>${Math.round(v)}</span></div><div class="bar ${tone(v)}"><i style="width:${v}%"></i></div></div>`).join('')}</div></div>
    <div class="card"><h3>Manifesto progress</h3><div class="stack" style="margin-top:10px">${mani.map(m => { const v = m.measure(S) * 100; return `<div><div class="row between"><b style="font-size:15px">${esc(m.label)}</b><span class="chip ${v >= 99 ? 'good' : v > 40 ? 'warn' : 'bad'}">${v >= 99 ? 'Delivered' : Math.round(v) + '%'}</span></div><div class="xs">${esc(m.detail)}</div><div class="bar ${v >= 99 ? 'good' : v > 40 ? 'warn' : 'bad'}" style="margin-top:4px"><i style="width:${v}%"></i></div></div>`; }).join('')}</div></div>
  </div>
  <div class="card" style="margin-top:16px"><h3>The nation over time</h3>${H.length > 1 ? lineChart([{ label: 'Approval', color: 'var(--gold)', values: H.map(h => h.ind.approval) }, { label: 'Economy', color: 'var(--good)', values: H.map(h => h.ind.economy) }, { label: 'Public services', color: 'var(--info)', values: H.map(h => h.ind.services) }, { label: 'Stability', color: 'var(--ink-3)', values: H.map(h => h.ind.stability), dash: true }], { h: 240, w: innerWidth >= 900 ? 1100 : 640, xLabel: i => monthShort(H[i]?.t ?? 0), refs }) : '<p class="muted">History builds up month by month.</p>'}</div>
  <div class="grid g2" style="margin-top:16px">
    <div class="card"><h3>Defining decisions</h3><div class="timeline">${big.map(d => `<div><span class="xs">${esc(monthShort(d.t))}</span><span><b>${esc(d.title)}</b><br><span class="muted">${esc(d.choice)}</span>${d.passed === false ? ' <span class="chip bad">Defeated</span>' : ''}</span></div>`).join('') || '<p class="muted">No decisions yet.</p>'}</div></div>
    <div class="card"><h3>Elections</h3>${S.termRecords.length ? `<table class="cmp"><thead><tr><th>Term</th><th>Vote</th><th>Seats</th><th>Promises</th></tr></thead><tbody>${S.termRecords.map(t => `<tr><td>${t.term} · ${t.result === 'won' ? 'Won' : t.result === 'minority' ? 'Hung' : 'Lost'}</td><td>${round1(t.vi.gov)}%</td><td>${t.seats.gov}</td><td>${Math.round(t.manifesto * 100)}%</td></tr>`).join('')}</tbody></table>` : `<p class="muted">Your first general election is due in ${60 - S.termTurn} months.</p>`}
      <p class="xs" style="margin-top:10px">${S.scandals} scandal${S.scandals === 1 ? '' : 's'} · ${S.challenges} leadership challenge${S.challenges === 1 ? '' : 's'} · credibility ${Math.round(S.cred)}</p></div>
  </div>`;
}

// ---------- sheets: menu, saves, import/export, diagnostics ----------
function sheetHTML() {
  const sh = ui.sheet;
  let inner = '';
  if (sh.k === 'menu') {
    inner = `<h2>Menu</h2><p class="muted">${esc(S.pm.name)} · ${esc(S.party.name)} · autosaved ${esc(G.dateLabel(S))}</p><div class="stack" style="margin-top:12px">
      <button class="btn block" data-a="exit">Save and return to title</button>
      <button class="btn block" data-a="export">Export this save</button>
      <button class="btn block" data-a="theme">Theme: ${esc(themeNow())}</button>
      ${G.canCallEarly(S) ? '<button class="btn block" data-a="early">Call an early election</button>' : ''}
      ${S.mode === 'campaign' && !['campaign', 'preelection'].includes(S.phase) ? '<button class="btn block danger" data-a="stepdown">Step down as Prime Minister</button>' : ''}
      <button class="btn block ghost" data-a="closesheet">Close</button></div>`;
  } else if (sh.k === 'reshuffle') inner = reshuffleSheet(sh.role);
  else if (sh.k === 'export') inner = `<h2>Export save</h2><p class="muted">Keep this text somewhere safe, or download it as a file. Import it on any device.</p><textarea class="input" id="exp-text" rows="6" readonly style="font:12px ui-monospace,monospace">${esc(store.exportText(S))}</textarea><div class="row" style="margin-top:10px"><button class="btn primary" data-a="copyexport">Copy</button><button class="btn" data-a="download">Download file</button><button class="btn ghost" data-a="closesheet">Close</button></div>`;
  else if (sh.k === 'import') inner = `<h2>Import a save</h2><p class="muted">Choose a save file or paste its text.</p><input type="file" id="imp-file" accept=".json,.txt,application/json" class="input"><textarea class="input" id="imp-text" rows="6" placeholder="Paste save text here" style="margin-top:10px;font:12px ui-monospace,monospace"></textarea><p class="xs" id="imp-err" style="color:var(--bad)"></p><div class="row"><button class="btn primary" data-a="doimport">Import</button><button class="btn ghost" data-a="closesheet">Close</button></div>`;
  else if (sh.k === 'loads') inner = `<h2>Saved careers</h2><div>${store.listSaves().map(x => `<div class="cand"><span class="avatar" style="background:${esc(x.colour)}">${initials(x.pm)}</span><div><b>${esc(x.pm)}</b> <span class="xs">${esc(x.party)}</span><div class="mini-attrs"><span>${esc(x.mode)}</span><span>${esc(x.label || '')}</span><span>${x.ended ? 'Finished' : 'Term ' + x.term}</span></div></div><div class="row"><button class="btn" data-a="continue" data-id="${esc(x.id)}">${x.ended ? 'View' : 'Play'}</button><button class="btn ghost danger" data-a="delsave" data-id="${esc(x.id)}" aria-label="Delete">${icon('close')}</button></div></div>`).join('') || '<p class="muted">No saved careers.</p>'}</div><button class="btn ghost" style="margin-top:10px" data-a="closesheet">Close</button>`;
  else if (sh.k === 'diag') inner = diagHTML();
  return `<div class="sheet-bg" data-a="bgclose"><div class="sheet" role="dialog" aria-modal="true">${inner}</div></div>`;
}

function diagHTML() {
  const d = S.diag;
  const thisMonth = S.log.filter(l => l.t >= S.turn - 1).slice(-60);
  const wc = G.winChance(S, 300);
  const tbl = (rows, cols) => `<table>${rows.map(r => `<tr>${cols.map(c => `<td>${esc(typeof c === 'function' ? c(r) : r[c])}</td>`).join('')}</tr>`).join('')}</table>`;
  return `<div class="diag"><div class="row between"><h2 style="font-family:var(--sans)">Diagnostics</h2><button class="btn ghost" data-a="closesheet">${icon('close')}</button></div>
    <p>Seed <b>${S.seed}</b> · RNG state ${S.rng} · turn ${S.turn} · phase ${esc(S.phase)} · mode ${esc(S.mode)} · difficulty ${esc(S.difficulty)} · save ${Math.round(JSON.stringify(S).length / 1024)} KB</p>
    <h3>Event selection (last draw: ${d.poolSize ?? 0} eligible)</h3>${tbl(d.weights || [], ['id', 'cat', r => 'w ' + r.w, r => r.p + '%'])}
    <h3>Pending consequences (${S.pending.length})</h3>${tbl(S.pending.slice().sort((a, b) => a.due - b.due).slice(0, 40), [p => 'due ' + p.due, p => p.direct || p.src?.ev, p => { const L = p.direct ? null : (G.LIB[p.src.ev]?.[p.src.base ? 'later' : 'opts']); const x = p.direct ? null : p.src.base ? L?.[p.src.l] : L?.[p.src.o]?.later?.[p.src.l]; return x ? (x.ev || x.note || 'effect') + ' · p ' + (typeof x.p === 'function' ? Math.round(x.p(S, p.ctx) * 100) + '% now' : Math.round((x.p ?? 1) * 100) + '%') : ''; }])}
    <h3>Last consequence checks</h3>${tbl(d.pendingChecks || [], ['from', 'what', r => r.p + '%', r => (r.fired ? 'fired' : 'averted')])}
    <h3>Indicator changes and causes (this and last month)</h3>${tbl(thisMonth.slice().reverse(), ['t', 'k', r => (r.d > 0 ? '+' : '') + r.d, 'c'])}
    <h3>Economy</h3><pre>${esc(JSON.stringify({ growth: S.econ.growth, potential: S.econ.potential, inflation: S.econ.inflation, unemployment: S.econ.unemployment, rate: S.econ.rate, avgRate: S.econ.avgRate, premium: S.econ.premium, confidence: S.econ.confidence, productivity: S.econ.prod, globalCycle: S.econ.global, shocks: { growth: S.econ.growthShock, inflation: S.econ.infShock, unemployment: S.econ.unShock }, revenue: S.econ.revenue, spending: S.econ.spending, deficitPct: S.econ.deficitPct, debtRatio: S.econ.debtRatio, emissions: S.econ.emissions, effectiveSpend: S.econ.eff, approvalTarget: d.approvalTarget, expectations: S.expect }, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v), 1))}</pre>
    <h3>Election probability (300 simulations now)</h3><pre>${esc(JSON.stringify({ majority: wc.majority, hung: wc.hung, votingIntentionTerms: S.vi.terms, lastElection: d.lastElection, lastVote: d.lastVote, lastContest: d.lastContest }, (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v), 1))}</pre>
    <h3>State history (last 6 months)</h3><pre>${esc(JSON.stringify(S.history.slice(-6), null, 0))}</pre>
    <button class="btn" data-a="diagoff">Turn diagnostics off</button></div>`;
}

// ---------- events ----------
function openCareer(s) {
  S = s; ui.budget = null; ui.elec = null; ui.picks = []; screen = 'game';
  const h = location.hash.slice(1); view = ['office', 'cabinet', 'treasury', 'news', 'legacy'].includes(h) ? h : 'office';
  render(); scrollTo(0, 0);
}
function monthSummary(before) {
  if (!before || !S.history.length) return;
  const a = Math.round(S.ind.approval - before.approval), ec = Math.round(S.ind.economy - before.economy);
  toast(`${G.dateLabel(S)} · approval ${a >= 0 ? '+' : ''}${a} · economy ${ec >= 0 ? '+' : ''}${ec}`);
}

app.addEventListener('click', async ev => {
  const t = ev.target.closest('[data-a]'); if (!t) return;
  const a = t.dataset.a, v = t.dataset.v;
  if (a === 'bgclose') { if (ev.target === t) { ui.sheet = null; render(); } return; }
  const u = ui.setup;
  switch (a) {
    case 'new': startSetup(t.dataset.mode); break;
    case 'continue': { const s = store.load(t.dataset.id); ui.sheet = null; if (s) openCareer(s); else toast('That save could not be loaded'); break; }
    case 'loads': ui.sheet = { k: 'loads' }; renderTitle(); app.insertAdjacentHTML('beforeend', sheetHTML()); break;
    case 'import': ui.sheet = { k: 'import' }; if (screen === 'title') { renderTitle(); app.insertAdjacentHTML('beforeend', sheetHTML()); } else render(); break;
    case 'delsave': store.remove(t.dataset.id); ui.sheet = { k: 'loads' }; renderTitle(); app.insertAdjacentHTML('beforeend', sheetHTML()); break;
    case 'theme': { const order = ['auto', 'light', 'dark']; setTheme(order[(order.indexOf(themeNow()) + 1) % 3]); render(); if (screen === 'title') renderTitle(); break; }
    case 'ver': { ui.verTaps = (ui.verTaps || 0) + 1; if (ui.verTaps >= 5) { ui.diag = !ui.diag; store.pref.set('diag', ui.diag ? '1' : '0'); ui.verTaps = 0; toast(ui.diag ? 'Diagnostics on' : 'Diagnostics off'); renderTitle(); } break; }
    case 'home': screen = 'title'; S = null; ui.sheet = null; history.replaceState(null, '', location.pathname + location.search); render(); break;
    case 'colour': u.colour = v; renderSetup(); break;
    case 'ideo': u.ideology = v; renderSetup(); break;
    case 'diff': u.difficulty = v; renderSetup(); break;
    case 'crisis': u.crisis = v; renderSetup(); break;
    case 's2': u.name = document.getElementById('f-name').value; u.party = document.getElementById('f-party').value; u.step = 2; renderSetup(); scrollTo(0, 0); break;
    case 'reroll': u.seed = rand32(); renderSetup(); break;
    case 's3': u.step = 3; u.picks = []; renderSetup(); scrollTo(0, 0); break;
    case 'sback': u.step--; renderSetup(); break;
    case 'pick': { const list = screen === 'setup' ? u.picks : ui.picks; const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); else if (list.length < 5) list.push(v); else toast('Five promises only: remove one first'); render(); break; }
    case 'enter': { const s = u.preview; G.startTerm(s, u.picks); ui.setup = null; persist(); openCareer(s); break; }
    case 'newterm': G.startTerm(S, ui.picks); ui.picks = []; persist(); view = 'office'; render(); scrollTo(0, 0); break;
    case 'nav': view = v; ui.sheet = null; render(); scrollTo(0, 0); break;
    case 'choose': { if (S.phase === 'campaign') G.campaignChoose(S, +v); else G.choose(S, +v); persist(); render(); document.querySelector('.outcome')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); break; }
    case 'proceed': { const before = { ...S.ind }; const turn = S.turn; G.proceed(S); persist(); render(); if (S.turn !== turn) { monthSummary(before); scrollTo(0, 0); } break; }
    case 'campnext': G.campaignNext(S); persist(); render(); scrollTo(0, 0); break;
    case 'campaign': G.beginCampaign(S); persist(); render(); break;
    case 'skipcount': if (ui.elec) { ui.elec.k = 450; ui.elec.done = true; clearInterval(ui.elec.timer); ui.elec.timer = null; } render(); break;
    case 'afterelection': G.afterElection(S); ui.elec = null; ui.picks = []; persist(); render(); scrollTo(0, 0); break;
    case 'keepbudget': G.submitBudget(S, { ...S.budget }); ui.budget = null; persist(); render(); break;
    case 'resetbudget': ui.budget = { ...S.budget }; render(); break;
    case 'submitbudget': { const res = G.submitBudget(S, { ...ui.budget }); ui.budget = null; persist(); toast(res.markets ? 'Budget pulled: markets would not fund it' : res.pass ? 'Budget passed' : `Budget defeated (${res.vote.ayes}–${res.vote.noes})`); view = 'office'; render(); scrollTo(0, 0); break; }
    case 'reshuffle': ui.sheet = { k: 'reshuffle', role: v }; render(); break;
    case 'appoint': { G.reshuffle(S, t.dataset.role, v); ui.sheet = null; persist(); toast('Reshuffle complete'); render(); break; }
    case 'menu': ui.sheet = { k: 'menu' }; render(); break;
    case 'diag': ui.sheet = { k: 'diag' }; render(); break;
    case 'diagoff': ui.diag = false; store.pref.set('diag', '0'); ui.sheet = null; render(); break;
    case 'closesheet': ui.sheet = null; if (screen === 'title') renderTitle(); else render(); break;
    case 'exit': persist(); screen = 'title'; S = null; ui.sheet = null; history.replaceState(null, '', location.pathname + location.search); render(); break;
    case 'export': ui.sheet = { k: 'export' }; render(); break;
    case 'copyexport': try { await navigator.clipboard.writeText(document.getElementById('exp-text').value); toast('Save copied'); } catch { document.getElementById('exp-text').select(); toast('Select the text and copy it'); } break;
    case 'download': { try { const blob = new Blob([store.exportText(S)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `mandate-${S.pm.name.replace(/\W+/g, '-').toLowerCase()}-${G.dateLabel(S).replace(' ', '-').toLowerCase()}.json`; document.body.appendChild(link); link.click(); link.remove(); } catch { toast('Downloads are blocked here: use Copy'); } break; }
    case 'doimport': {
      const err = document.getElementById('imp-err');
      try {
        const f = document.getElementById('imp-file').files[0];
        const txt = f ? await f.text() : document.getElementById('imp-text').value;
        const s = store.importText(txt); store.save(s, G.dateLabel(s)); ui.sheet = null; openCareer(s); toast('Save imported');
      } catch (e) { err.textContent = e.message || 'Could not read that save.'; }
      break;
    }
    case 'early': ui.sheet = null; G.callEarly(S); persist(); view = 'office'; render(); break;
    case 'stepdown': if (t.dataset.confirm === '1' || ui.confirmStep) { ui.confirmStep = false; ui.sheet = null; G.retire(S); persist(); render(); } else { ui.confirmStep = true; t.textContent = 'Tap again to confirm'; } break;
    case 'copyshare': try { await navigator.clipboard.writeText(document.getElementById('share-text').textContent); toast('Copied'); } catch { toast('Select the text to copy it'); } break;
  }
});

app.addEventListener('input', ev => {
  const el = ev.target;
  if (el.matches('input[type=range][data-k]') && ui.budget) {
    ui.budget[el.dataset.k] = +el.value;
    const y = scrollY; render(); scrollTo(0, y);
    document.getElementById(el.id)?.focus();
  }
  if (el.id === 'f-name' && ui.setup) ui.setup.name = el.value;
  if (el.id === 'f-party' && ui.setup) ui.setup.party = el.value;
});

addEventListener('hashchange', () => { const h = location.hash.slice(1); if (S && screen === 'game' && ['office', 'cabinet', 'treasury', 'news', 'legacy'].includes(h) && h !== view) { view = h; render(); } });
addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; render(); } });

// ---------- boot ----------
function boot(data) {
  const id = data?.id;
  const s = id ? store.load(id) : null;
  if (s) { view = data.view || 'office'; openCareer(s); } else render();
}
try { if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch {}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? null);
