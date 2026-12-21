// Flick XI app: screens, input controller and game loop. Game rules live in match.js, physics in physics.js.
import { FORMATS, FORMATIONS, DEFAULT_FORMATION, MATCH_LENGTHS, DIFFICULTIES, AI_CLUBS, COLOURS, TURN_SECONDS, ATTR } from './config.js';
import { STEP, cloneWorld, flick as pFlick, step as pStep, firstContact, travel } from './physics.js';
import { createMatch, doFlick, simStep, resolve, forfeit, serialize, deserialize, summary, effectivePower, isTraining, buildWorld } from './match.js';
import { chooseAsync, LEVELS } from './ai.js';
import { makeView, fit, draw, toPitch } from './render.js';
import { sfx, unlock, setAudio } from './audio.js';
import * as store from './storage.js';
import * as PEN from './penalty.js';
import * as CAR from './career.js';
import { puzzle as dailyPuzzle, dateKey, newProgress, applyFlick, CHALLENGES } from './daily.js';
import { ACHIEVEMENTS, PITCHES, DISCS, isUnlocked, afterMatch, grant } from './progress.js';

const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = store.prefs();
const reduceMotion = () => !P.motion || matchMedia('(prefers-reduced-motion: reduce)').matches;

let M = null;             // current match
let view = null;
let sel = null, aim = null, drag = null, spin = 0;
let turnLeft = TURN_SECONDS, paused = false, aiBusy = false, aiAnim = null;
let evIdx = 0, acc = 0, last = 0, time = 0, netJiggle = null, startedAt = 0, preview = null, previewKey = '';
let toastT = 0, bannerT = 0, lastWallSfx = 0;
let prev = null, prevW = null, trail = [];   // render interpolation between fixed physics steps
let CTX = { kind: 'quick' };   // what the current match belongs to: quick, local, training, career, cup, survival, pens, daily
let DZ = null;                 // Daily Finish state: { pz, pr, practice, demo }
let lastPower = 0;
const D = () => store.load();
const PROG = () => D().prog;
const isPens = () => M && M.kind === 'pens';
const isDaily = () => M && M.opts && M.opts.mode === 'daily';
const noClock = () => isTraining(M) || isDaily();
function say(t) { const el = $('sr'); if (el && t) { el.textContent = ''; setTimeout(() => { el.textContent = t; }, 30); } }

/* ---------- theme, audio ---------- */
function applyTheme() {
  if (P.theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', P.theme);
  setAudio(P.sound, P.haptics);
}

/* ---------- home ---------- */
const ICON = {
  quick: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
  local: '<circle cx="8" cy="9" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16.5" cy="9" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 19c.8-3 2.8-4.5 5-4.5s4.2 1.5 5 4.5M11.5 19c.8-3 2.8-4.5 5-4.5s4.2 1.5 5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  modes: '<rect x="4" y="4" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="13" y="4" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="4" y="13" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="13" y="13" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>',
  train: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/>',
  stats: '<path d="M5 19V11M12 19V5M19 19v-6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  career: '<path d="M6 4h12v4a6 6 0 0 1-12 0z M9 18h6M12 14v4M6 6H3.5a2.5 2.5 0 0 0 2.6 3.4M18 6h2.5a2.5 2.5 0 0 1-2.6 3.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  daily: '<rect x="4" y="5" width="16" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 10h16M9 3v4M15 3v4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="15" r="2" fill="currentColor"/>',
  settings: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" width="22" height="22">${ICON[k]}</svg>`;

function renderHome() {
  document.querySelectorAll('#sizeSeg button').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.size === P.size)));
  $('quickLine').textContent = `${P.rules === 'tactical' ? 'Tactical' : 'Arcade'} · ${DIFFICULTIES[P.difficulty]} · ${MATCH_LENGTHS[P.length].label} · ${FORMATIONS[P.size][P.formation[P.size]].name} ${P.formation[P.size]}`;
  $('resumeBtn').hidden = !store.load().active;
  $('homeMenu').innerHTML = [
    ['career', 'Career'], ['daily', 'Daily Finish'], ['local', 'Multiplayer'], ['modes', 'Game modes'], ['stats', 'Statistics'], ['settings', 'Settings'],
  ].map(([k, l]) => `<button data-go="${k}">${svg(k)}<span>${l}${k === 'daily' && dailyDoneToday() ? ' ✓' : ''}</span></button>`).join('');
}
function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id)); }

/* ---------- sheets ---------- */
function openSheet(html, wire) { $('sheetIn').innerHTML = html; $('sheet').hidden = false; wire && wire($('sheetIn')); const f = $('sheetIn').querySelector('button'); f && f.focus({ preventScroll: true }); }
function closeSheet() { $('sheet').hidden = true; $('sheetIn').innerHTML = ''; }
const head = (t, close = true) => `<div class="shead"><h2>${t}</h2>${close ? '<button class="x" data-close aria-label="Close">×</button>' : ''}</div>`;
const seg = (name, items, cur) => `<div class="seg wrap" data-seg="${name}">${items.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
function wireSegs(root, on) {
  root.querySelectorAll('[data-seg]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    on(g.dataset.seg, b.dataset.v);
  }));
  root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
}

function setupSheet(mode) {
  const o = { size: P.size, rules: P.rules, difficulty: P.difficulty, length: P.length, f0: P.formation[P.size], f1: DEFAULT_FORMATION[P.size], c0: P.colours[0], c1: P.colours[1], club: P.club, p2: 'Player 2' };
  const draw = () => {
    const forms = (key, cur) => `<div class="forms" data-form="${key}">${Object.entries(FORMATIONS[o.size]).map(([k, f]) => `<button data-v="${k}" class="${k === cur ? 'on' : ''}"><b>${k}</b><span>${f.name}</span></button>`).join('')}</div>`;
    const sw = (key, cur, other) => `<div class="sw" data-sw="${key}">${COLOURS.map(([n, c]) => `<button data-v="${c}" style="background:${c}" class="${c === cur ? 'on' : ''}" ${c === other ? 'disabled' : ''} aria-label="${n}"></button>`).join('')}</div>`;
    openSheet(`${head(mode === 'local' ? 'Local multiplayer' : 'Quick match')}
      <h3>Team size</h3>${seg('size', [[3, '3-a-side'], [5, '5-a-side']], o.size)}
      <p class="note">${o.size === 3 ? 'Open pitch, quick counters, shooting accuracy matters most. 2–3 minutes.' : 'More passing, more cover, positioning and rebounds matter. 3–5 minutes.'}</p>
      <h3>Rules</h3>${seg('rules', [['arcade', 'Arcade'], ['tactical', 'Tactical']], o.rules)}
      <p class="note">${o.rules === 'arcade' ? 'Alternate flicks, equal pieces, no bonus turns.' : 'A clean pass earns a bonus flick; an interception earns a counter flick; spin; small position differences (defenders heavier, wingers lighter, strikers shoot harder).'}</p>
      ${mode === 'quick' ? `<h3>Opponent</h3>${seg('difficulty', DIFFICULTIES.map((d, i) => [i, d]), o.difficulty)}` : ''}
      <h3>Match length</h3>${seg('length', Object.entries(MATCH_LENGTHS).map(([k, l]) => [k, l.label]), o.length)}
      <h3>${mode === 'local' ? 'Player 1 formation' : 'Your formation'}</h3>${forms('f0', o.f0)}
      ${mode === 'local' ? `<h3>Player 2 formation</h3>${forms('f1', o.f1)}` : ''}
      <h3>Colours</h3><div class="row2"><div>${sw('c0', o.c0, o.c1)}</div><div>${sw('c1', o.c1, o.c0)}</div></div>
      <div class="row2"><input type="text" id="nm0" maxlength="20" value="${esc(o.club)}" aria-label="Your club name">${mode === 'local' ? `<input type="text" id="nm1" maxlength="20" value="${esc(o.p2)}" aria-label="Player 2 name">` : '<span></span>'}</div>
      <button class="primary" id="go">Kick off</button>`, root => {
      wireSegs(root, (k, v) => {
        if (k === 'size') { o.size = +v; o.f0 = P.formation[o.size]; o.f1 = DEFAULT_FORMATION[o.size]; keepNames(); draw(); return; }
        if (k === 'difficulty') o.difficulty = +v; else o[k] = v;
        if (k === 'rules') { keepNames(); draw(); }
      });
      root.querySelectorAll('[data-form]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; o[g.dataset.form] = b.dataset.v; g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }));
      root.querySelectorAll('[data-sw]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; o[g.dataset.sw] = b.dataset.v; keepNames(); draw(); }));
      $('go').addEventListener('click', () => {
        keepNames();
        Object.assign(P, { size: o.size, rules: o.rules, difficulty: o.difficulty, length: o.length, club: o.club || 'FC27', colours: [o.c0, o.c1] });
        P.formation[o.size] = o.f0; store.save();
        closeSheet();
        startMatch(mode, o);
      });
    });
  };
  const keepNames = () => { const a = $('nm0'), b = $('nm1'); if (a) o.club = a.value.trim() || 'FC27'; if (b) o.p2 = b.value.trim() || 'Player 2'; };
  draw();
}

function modesSheet() {
  const items = [
    ['quick', 'Quick Match', 'Play the computer: five levels, both team sizes', ''],
    ['local', 'Local Multiplayer', 'Two players, one device', ''],
    ['train', 'Training Ground', 'Shooting, rebounds and passing drills, full trajectory assist', ''],
    ['career', 'Career', 'Create a club and climb five divisions', ''],
    ['cup', 'Cup Competition', 'Quarter-final, semi-final, final. Level after time: golden goal, then penalties', ''],
    ['daily', 'Daily Finish', 'The same football puzzle for everyone, every day', ''],
    ['survival', 'Survival', `Win in a row against rising opposition · best ${D().survival[P.size].best}`, ''],
    ['pens', 'Penalty Shootout', 'Alternate taking and saving, best of five', ''],
  ];
  openSheet(`${head('Game modes')}<div class="list">${items.map(([k, t, d, s]) => `<button ${k ? `data-go="${k}"` : 'disabled'}><div><b>${t}</b><span>${d}</span></div>${s ? `<span class="soon">${s}</span>` : '›'}</button>`).join('')}</div>`, root => {
    wireSegs(root, () => {});
    root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
  });
}

const DRILLS = {
  shoot: { name: 'Free shooting', d: 'Only a keeper to beat. Learn power and angles.', away: size => [{ role: 'GK', x: 0.5, y: 0.935, n: 1 }] },
  wall: { name: 'Beat the wall', d: 'A full defensive line. Find the gaps.', away: size => FORMATIONS[size][size === 3 ? '2-0' : '3-0-1'].p },
  bank: { name: 'Rebounds', d: 'The direct lane is blocked: use the side cushions.', away: size => [{ role: 'GK', x: 0.5, y: 0.935, n: 1 }, { role: 'DEF', x: 0.42, y: 0.85, n: 4 }, { role: 'DEF', x: 0.58, y: 0.85, n: 5 }] },
  pass: { name: 'Passing', d: 'Keeper plus two markers. Work it through, then score.', away: size => [{ role: 'GK', x: 0.5, y: 0.935, n: 1 }, { role: 'DEF', x: 0.3, y: 0.7, n: 4 }, { role: 'DEF', x: 0.7, y: 0.7, n: 5 }] },
};
function trainSheet() {
  const o = { size: P.size, drill: 'shoot', rules: P.rules };
  const draw = () => openSheet(`${head('Training ground')}
    <h3>Team size</h3>${seg('size', [[3, '3-a-side'], [5, '5-a-side']], o.size)}
    <h3>Drill</h3><div class="list">${Object.entries(DRILLS).map(([k, d]) => `<button data-drill="${k}" style="${k === o.drill ? 'outline:2px solid var(--accent)' : ''}"><div><b>${d.name}</b><span>${d.d}</span></div></button>`).join('')}</div>
    <h3>Rules</h3>${seg('rules', [['arcade', 'Arcade'], ['tactical', 'Tactical (spin, attributes)']], o.rules)}
    <p class="note">Unlimited flicks, the defenders stay still, and nothing here counts towards your records.</p>
    <button class="primary" id="go">Start training</button>`, root => {
    wireSegs(root, (k, v) => { o[k] = k === 'size' ? +v : v; });
    root.querySelectorAll('[data-drill]').forEach(b => b.addEventListener('click', () => { o.drill = b.dataset.drill; draw(); }));
    $('go').addEventListener('click', () => { closeSheet(); startMatch('training', { ...o, f0: P.formation[o.size] }); });
  });
  draw();
}

function statsSheet() {
  const f = { size: 'all', rules: 'all', mode: 'all', diff: 'all' };
  const draw = () => {
    const a = store.aggregate(f);
    const pct = (n, d) => d ? Math.round(100 * n / d) + '%' : '–';
    const mins = Math.round(a.secs / 60);
    openSheet(`${head('Statistics')}
      ${seg('size', [['all', 'All sizes'], [3, '3-a-side'], [5, '5-a-side']], f.size)}
      ${seg('rules', [['all', 'All rules'], ['arcade', 'Arcade'], ['tactical', 'Tactical']], f.rules)}
      ${seg('mode', [['all', 'All modes'], ['quick', 'Quick'], ['career', 'Career'], ['cup', 'Cup'], ['survival', 'Survival'], ['local', 'Local']], f.mode)}
      ${f.mode === 'quick' ? seg('diff', [['all', 'Any level'], ...DIFFICULTIES.map((d, i) => [i, d])], f.diff) : ''}
      ${a.played ? `<div class="kv">
        <div><b>${a.played}</b><span>Matches</span></div><div><b>${a.w}-${a.d}-${a.l}</b><span>W-D-L</span></div><div><b>${pct(a.w, a.played)}</b><span>Win rate</span></div>
        <div><b>${a.gf}</b><span>Goals scored</span></div><div><b>${a.ga}</b><span>Conceded</span></div><div><b>${a.cs}</b><span>Clean sheets</span></div>
        <div><b>${pct(a.onT, a.shots)}</b><span>Shot accuracy</span></div><div><b>${pct(a.gf, a.shots)}</b><span>Conversion</span></div><div><b>${a.best}</b><span>Best win streak</span></div>
        <div><b>${a.big ? a.big.join('–') : '–'}</b><span>Biggest win</span></div><div><b>${mins}</b><span>Minutes played</span></div><div><b>${pct(a.ga, a.played * 1) === '–' ? '–' : (a.ga / a.played).toFixed(1)}</b><span>Conceded a game</span></div>
      </div>` : '<p class="note">No matches in this filter yet. Records are kept separately for each team size, rule set, mode and level; training never counts.</p>'}
      <h3>Modes</h3>${modeTiles(f.size)}
      <button class="ghost" id="achBtn">Achievements · ${Object.keys(PROG().ach).length}/${ACHIEVEMENTS.length}</button>
      <p class="note">Shot accuracy: shots heading between the posts ÷ shots. Conversion: goals ÷ shots. A shot is a flick that sends the ball towards the goal from the attacking 60% of the pitch, or a goal. Level after a knockout counts as the result after golden goal or penalties.</p>`, root => { wireSegs(root, (k, v) => { f[k] = v; draw(); }); $('achBtn').addEventListener('click', achSheet); });
  };
  draw();
}

function modeTiles(size) {
  const d = D(), sizes = size === 'all' ? [3, 5] : [+size], T = PROG().totals;
  const sum = fn => sizes.reduce((a, z) => a + fn(z), 0), max = fn => Math.max(...sizes.map(fn));
  const cars = sizes.map(z => d.careers[z]).filter(Boolean);
  const daily = sizes.reduce((a, z) => a + Object.values(d.daily[z]).filter(r => r.solved).length, 0);
  return `<div class="kv">
    <div><b>${max(z => d.survival[z].best)}</b><span>Best Survival run</span></div><div><b>${max(z => dailyStreak(z))}</b><span>Daily streak</span></div><div><b>${max(z => d.dailyBest[z])}</b><span>Longest daily streak</span></div>
    <div><b>${daily}</b><span>Dailies solved</span></div><div><b>${sum(z => d.cups[z]) + cars.reduce((a, c) => a + c.trophies.cup.length, 0)}</b><span>Cups won</span></div><div><b>${cars.reduce((a, c) => a + c.trophies.league.length, 0)}</b><span>Career titles</span></div>
    <div><b>${cars.reduce((a, c) => a + c.records.promotions, 0)}</b><span>Promotions</span></div><div><b>${cars.length ? cars.map(c => `S${c.season}`).join(' · ') : '–'}</b><span>Career season</span></div><div><b>${T.shootW || 0}/${T.shootP || 0}</b><span>Shootouts won</span></div>
  </div>`;
}

function settingsSheet() {
  const tg = (k, l) => `<label class="tg"><span>${l}</span><input type="checkbox" data-pref="${k}" ${P[k] ? 'checked' : ''}></label>`;
  openSheet(`${head('Settings')}
    <h3>Appearance</h3>${seg('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], P.theme)}
    <h3>Feedback</h3>${tg('sound', 'Sound')}${tg('haptics', 'Haptics (where supported)')}${tg('motion', 'Decorative animation')}
    <h3>Your club</h3><input type="text" id="club" maxlength="20" value="${esc(P.club)}" aria-label="Club name">
    <h3>Locker: pitch</h3><div class="locker" data-lock="pitch">${PITCHES.map(x => { const ok = isUnlocked(x, PROG()); return `<button data-v="${x.id}" class="${curPitch().id === x.id ? 'on' : ''}" ${ok ? '' : 'disabled'} aria-label="${esc(x.t)}${ok ? '' : ': locked, ' + esc(x.hint)}"><i style="background:linear-gradient(90deg,${x.grass} 50%,${x.stripe} 50%);border-color:${x.line}"></i><b>${esc(x.t)}</b><span>${ok ? '' : '🔒 ' + esc(x.hint)}</span></button>`; }).join('')}</div>
    <h3>Locker: discs</h3><div class="locker" data-lock="disc">${DISCS.map(x => { const ok = isUnlocked(x, PROG()); return `<button data-v="${x.id}" class="${curDisc() === x.id ? 'on' : ''}" ${ok ? '' : 'disabled'}><b>${esc(x.t)}</b><span>${ok ? '' : '🔒 ' + esc(x.hint)}</span></button>`; }).join('')}</div>
    <p class="note">Cosmetic only: pitches and discs never change the physics.</p>
    <h3>Data</h3><button class="ghost" id="reset">Reset all records</button>
    <p class="note">Flick XI · physics v2 · plays offline once loaded · no account, no ads, nothing to buy.</p>`, root => {
    wireSegs(root, (k, v) => { P[k] = v; store.save(); applyTheme(); });
    root.querySelectorAll('[data-lock]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; P[g.dataset.lock] = b.dataset.v; store.save(); g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); }));
    root.querySelectorAll('[data-pref]').forEach(i => i.addEventListener('change', () => { P[i.dataset.pref] = i.checked; store.save(); applyTheme(); }));
    $('club').addEventListener('change', e => { P.club = e.target.value.trim() || 'FC27'; store.save(); });
    let armed = false;
    $('reset').addEventListener('click', e => { if (!armed) { armed = true; e.target.textContent = 'Tap again to delete every record'; return; } store.resetAll(); Object.assign(P, store.prefs()); closeSheet(); renderHome(); });
  });
}

/* ---------- match lifecycle ---------- */
// A colour for the opponent that doesn't clash with ours.
function pickColour(mine, theirs) {
  const d = (a, b) => { const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16); return Math.abs((x >> 16) - (y >> 16)) + Math.abs(((x >> 8) & 255) - ((y >> 8) & 255)) + Math.abs((x & 255) - (y & 255)); };
  for (const c of theirs) if (d(c, mine) > 160) return c;
  return COLOURS.map(c => c[1]).find(c => d(c, mine) > 200) || '#6EA6DB';
}

function startMatch(mode, o, ctx = { kind: mode }) {
  unlock();
  CTX = ctx;
  if (mode !== 'daily') DZ = null;
  const training = mode === 'training', daily = mode === 'daily', solo = training || daily;
  const names = o.names || (mode === 'local' ? [o.club, o.p2] : training ? [P.club, 'Training'] : [P.club, AI_CLUBS[o.difficulty]]);
  const colours = o.colours || [o.c0 || P.colours[0], o.c1 || P.colours[1]];
  const aiForm = solo ? DEFAULT_FORMATION[o.size] : mode === 'local' ? o.f1 : aiFormation(o.size, o.difficulty, 0, 0, 0);
  const opts = {
    size: o.size, rules: daily ? 'arcade' : o.rules, mode, length: solo ? 'f20' : o.length,
    difficulty: o.difficulty ?? P.difficulty, controllers: mode === 'local' ? ['human', 'human'] : solo ? ['human', 'none'] : ['human', 'ai'],
    names, colours, formations: [o.f0 || P.formation[o.size], aiForm], first: solo ? 0 : P.nextKick, knockout: !!o.knockout, ctx,
  };
  if (training) opts.custom = [null, DRILLS[o.drill].away(o.size)];
  if (daily) opts.layout = o.layout;
  if (!solo) { P.nextKick = 1 - P.nextKick; store.save(); }
  M = createMatch(opts);
  beginMatch();
}
const saveable = () => M && !isPens() && !isTraining(M) && !isDaily();

function beginMatch() {
  sel = aim = drag = aiAnim = null; spin = 0; paused = false; aiBusy = false; preview = null; previewKey = '';
  evIdx = 0; acc = 0; startedAt = performance.now();
  M.atKickoff = true;
  show('match');
  renderHUD();
  requestAnimationFrame(() => { fit(view, M.fmt); startTurn(); });
  if (saveable()) { setTimeout(() => sfx.whistle(), 150); store.setActive(serialize(M)); }
  if (isDaily()) banner(DZ.demo ? 'SOLUTION' : 'DAILY', esc(DZ.pz.title));
}

// Legendary and World Class manage their formation by the score; others stay balanced.
function aiFormation(size, diff, mine, theirs, frac) {
  if (diff < 3) return DEFAULT_FORMATION[size];
  if (mine > theirs && frac > 0.6) return size === 3 ? '2-0' : '3-0-1';
  if (theirs > mine) return size === 3 ? '0-2' : '1-1-2';
  return DEFAULT_FORMATION[size];
}

const isHumanTurn = () => M && M.opts.controllers[M.turn] === 'human';

function startTurn() {
  if (!M || M.over) return;
  turnLeft = TURN_SECONDS; sel = null; aim = null; drag = null; preview = null;
  if (isPens()) {
    sel = PEN.allowedPiece(M); renderHUD();
    const t = PEN.actorTeam(M), nm = M.opts.names[t];
    if (M.opts.controllers[t] === 'ai') { if (!paused) penAI(); }
    else say(M.phase === 'keeper' ? `${nm}: choose your dive` : `${nm}: take the penalty`);
    return;
  }
  renderHUD();
  if (isDaily() && DZ.demo) {
    const c = DZ.demo.q.shift();
    if (c) { sel = c.id; aiAnim = { ...c, t: 0, dur: reduceMotion() ? 0.2 : 0.75 }; }
    return;
  }
  if (M.opts.controllers[M.turn] === 'ai' && !paused) runAI();
  else if (!isDaily() && !isTraining(M)) say(M.opts.mode === 'local' ? `${M.opts.names[M.turn]}'s turn` : 'Your turn');
}

/* ---------- worker: AI search and Daily Finish puzzles off the main thread (falls back to the main thread) ---------- */
let worker = null, wid = 0, noWorker = false;
const wcb = new Map();
function work(msg, timeout = 12000) {
  return new Promise((res, rej) => {
    if (noWorker) return rej(new Error('no worker'));
    try {
      if (!worker) {
        worker = new Worker(new URL('./ai-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = e => { const f = wcb.get(e.data.id); if (f) { wcb.delete(e.data.id); f(e.data); } };
        worker.onerror = () => { noWorker = true; worker = null; for (const f of wcb.values()) f({ ok: false, err: 'worker failed' }); wcb.clear(); };
      }
    } catch { noWorker = true; return rej(new Error('no worker')); }
    const id = ++wid, t = setTimeout(() => { wcb.delete(id); rej(new Error('timeout')); }, timeout);
    wcb.set(id, d => { clearTimeout(t); d.ok ? res(d.r) : rej(new Error(d.err)); });
    worker.postMessage({ ...msg, id });
  });
}

async function runAI() {
  if (aiBusy) return;
  aiBusy = true;
  const me = M, t0 = performance.now();
  const seed = (me.flicksUsed + 1) * 7919 + me.score[0] * 31 + me.score[1] * 17 + Math.floor(Math.random() * 1e6);
  const mv = await work({ type: 'think', state: serialize(me), level: me.opts.difficulty, seed }, 8000)
    .catch(() => chooseAsync(me, me.opts.difficulty, seed));
  const wait = Math.max(0, 450 - (performance.now() - t0));
  await new Promise(r => setTimeout(r, wait));
  aiBusy = false;
  if (M !== me || me.over || me.phase !== 'aim') return;
  sel = mv.id;
  aiAnim = { ...mv, t: 0, dur: reduceMotion() ? 0.15 : 0.55 };
}

function fire(id, angle, power) {
  if (isPens()) {
    const local = M.opts.controllers.every(c => c === 'human');
    if (M.phase === 'keeper') {
      PEN.setDive(M, angle, power); sel = aim = drag = null; setPower(0); sfx.tick();
      if (M.opts.controllers[PEN.actorTeam(M) === 0 ? 1 : 0] !== 'ai' || local) toast(local ? 'Dive locked in. Hand over to the taker.' : 'Dive locked in');
      startTurn(); return;
    }
    if (!PEN.shoot(M, angle, power)) return;
    sfx.flick(power); sel = aim = drag = preview = null; evIdx = 0; acc = 0; setPower(0); renderHUD(); return;
  }
  lastPower = power;
  if (!doFlick(M, id, angle, power, spin)) return;
  M.atKickoff = false;
  sfx.flick(power);
  sel = null; aim = null; drag = null; preview = null; evIdx = 0; acc = 0;
  setPower(0);
  renderHUD();
}

function onResolved() {
  if (isPens()) return penResolved();
  if (isDaily()) return dailyResolved();
  const prevScore = M.score.slice();
  const out = resolve(M);
  const scored = M.score[0] !== prevScore[0] || M.score[1] !== prevScore[1];
  if (scored) {
    const t = M.lastGoal;
    banner(M.msg === 'Own goal' ? 'OWN GOAL' : 'GOAL', `${esc(M.opts.names[t])} ${M.score[0]}–${M.score[1]}`);
    say(`Goal, ${M.opts.names[t]}. ${M.score[0]}–${M.score[1]}`);
    // AI formation management at the restart
    if (!M.over && M.opts.controllers[1] === 'ai') {
      const frac = M.len.flicks ? M.flicksUsed / M.len.flicks : M.len.seconds ? M.clock / M.len.seconds : 0;
      const nf = aiFormation(M.opts.size, M.opts.difficulty, M.score[1], M.score[0], frac);
      if (nf !== M.opts.formations[1]) { M.opts.formations[1] = nf; M.w = buildWorld(M.opts, M.opts.formations, M.turn); toast(`${M.opts.names[1]} switch to ${nf}`); }
    }
    M.atKickoff = true;
  } else if (M.msg) toast(M.msg);
  if (saveable()) store.setActive(M.over ? null : serialize(M));
  if (M.over) { setTimeout(() => { sfx.whistle(); fullTime(); }, scored ? 1100 : 400); renderHUD(); return; }
  if (scored) { M.phase = 'pause'; setTimeout(() => { if (M) { M.phase = 'aim'; startTurn(); } }, reduceMotion() ? 500 : 1150); renderHUD(); return; }
  startTurn();
}

function fullTime() {
  if (M.result && M.result.pens) {
    const match = M, o = match.opts;
    banner('PENALTIES', `${match.score[0]}–${match.score[1]} after golden goal`);
    setTimeout(() => startShootout({ size: o.size, names: o.names, colours: o.colours, controllers: o.controllers, difficulty: o.difficulty, first: 0 }, match), 1200);
    return;
  }
  matchOver(M.result.winner, null);
}

// The end of a real match: records, achievements, then what the mode does next (career, cup, survival).
function matchOver(winner, pens) {
  const secs = Math.round((performance.now() - startedAt) / 1000);
  const local = M.opts.mode === 'local', kind = CTX.kind;
  store.record(M, secs, winner);
  const got = afterMatch(PROG(), { ...M, result: { winner } }, { mode: M.opts.mode, difficulty: M.opts.difficulty, size: M.opts.size });
  const [a, b] = M.score, n = M.opts.names;
  let extra = '', primary = ['again', 'Play again'];
  if (kind === 'career') { const r = careerAfter(winner, a, b, pens); extra = r.html; got.push(...r.got); primary = ['career', r.summary ? 'Season review' : 'Continue career']; }
  else if (kind === 'cup') { const r = cupAfter(winner, a, b, pens); extra = r.html; got.push(...r.got); primary = ['cup', r.done ? 'Cup summary' : 'Next round']; }
  else if (kind === 'survival') { const r = survAfter(winner); extra = r.html; got.push(...r.got); primary = ['survival', winner === 0 ? 'Next match' : 'Survival']; }
  store.save();
  const win = winner === 0, draw = winner === -1;
  const verdict = local ? (draw ? 'Draw' : `${n[win ? 0 : 1]} win`) : draw ? 'Draw' : win ? 'Victory' : 'Defeat';
  const how = pens ? ` · pens ${pens[0]}–${pens[1]}` : M.golden && !draw ? ' · golden goal' : '';
  if (win && !local) sfx.win();
  say(`Full time. ${n[0]} ${a}, ${n[1]} ${b}${how}. ${verdict}`);
  const s0 = summary(M, 0), s1 = summary(M, 1);
  const rows = [['Goals', 'goals'], ['Shots', 'shots'], ['On target', 'onTarget'], ['Shot accuracy %', 'accuracy'], ['Conversion %', 'conversion'], ['Successful passes', 'passes'], ['Interceptions', 'interceptions'], ['Rebound shots', 'reboundShots'], ['Possession turns %', 'possession'], ['Flicks', 'flicks'], ['Bonus flicks', 'bonus'], ['Average power %', 'avgPower'], ['Own goals', 'ownGoals'], ['Longest scoring run', 'bestStreak']];
  const text = `Flick XI · ${M.opts.size}-a-side ${M.opts.rules}: ${n[0]} ${a}–${b} ${n[1]}${how}${M.opts.mode !== 'local' ? ` (${DIFFICULTIES[M.opts.difficulty]})` : ''}. Every flick counts.`;
  const achHTML = got.length ? `<div class="ach-new">${got.map(id => `<span>★ ${esc(ACHIEVEMENTS.find(x => x.id === id).t)}</span>`).join('')}</div>` : '';
  openSheet(`<div class="ft"><span class="k">FULL TIME${how ? esc(how.toUpperCase()) : ''}</span><div class="res">${esc(n[0])} ${a}–${b} ${esc(n[1])}</div><div class="verdict ${draw ? 'draw' : win ? 'win' : 'loss'}">${esc(verdict)}</div></div>
    ${achHTML}${extra}
    <div class="kv"><div><b>${s0.flicks}</b><span>Flicks taken</span></div><div><b>${s0.shots}</b><span>Shots</span></div><div><b>${s0.onTarget}</b><span>On target</span></div>
    <div><b>${s0.passes}</b><span>Successful passes</span></div><div><b>${s0.accuracy}%</b><span>Shot accuracy</span></div><div><b>${s0.possession}%</b><span>Possession turns</span></div></div>
    <details><summary>Match statistics</summary><table class="st"><thead><tr><th>${esc(n[0])}</th><th></th><th>${esc(n[1])}</th></tr></thead><tbody>${rows.map(([l, k]) => `<tr><td>${s0[k]}</td><td>${l}</td><td>${s1[k]}</td></tr>`).join('')}</tbody></table>
    <p class="note" style="margin-top:8px">Pass: the ball goes from one of your pieces to a team-mate with no opponent touch in between, travels at least 2.5 disc widths and finishes nearest your piece. Interception: your flick's last ball contact is an opponent's and the ball ends nearest them. Possession turn: the team with a piece nearest the ball when everything stops.</p></details>
    <div class="btns"><button class="primary" id="again">${primary[1]}</button><div class="btns h"><button class="ghost" id="share">Copy result</button><button class="ghost" id="home2">Home</button></div></div>`, () => {
    $('again').addEventListener('click', () => {
      const k = primary[0];
      if (k === 'career') { closeSheet(); M = null; show('home'); renderHome(); CTX.summary ? seasonReview(CTX.summary) : careerHub(); return; }
      if (k === 'cup') { closeSheet(); M = null; show('home'); renderHome(); cupSheet(); return; }
      if (k === 'survival') { if (winner === 0) { closeSheet(); survStart(); } else { closeSheet(); M = null; show('home'); renderHome(); survSheet(); } return; }
      const o = M.opts; closeSheet(); M = createMatch({ ...o, first: P.nextKick, formations: [o.formations[0], o.mode !== 'local' ? aiFormation(o.size, o.difficulty, 0, 0, 0) : o.formations[1]] }); P.nextKick = 1 - P.nextKick; store.save(); beginMatch();
    });
    $('share').addEventListener('click', async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Copy blocked'; } });
    $('home2').addEventListener('click', quitToHome);
  });
}

function pauseSheet() {
  if (!M) return;
  paused = true;
  const editable = M.opts.controllers.map(c => c === 'human');
  const forms = t => `<h3>${esc(M.opts.names[t])} formation${M.atKickoff ? '' : ' (from the next kick-off)'}</h3><div class="forms" data-team="${t}">${Object.entries(FORMATIONS[M.opts.size]).map(([k, f]) => `<button data-v="${k}" class="${k === M.opts.formations[t] ? 'on' : ''}"><b>${k}</b><span>${f.name}</span></button>`).join('')}</div>`;
  const plain = isPens() || isDaily();
  const attrs = !plain && M.opts.rules === 'tactical' ? `<details><summary>Piece attributes (Tactical)</summary><p class="note">${Object.entries(ATTR).filter(([k]) => k !== 'ALL').map(([k, a]) => `<b>${k}</b> ${a.label}`).join(' · ')}</p></details>` : '';
  openSheet(`${head('Paused', false)}
    <p class="note">${isTraining(M) ? 'Training: nothing is recorded.' : isPens() ? `Penalty shootout · ${M.opts.size}-a-side` : isDaily() ? `Daily Finish · ${esc(DZ.pz.title)}` : `${M.opts.size}-a-side · ${M.opts.rules === 'tactical' ? 'Tactical' : 'Arcade'} · ${M.len.label}${M.opts.knockout ? ' · knockout' : ''}`}</p>
    ${!isTraining(M) && !plain ? [0, 1].filter(t => editable[t]).map(forms).join('') : ''}${attrs}
    <div class="btns"><button class="primary" id="resume">Resume</button><div class="btns h"><button class="ghost" id="restart">Restart</button><button class="ghost" id="quit">Quit</button></div></div>
    <p class="note">${saveable() ? (CTX.kind === 'career' || CTX.kind === 'cup' || CTX.kind === 'survival' ? 'Quit leaves the match unplayed: it stays your next fixture.' : 'Quit abandons the match; it is not recorded.') : ''}</p>`, root => {
    root.querySelectorAll('[data-team]').forEach(g => g.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const t = +g.dataset.team;
      M.opts.formations[t] = b.dataset.v; g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      if (t === 0 && M.opts.mode !== 'local') { P.formation[M.opts.size] = b.dataset.v; store.save(); }
      if (M.atKickoff && M.phase === 'aim') { M.w = buildWorld(M.opts, M.opts.formations, isTraining(M) ? null : M.turn); sel = null; }
    }));
    $('resume').addEventListener('click', resume);
    $('restart').addEventListener('click', () => {
      closeSheet();
      if (isPens()) { const o = M.opts; startShootout({ size: o.size, names: o.names, colours: o.colours, controllers: o.controllers, difficulty: o.difficulty, first: 0 }, M.after); return; }
      if (isDaily()) { dailyStart(DZ.pz, { practice: DZ.practice || dailyRec(DZ.pz.key, DZ.pz.size).solved, demo: !!DZ.demo }); return; }
      const o = M.opts; M = createMatch({ ...o, formations: o.formations.slice() }); beginMatch();
    });
    $('quit').addEventListener('click', () => { if (saveable() || (isPens() && M.after)) store.setActive(null); quitToHome(); });
  });
}
function resume() {
  closeSheet(); paused = false;
  if (!M || M.over || aiAnim) return;
  if (isPens()) { if (M.opts.controllers[PEN.actorTeam(M)] === 'ai' && M.phase !== 'sim') penAI(); return; }
  if (M.phase === 'aim' && M.opts.controllers[M.turn] === 'ai') runAI();
}
function quitToHome() { closeSheet(); M = null; paused = false; show('home'); renderHome(); }

/* ---------- HUD ---------- */
const penDots = t => { const k = M.kicks[t], n = Math.max(5, k.length); return Array.from({ length: n }, (_, i) => i < k.length ? (k[i] ? '●' : '✕') : '○').join(''); };
function renderHUD() {
  if (!M) return;
  const o = M.opts;
  if (isPens()) {
    for (const t of [0, 1]) {
      const el = $('tm' + t);
      el.querySelector('.badge').style.background = o.colours[t];
      el.querySelector('.badge').textContent = (o.names[t] || '?').trim().charAt(0).toUpperCase();
      el.querySelector('.nm').textContent = o.names[t];
      el.classList.toggle('active', PEN.actorTeam(M) === t && !M.over);
    }
    const [a, b] = PEN.tally(M);
    $('score').textContent = `${a} : ${b}`;
    $('turnInfo').textContent = `${penDots(0)}  ${penDots(1)}`;
    $('spinSeg').hidden = true; $('bonusChip').hidden = true; $('assistTog').hidden = true;
    $('pwLabel').textContent = M.phase === 'keeper' ? 'Dive power' : 'Shot power';
    $('turnPill').style.borderColor = o.colours[PEN.actorTeam(M)];
    updatePill(); return;
  }
  $('pwLabel').textContent = isDaily() && DZ.pz.maxPower < 1 ? `Shot power (max ${Math.round(DZ.pz.maxPower * 100)}%)` : 'Shot power';
  for (const t of [0, 1]) {
    const el = $('tm' + t);
    el.querySelector('.badge').style.background = o.colours[t];
    el.querySelector('.badge').textContent = (o.names[t] || '?').trim().charAt(0).toUpperCase();
    el.querySelector('.nm').textContent = o.names[t];
    el.classList.toggle('active', M.turn === t && !M.over);
  }
  $('score').textContent = isDaily() ? `${Math.min(DZ.pr.used + (M.phase === 'aim' && !M.over ? 1 : 0), DZ.pz.flicks)} / ${DZ.pz.flicks}` : isTraining(M) ? `${M.score[0]}` : `${M.score[0]} : ${M.score[1]}`;
  let sub;
  if (isDaily()) sub = DZ.pz.title;
  else if (M.golden) sub = `Golden goal · ${Math.max(0, M.len.flicks - M.flicksUsed)} flicks left`;
  else if (isTraining(M)) sub = `Goals · ${M.stats[0].flicks} flicks · ${M.stats[0].shots} shots`;
  else if (M.len.seconds) { const left = Math.max(0, M.len.seconds - M.clock); sub = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left`; }
  else sub = `Flick ${Math.min(M.flicksUsed + (M.phase === 'aim' ? 1 : 0), M.len.flicks)} / ${M.len.flicks}`;
  $('turnInfo').textContent = sub;
  const tactical = o.rules === 'tactical';
  $('spinSeg').hidden = !(tactical && isHumanTurn());
  $('spinSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.spin === Math.sign(spin)));
  $('bonusChip').hidden = !(M.bonusNow && M.phase === 'aim');
  $('bonusChip').textContent = M.turnFlicks > 1 ? 'Counter: 2 flicks this turn' : '+1 bonus flick';
  $('assistTog').hidden = !isTraining(M);
  $('turnPill').style.borderColor = o.colours[M.turn];
  updatePill();
}
function updatePill() {
  if (!M) return;
  const p = $('turnPill'), o = M.opts;
  let txt;
  if (M.over) txt = 'Full time';
  else if (M.phase === 'sim') txt = 'In play';
  else if (M.phase === 'pause') txt = 'Goal';
  else if (isPens()) {
    const t = PEN.actorTeam(M), nm = o.names[t], ai = o.controllers[t] === 'ai';
    txt = M.phase === 'keeper' ? (ai ? `${nm} keeper deciding…` : `${nm}: dive · ${Math.ceil(turnLeft)}s`) : (ai ? `${nm} ${aiAnim ? 'shoots' : 'steps up…'}` : `${nm}: shoot · ${Math.ceil(turnLeft)}s`);
  }
  else if (isDaily()) txt = DZ.demo ? 'Solution replay' : 'Your flick';
  else if (isTraining(M)) txt = 'Your turn';
  else if (o.controllers[M.turn] === 'ai') txt = `${o.names[M.turn]} ${aiAnim ? 'flicks' : 'thinking…'}`;
  else txt = `${o.mode === 'local' ? o.names[M.turn] + "'s turn" : 'Your turn'} · ${Math.ceil(turnLeft)}s`;
  if (p.textContent !== txt) p.textContent = txt;
  p.classList.toggle('urgent', isHumanTurn() && (M.phase === 'aim' || M.phase === 'keeper' || M.phase === 'shoot') && turnLeft < 5 && !noClock());
  const hint = isPens() ? (!isHumanTurn() || M.phase === 'sim' ? '' : M.phase === 'keeper' ? 'Pull back from your keeper and release to dive. The taker never sees it.' : 'Pull back, aim and release.')
    : isDaily() && DZ.demo ? 'Watching a solution found by the physics check.'
    : !isHumanTurn() || M.phase !== 'aim' ? '' : drag ? 'Release to flick · back to the disc cancels' : sel != null ? 'Pull back from the disc and release.' : 'Pull back, aim and release.';
  if ($('hint').textContent !== hint) $('hint').textContent = hint;
}
function setPower(p) { $('pwBar').style.width = Math.round(p * 100) + '%'; }
function toast(t) { if (!t) return; const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2200); }
function banner(t, s) { const el = $('banner'); el.innerHTML = `${t}<small>${s}</small>`; el.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => el.classList.remove('show'), 1050); }

/* ---------- input controller (pointer: touch, mouse, stylus) ---------- */
const DEAD = 0.55;   // inner part of the disc (x radius): releasing inside it cancels
// Full power needs the same finger travel on every screen: about 120-170 CSS px, converted to pitch units.
const pullMax = () => Math.max(120, Math.min(170, view.s * M.fmt.pullMax)) / view.s;
function pullState(b, px, py) {
  const pm = pullMax(), dx = px - b.x, dy = py - b.y, d = Math.hypot(dx, dy), dead = b.r * DEAD;
  const cap = isDaily() ? DZ.pz.maxPower : 1;
  const power = Math.max(0, Math.min(cap, (d - dead) / pm));
  let angle = Math.atan2(-dy, -dx);
  if (isPens() && M.phase === 'keeper') angle = PEN.clampDive(M, angle);
  const lim = Math.min(d, dead + pm), ux = d ? dx / d : 0, uy = d ? dy / d : 0;
  return { power, angle, px: b.x + ux * lim, py: b.y + uy * lim };
}
function computeAim(id, st) {
  const b = M.w.bodies[id];
  const v = b.vmax * effectivePower(b, st.power);
  const dist = Math.max(b.r, Math.min(travel(v, b.k, b.mu), M.fmt.H * 0.42));
  const fc = firstContact(M.w, id, st.angle, dist);
  const a = { id, ...st, ex: fc.x, ey: fc.y, ghost: fc.hit && fc.hit !== 'wall' ? [fc.x, fc.y] : null };
  return a;
}
function pickPiece(px, py) {
  let best = null, bd = Infinity;
  const tol = 14 / view.s;
  for (const b of M.w.bodies) {
    if (b.team !== M.turn) continue;
    if (isPens() && b.id !== PEN.allowedPiece(M)) continue;
    const d = Math.hypot(b.x - px, b.y - py);
    if (d < b.r + tol && d < bd) { bd = d; best = b; }
  }
  return best;
}
function wireInput(cv) {
  cv.addEventListener('pointerdown', e => {
    unlock();
    if (!M || paused || !isHumanTurn() || !canAim()) return;
    if (isDaily() && DZ.demo) return;
    if (drag) { cancelAim(); return; }        // second finger cancels
    const [px, py] = toPitch(view, e.offsetX, e.offsetY);
    let b = pickPiece(px, py);
    if (!b && sel != null) { const s = M.w.bodies[sel]; if (Math.hypot(s.x - px, s.y - py) < s.r * 3.2) b = s; }
    if (!b) { sel = null; aim = null; return; }
    sel = b.id; drag = { id: b.id, pid: e.pointerId };
    try { cv.setPointerCapture(e.pointerId); } catch {}
    const st = pullState(b, px, py); aim = computeAim(b.id, st); setPower(st.power);
    e.preventDefault();
  });
  cv.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const [px, py] = toPitch(view, e.offsetX, e.offsetY);
    const st = pullState(M.w.bodies[drag.id], px, py);
    aim = computeAim(drag.id, st); setPower(st.power);
  });
  const up = e => {
    if (!drag || e.pointerId !== drag.pid) return;
    const a = aim; drag = null;
    if (e.type === 'pointerup' && a && a.power >= 0.035) fire(a.id, a.angle, a.power);
    else { aim = null; setPower(0); }
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', e => { e.preventDefault(); cancelAim(); });
}
function canAim() { return isPens() ? (M.phase === 'keeper' || M.phase === 'shoot') && !M.over : M.phase === 'aim' && !M.over; }
function cancelAim() { drag = null; aim = null; setPower(0); }

// Keyboard: Tab-free play for accessibility. 1-5 select, arrows aim/power, Space flicks, Esc cancels/pauses.
let kAim = null;
function onKey(e) {
  if (!M || !$('sheet').hidden || !$('match').classList.contains('on')) return;
  if (e.key === 'Escape') { if (aim || drag) cancelAim(); else pauseSheet(); return; }
  if (!isHumanTurn() || !canAim() || (isDaily() && DZ.demo)) return;
  const mine = M.w.bodies.filter(b => b.team === M.turn && (!isPens() || b.id === PEN.allowedPiece(M)));
  if (/^[1-5]$/.test(e.key) && mine[+e.key - 1]) { sel = mine[+e.key - 1].id; kAim = { angle: M.turn === 0 ? -Math.PI / 2 : Math.PI / 2, power: 0.5 }; }
  if (sel == null || !kAim) return;
  if (e.key === 'ArrowLeft') kAim.angle -= e.shiftKey ? 0.01 : 0.05;
  else if (e.key === 'ArrowRight') kAim.angle += e.shiftKey ? 0.01 : 0.05;
  else if (e.key === 'ArrowUp') kAim.power = Math.min(1, kAim.power + 0.05);
  else if (e.key === 'ArrowDown') kAim.power = Math.max(0.05, kAim.power - 0.05);
  else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fire(sel, kAim.angle, kAim.power); kAim = null; return; }
  else if (!/^[1-5]$/.test(e.key)) return;
  e.preventDefault();
  const b = M.w.bodies[sel], d = b.r * DEAD + kAim.power * pullMax();
  aim = computeAim(sel, { power: kAim.power, angle: kAim.angle, px: b.x - Math.cos(kAim.angle) * d, py: b.y - Math.sin(kAim.angle) * d });
  setPower(kAim.power);
}

/* ---------- Training: full trajectory assist (simulates the flick on a copy) ---------- */
function updatePreview() {
  if (!isTraining(M) || !$('assistBox').checked || !aim || aim.power < 0.035) { preview = null; return; }
  const key = `${aim.id}|${aim.angle.toFixed(3)}|${aim.power.toFixed(3)}|${spin}`;
  if (key === previewKey) return;
  previewKey = key;
  const w = cloneWorld(M.w), b = w.bodies[aim.id];
  pFlick(w, aim.id, aim.angle, effectivePower(b, aim.power), M.opts.rules === 'tactical' ? spin : 0);
  const tb = { pts: [[w.ball.x, w.ball.y]], ball: true }, td = { pts: [[b.x, b.y]] };
  for (let i = 0; i < 900 && pStep(w); i++) if (i % 3 === 0) { tb.pts.push([w.ball.x, w.ball.y]); td.pts.push([b.x, b.y]); if (w.goal >= 0) break; }
  tb.pts.push([w.ball.x, w.ball.y]); td.pts.push([b.x, b.y]);
  preview = [td, tb];
}

/* ---------- loop ---------- */
function frame(now) {
  const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; time += dt;
  if (M && $('match').classList.contains('on')) {
    if (!paused) tick(dt);
    if (netJiggle) { netJiggle.t += dt; if (netJiggle.t > 0.7) netJiggle = null; }
    fit(view, M.fmt);
    updatePreview();
    const showAim = aiAnim ? aiAimView() : aim;
    // Draw between the last two physics steps (alpha = how far into the next step real time is), so motion is
    // even on 60 Hz, 120 Hz and uneven frame timing. Physics itself is untouched: outcomes stay deterministic.
    const hold = M.hold && time < M.hold.until ? M.hold.w : null;
    const W = hold || M.w;
    const lerp = !hold && M.phase === 'sim' && prev && prevW === M.w && prev.length === M.w.bodies.length;
    let saved = null;
    if (lerp) {
      const a = Math.min(1, acc / STEP);
      saved = M.w.bodies.map(b => [b.x, b.y, b.rot]);
      M.w.bodies.forEach((b, i) => { const p = prev[i]; b.x = p[0] + (b.x - p[0]) * a; b.y = p[1] + (b.y - p[1]) * a; b.rot = p[2] + (b.rot - p[2]) * a; });
      const bl = M.w.ball;
      if (!reduceMotion() && Math.hypot(bl.vx, bl.vy) > 260) { trail.push([bl.x, bl.y]); if (trail.length > 5) trail.shift(); }
      else if (trail.length) trail.shift();
    } else trail = [];
    const aimPhase = canAim();
    draw(view, W, {
      trail: trail.length > 1 ? trail.slice(0, -1) : null,
      colours: M.opts.colours, sel: hold ? null : sel, aim: hold ? null : showAim, time, reduce: reduceMotion(), preview,
      turnTeam: aimPhase ? M.turn : null, showTurn: aimPhase && sel == null && isHumanTurn(),
      netJiggle: reduceMotion() ? null : netJiggle, pitch: curPitch(), disc: curDisc(),
    });
    if (saved) M.w.bodies.forEach((b, i) => { b.x = saved[i][0]; b.y = saved[i][1]; b.rot = saved[i][2]; });
  }
  requestAnimationFrame(frame);
}
function aiAimView() {
  const a = aiAnim, b = M.w.bodies[a.id], k = Math.min(1, a.t / a.dur), e = 1 - (1 - k) ** 3;
  const p = a.power * e, d = b.r * DEAD + p * pullMax();
  return computeAim(a.id, { power: p, angle: a.angle, px: b.x - Math.cos(a.angle) * d, py: b.y - Math.sin(a.angle) * d });
}

function tick(dt) {
  if (M.phase === 'sim') {
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      prevW = M.w; prev = M.w.bodies.map(b => [b.x, b.y, b.rot]);
      const done = isPens() ? PEN.simStep(M) : simStep(M);
      playEvents();
      if (done) { acc = 0; prev = null; trail = []; onResolved(); break; }
    }
  } else if (canAim()) {
    if (aiAnim) {
      aiAnim.t += dt; setPower(Math.min(1, aiAnim.t / aiAnim.dur) * aiAnim.power);
      if (aiAnim.t >= aiAnim.dur + 0.08) { const a = aiAnim; aiAnim = null; fire(a.id, a.angle, a.power); }
    } else if (isHumanTurn() && !noClock()) {
      const before = Math.ceil(turnLeft);
      turnLeft -= dt;
      if (Math.ceil(turnLeft) !== before && turnLeft < 5 && turnLeft > 0) sfx.tick();
      if (turnLeft <= 0 && isPens()) { cancelAim(); toast('Time up'); if (M.phase === 'keeper') { PEN.setDive(M, 0, 0); startTurn(); } else { PEN.shoot(M, 0, 0); evIdx = 0; acc = 0; } }
      else if (turnLeft <= 0) { cancelAim(); forfeit(M); toast(M.msg); store.setActive(M.over ? null : serialize(M)); if (M.over) { renderHUD(); fullTime(); } else startTurn(); }
    }
  }
  if (!M.len) { updatePill(); return; }
  if (!noClock() && M.len.seconds && M.phase !== 'over') {
    M.clock += dt;
    // a timed match ends at the end of the turn in progress (resolve checks it)
  }
  updatePill();
  if (M.len.seconds && !M.golden) { const el = $('turnInfo'), left = Math.max(0, M.len.seconds - M.clock); el.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left`; }
}

function playEvents() {
  const ev = M.w.events;
  for (; evIdx < ev.length; evIdx++) {
    const e = ev[evIdx];
    if (e.type === 'touch') sfx.ball(e.imp);
    else if (e.type === 'hit') sfx.hit(e.imp);
    else if (e.type === 'post') sfx.post();
    else if (e.type === 'wall' && time - lastWallSfx > 0.05) { lastWallSfx = time; sfx.wall(e.imp); }
    else if (e.type === 'goal') { sfx.goal(); netJiggle = { top: e.team === 0, t: 0 }; }
  }
}

/* ---------- cosmetics ---------- */
const curPitch = () => { const p = PITCHES.find(x => x.id === P.pitch); return p && isUnlocked(p, PROG()) ? p : PITCHES[0]; };
const curDisc = () => { const d = DISCS.find(x => x.id === P.disc); return d && isUnlocked(d, PROG()) ? d.id : 'rings'; };
const backHome = () => { M = null; paused = false; show('home'); renderHome(); };
const dot = c => `<i class="dot" style="background:${c}"></i>`;
const BADGES = { circle: 'Circle', shield: 'Shield', diamond: 'Diamond', star: 'Star' };
function badgeSVG(shape, c, size = 34) {
  const path = { circle: '<circle cx="20" cy="20" r="17"/>', shield: '<path d="M20 3l15 5v10c0 9-6 15-15 19C11 33 5 27 5 18V8z"/>', diamond: '<path d="M20 2l18 18-18 18L2 20z"/>', star: '<path d="M20 3l4.9 10.6 11.6 1.3-8.6 7.8 2.4 11.4L20 28.3 9.7 34.1l2.4-11.4-8.6-7.8 11.6-1.3z"/>' }[shape] || '<circle cx="20" cy="20" r="17"/>';
  return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true"><g fill="${c[0]}" stroke="${c[1]}" stroke-width="3" stroke-linejoin="round">${path}</g></svg>`;
}

/* ---------- Career ---------- */
const career = () => D().careers[P.size];
function careerNew() {
  const o = { name: P.club, short: P.club.slice(0, 3).toUpperCase(), badge: 'shield', c0: P.colours[0], c1: '#E8ECEE', f: P.formation[P.size], rules: P.rules };
  const draw = () => {
    const sw = (key, cur) => `<div class="sw" data-sw="${key}">${COLOURS.map(([n, c]) => `<button data-v="${c}" style="background:${c}" class="${c === cur ? 'on' : ''}" aria-label="${n}"></button>`).join('')}</div>`;
    openSheet(`${head(`New ${P.size}-a-side career`)}
      <p class="note">Start in the National League. Ten clubs, 18 matches a season, top two go up, bottom two go down. A knockout cup runs alongside. Your 3-a-side and 5-a-side careers are separate saves.</p>
      <h3>Club</h3><div class="row2"><input type="text" id="cn" maxlength="20" value="${esc(o.name)}" aria-label="Club name"><input type="text" id="cs" maxlength="3" value="${esc(o.short)}" aria-label="Short name"></div>
      <h3>Badge</h3><div class="forms" data-badge>${Object.entries(BADGES).map(([k, l]) => `<button data-v="${k}" class="${k === o.badge ? 'on' : ''}">${badgeSVG(k, [o.c0, o.c1], 28)}<span>${l}</span></button>`).join('')}</div>
      <h3>Home colour</h3>${sw('c0', o.c0)}<h3>Trim</h3>${sw('c1', o.c1)}
      <h3>Formation</h3><div class="forms" data-form>${Object.entries(FORMATIONS[P.size]).map(([k, f]) => `<button data-v="${k}" class="${k === o.f ? 'on' : ''}"><b>${k}</b><span>${f.name}</span></button>`).join('')}</div>
      <h3>Rules</h3>${seg('rules', [['arcade', 'Arcade'], ['tactical', 'Tactical']], o.rules)}
      <button class="primary" id="go">Found the club</button>`, root => {
      const keep = () => { o.name = $('cn').value.trim() || 'FC27'; o.short = ($('cs').value.trim() || o.name.slice(0, 3)).toUpperCase(); };
      wireSegs(root, (k, v) => { o[k] = v; });
      root.querySelector('[data-badge]').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { keep(); o.badge = b.dataset.v; draw(); } });
      root.querySelector('[data-form]').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { keep(); o.f = b.dataset.v; draw(); } });
      root.querySelectorAll('[data-sw]').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { keep(); o[g.dataset.sw] = b.dataset.v; draw(); } }));
      $('go').addEventListener('click', () => {
        keep();
        const c = CAR.newCareer({ size: P.size, name: o.name, short: o.short, badge: o.badge, colours: [o.c0, o.c1 === o.c0 ? '#E8ECEE' : o.c1], formation: o.f });
        c.rules = o.rules; c.length = 'ft3';
        D().careers[P.size] = c; store.save(); careerHub();
      });
    });
  };
  draw();
}
function careerHub(tab = 'next') {
  const c = career(); if (!c) return careerNew();
  const d = CAR.userDiv(c), t = CAR.table(c, d), pos = t.findIndex(r => r.id === 0) + 1, me = c.clubs[0], p = c.pending;
  const zone = i => (d > 0 && i < 2) || (d === 0 && i === 0) ? 'up' : d < CAR.DIVS - 1 && i >= CAR.CLUBS - 2 ? 'down' : '';
  const nm = id => esc(c.clubs[id].name);
  let body = '';
  if (tab === 'next') {
    if (p) {
      const opp = p.home === 0 ? p.away : p.home, oc = c.clubs[opp], orow = t.find(r => r.id === opp);
      body = `<div class="card fx"><span class="k">${p.kind === 'cup' ? `CUP · ${CAR.CUP_ROUNDS[p.stage].toUpperCase()}` : `LEAGUE · ROUND ${p.round + 1} OF ${CAR.ROUNDS}`} · ${p.home === 0 ? 'HOME' : 'AWAY'}</span>
        <div class="vs">${badgeSVG(me.badge, me.c, 30)}<b>${esc(me.name)}</b><span>v</span><b>${dot(oc.c[0])}${esc(oc.name)}</b></div>
        <p class="note">Opponent level: ${DIFFICULTIES[CAR.levelFor(oc.str)]}${orow ? ` · ${t.indexOf(orow) + 1}${['st', 'nd', 'rd'][t.indexOf(orow)] || 'th'} in the table` : ' · from another division'}${p.kind === 'cup' ? ' · level after time: golden goal, then penalties' : ''}</p></div>
        <button class="primary" id="play">Play ${p.kind === 'cup' ? 'cup tie' : 'match'}</button>`;
    } else body = '<p class="note">Season complete.</p>';
    const f = CAR.form(c);
    body += `<div class="kv"><div><b>${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'}</b><span>${esc(CAR.DIV_NAMES[d])}</span></div><div><b>${t[pos - 1].pts}</b><span>Points</span></div><div><b class="form">${f.length ? f.map(x => `<i class="${x}">${x}</i>`).join('') : '–'}</b><span>Form</span></div></div>`;
  } else if (tab === 'table') {
    body = `<table class="st lg"><thead><tr><th></th><th>Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead><tbody>${t.map((r, i) => `<tr class="${zone(i)} ${r.id === 0 ? 'me' : ''}"><td>${i + 1}</td><td class="cl">${dot(c.clubs[r.id].c[0])}${nm(r.id)}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf - r.ga > 0 ? '+' : ''}${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`).join('')}</tbody></table>
      <p class="note">${d > 0 ? 'Green: promotion. ' : 'Green: champions. '}${d < CAR.DIVS - 1 ? 'Red: relegation. ' : ''}Ties split on goal difference, then goals scored.</p>`;
  } else if (tab === 'cup') {
    const cu = c.cup;
    body = cu.results && cu.results.length ? cu.results.map((rs, i) => `<h3>${CAR.CUP_ROUNDS[i]}</h3><div class="list ties">${rs.map(([h, a, gh, ga, w, note]) => `<div class="tie ${h === 0 || a === 0 ? 'me' : ''}"><span class="${w === 0 ? 'won' : ''}">${nm(h)}</span><b>${gh}–${ga}</b><span class="${w === 1 ? 'won' : ''}">${nm(a)}</span>${note ? `<small>${esc(note)}</small>` : ''}</div>`).join('')}</div>`).join('') : '<p class="note">The quarter-finals are drawn after league round 5: you and seven clubs from the divisions around you.</p>';
    if (cu.winner != null) body += `<p class="note">Winners: <b>${nm(cu.winner)}</b></p>`;
  } else {
    body = c.history.length ? `<table class="st lg"><thead><tr><th>Season</th><th>Division</th><th>Pos</th><th>Pts</th><th></th></tr></thead><tbody>${c.history.slice().reverse().map(h => `<tr><td>${h.season}</td><td class="cl">${esc(CAR.DIV_NAMES[h.div])}</td><td>${h.pos}</td><td>${h.pts}</td><td class="cl">${esc([h.note, h.cup].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table>` : '<p class="note">Your first season is under way.</p>';
    const r = c.records;
    body += `<div class="kv"><div><b>${c.trophies.league.length}</b><span>League titles</span></div><div><b>${c.trophies.cup.length}</b><span>Cups</span></div><div><b>${r.promotions}</b><span>Promotions</span></div>
      <div><b>${r.w}-${r.d}-${r.l}</b><span>W-D-L</span></div><div><b>${r.gf}–${r.ga}</b><span>Goals</span></div><div><b>${esc(CAR.DIV_NAMES[r.bestDiv].split(' ')[0])}</b><span>Highest division</span></div></div>
      <button class="ghost" id="retire">Retire this career</button>`;
  }
  openSheet(`<div class="shead"><div class="ch">${badgeSVG(me.badge, me.c)}<div><h2>${esc(me.name)}</h2><span class="note">Season ${c.season} · ${esc(CAR.DIV_NAMES[d])} · ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'} · ${c.size}-a-side</span></div></div><button class="x" data-close aria-label="Close">×</button></div>
    ${seg('tab', [['next', 'Next'], ['table', 'Table'], ['cup', 'Cup'], ['hist', 'History']], tab)}${body}`, root => {
    wireSegs(root, (k, v) => careerHub(v));
    $('play') && $('play').addEventListener('click', careerPlay);
    let armed = false;
    $('retire') && $('retire').addEventListener('click', e => { if (!armed) { armed = true; e.target.textContent = 'Tap again to delete this career'; return; } delete D().careers[P.size]; store.save(); closeSheet(); renderHome(); });
  });
}
function careerPlay() {
  const c = career(), p = c.pending; if (!p) return;
  const opp = p.home === 0 ? p.away : p.home, oc = c.clubs[opp], me = c.clubs[0];
  closeSheet();
  startMatch('career', { size: c.size, rules: c.rules || 'arcade', length: c.length || 'ft3', difficulty: CAR.levelFor(oc.str), f0: c.formation,
    names: [me.name, oc.name], colours: [me.c[0], pickColour(me.c[0], oc.c)], knockout: p.kind === 'cup' }, { kind: 'career', size: c.size });
}
function careerAfter(winner, gf, ga, pens) {
  const c = D().careers[M.opts.size], got = [];
  if (!c || !c.pending) return { html: '', got };
  const p = c.pending;
  const note = pens ? `pens ${pens[0]}–${pens[1]}` : M.golden && winner !== -1 ? 'golden goal' : '';
  CAR.recordResult(c, gf, ga, p.kind === 'cup' ? { won: winner === 0, note } : {});
  let html = '', summary = null;
  if (p.kind === 'cup') html = `<p class="note ctr">${winner === 0 ? (p.stage === 2 ? '<b>Cup winners.</b>' : `Through to the ${CAR.CUP_ROUNDS[p.stage + 1].toLowerCase()}.`) : `Out of the cup in the ${CAR.CUP_ROUNDS[p.stage].toLowerCase()}.`}</p>`;
  else { const t = CAR.table(c), pos = t.findIndex(r => r.id === 0) + 1; html = `<p class="note ctr">${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'} in the ${esc(CAR.DIV_NAMES[CAR.userDiv(c)])} after ${c.round} of ${CAR.ROUNDS}.</p>`; }
  if (c.seasonOver) {
    summary = CAR.endSeason(c);
    if (summary.note === 'Champions') got.push(...grant(PROG(), 'champs'));
    if (summary.cupWon) got.push(...grant(PROG(), 'cup'));
  } else if (p.kind === 'cup' && c.cup.winner === 0) got.push(...grant(PROG(), 'cup'));
  CTX.summary = summary;
  store.save();
  return { html, got, summary };
}
function seasonReview(sm) {
  const c = career(), h = c.history[c.history.length - 1];
  CTX.summary = null;
  openSheet(`<div class="ft"><span class="k">SEASON ${sm.season} REVIEW</span><div class="res">${sm.pos}${['st', 'nd', 'rd'][sm.pos - 1] || 'th'} in the ${esc(CAR.DIV_NAMES[sm.div])}</div><div class="verdict ${sm.note.includes('Relegated') ? 'loss' : sm.note ? 'win' : 'draw'}">${esc(sm.note || 'Staying up')}</div></div>
    <div class="kv"><div><b>${h.pts}</b><span>Points</span></div><div><b>${h.w}-${h.d}-${h.l}</b><span>W-D-L</span></div><div><b>${h.gf}–${h.ga}</b><span>Goals</span></div></div>
    <p class="note ctr">Cup: ${esc(h.cup || 'not played')}. Next season: ${esc(CAR.DIV_NAMES[sm.newDiv])}.</p>
    <button class="primary" id="go">Start season ${c.season}</button>`, () => $('go').addEventListener('click', () => careerHub()));
}

/* ---------- Cup Competition (standalone) ---------- */
const CUP_POOL = ['Riverside Rovers', 'Northgate Athletic', 'Harbour City', 'Real Meridian', 'Inter Aurora', 'Oakfield Town', 'Castlebrook United', 'Port Elmwick', 'Glenmouth Celtic', 'Stoneley Sporting', 'Ironbury Albion', 'Ashvale Harriers'];
function cupSheet() {
  const run = D().cupRun[P.size];
  if (run && !run.done) {
    const st = run.stage, lv = run.levels[st];
    openSheet(`${head(`${P.size}-a-side Cup`)}
      <div class="list ties">${CAR.CUP_ROUNDS.map((r, i) => { const x = run.res[i]; return `<div class="tie ${i === st ? 'me' : ''}"><span>${r}</span><b>${x ? `${x.gf}–${x.ga}` : i === st ? 'next' : ''}</b><span>${esc(run.opps[i])} · ${DIFFICULTIES[run.levels[i]]}</span>${x && x.note ? `<small>${esc(x.note)}</small>` : ''}</div>`; }).join('')}</div>
      <p class="note">Knockout: level at the end goes to golden goal (12 flicks), then penalties.</p>
      <button class="primary" id="go">Play the ${CAR.CUP_ROUNDS[st].toLowerCase()}</button><button class="ghost" id="quit">Abandon this cup</button>`, root => {
      wireSegs(root, () => {});
      $('go').addEventListener('click', () => { closeSheet(); startMatch('cup', { size: P.size, rules: run.rules, length: run.length, difficulty: lv, f0: P.formation[P.size], names: [P.club, run.opps[st]], colours: [P.colours[0], pickColour(P.colours[0], [P.colours[1], '#6EA6DB', '#EAC781'])], knockout: true }, { kind: 'cup', size: P.size }); });
      let armed = false;
      $('quit').addEventListener('click', e => { if (!armed) { armed = true; e.target.textContent = 'Tap again to abandon'; return; } D().cupRun[P.size] = null; store.save(); cupSheet(); });
    });
    return;
  }
  const o = { level: P.difficulty, rules: P.rules, length: P.length === 't3' ? 'ft3' : P.length };
  const last = run && run.done ? `<p class="note">Last cup: ${run.done === 'won' ? '<b>winners</b>' : `out in the ${CAR.CUP_ROUNDS[run.stage].toLowerCase()} to ${esc(run.opps[run.stage])}`}. Cups won: ${D().cups[P.size]}.</p>` : `<p class="note">Cups won (${P.size}-a-side): ${D().cups[P.size]}</p>`;
  openSheet(`${head('Cup Competition')}${last}
    <p class="note">Quarter-final, semi-final and final. The opposition gets stronger each round, starting from the level you choose.</p>
    <h3>Starting level</h3>${seg('level', DIFFICULTIES.map((d, i) => [i, d]), o.level)}
    <h3>Rules</h3>${seg('rules', [['arcade', 'Arcade'], ['tactical', 'Tactical']], o.rules)}
    <h3>Match length</h3>${seg('length', Object.entries(MATCH_LENGTHS).filter(([k]) => k !== 't3').map(([k, l]) => [k, l.label]), o.length)}
    <button class="primary" id="go">Enter the cup</button>`, root => {
    wireSegs(root, (k, v) => { o[k] = k === 'level' ? +v : v; });
    $('go').addEventListener('click', () => {
      const pool = CUP_POOL.filter(n => n !== P.club).sort(() => Math.random() - 0.5);
      const L = o.level;
      D().cupRun[P.size] = { rules: o.rules, length: o.length, stage: 0, opps: pool.slice(0, 3), levels: [Math.max(0, L - 1), L, Math.min(4, L + 1)], res: [], done: null };
      store.save(); cupSheet();
    });
  });
}
function cupAfter(winner, gf, ga, pens) {
  const run = D().cupRun[M.opts.size], got = [];
  if (!run || run.done) return { html: '', got, done: true };
  const won = winner === 0, st = run.stage;
  run.res[st] = { gf, ga, won, note: pens ? `pens ${pens[0]}–${pens[1]}` : M.golden && winner !== -1 ? 'golden goal' : '' };
  let html;
  if (!won) { run.done = 'out'; html = `<p class="note ctr">Out in the ${CAR.CUP_ROUNDS[st].toLowerCase()}.</p>`; }
  else if (st === 2) { run.done = 'won'; D().cups[M.opts.size]++; got.push(...grant(PROG(), 'cup')); html = '<p class="note ctr"><b>Cup winners.</b></p>'; }
  else { run.stage++; html = `<p class="note ctr">Through to the ${CAR.CUP_ROUNDS[st + 1].toLowerCase()} against ${esc(run.opps[st + 1])} (${DIFFICULTIES[run.levels[st + 1]]}).</p>`; }
  return { html, got, done: !!run.done };
}

/* ---------- Survival ---------- */
const survLevel = run => Math.min(4, Math.floor(run / 2));
function survSheet() {
  const sv = D().survival[P.size], lv = survLevel(sv.run);
  openSheet(`${head('Survival')}
    <p class="note">Win in a row. Every two wins the opposition steps up a level, up to Legendary. One defeat ends the run. Level matches go to golden goal, then penalties.</p>
    <div class="kv"><div><b>${sv.run}</b><span>Current run</span></div><div><b>${sv.best}</b><span>Best (${P.size}-a-side)</span></div><div><b>${DIFFICULTIES[lv]}</b><span>Next opponent</span></div></div>
    <button class="primary" id="go">${sv.run ? 'Continue the run' : 'Start a run'}</button>${sv.run ? '<button class="ghost" id="end">End this run</button>' : ''}`, root => {
    wireSegs(root, () => {});
    $('go').addEventListener('click', () => { closeSheet(); survStart(); });
    $('end') && $('end').addEventListener('click', () => { sv.run = 0; store.save(); survSheet(); });
  });
}
function survStart() {
  const sv = D().survival[P.size], lv = survLevel(sv.run);
  startMatch('survival', { size: P.size, rules: P.rules, length: 'ft3', difficulty: lv, f0: P.formation[P.size], names: [P.club, AI_CLUBS[lv]], colours: P.colours, knockout: true }, { kind: 'survival', size: P.size });
}
function survAfter(winner) {
  const sv = D().survival[M.opts.size], got = [], t = PROG().totals;
  let html;
  if (winner === 0) {
    sv.run++; sv.best = Math.max(sv.best, sv.run); t.survivalBest = Math.max(t.survivalBest || 0, sv.run);
    if (sv.run >= 5) got.push(...grant(PROG(), 'survivor'));
    html = `<p class="note ctr">Run: <b>${sv.run}</b> · next opponent ${DIFFICULTIES[survLevel(sv.run)]}</p>`;
  } else { html = `<p class="note ctr">Run over at <b>${sv.run}</b>. Best: ${sv.best}.</p>`; sv.run = 0; }
  return { html, got };
}

/* ---------- Penalty shootout ---------- */
function pensSheet() {
  const o = { size: P.size, opp: P.difficulty };
  const draw = () => openSheet(`${head('Penalty Shootout')}
    <p class="note">Best of five, then sudden death. Keepers choose a dive first, hidden; then the taker shoots and both move at the same moment. The computer never sees your choice, and you never see its. As keeper, pick a side and dive with medium power: a full-power dive flies past the post.</p>
    <h3>Team size</h3>${seg('size', [[3, '3-a-side'], [5, '5-a-side']], o.size)}
    <h3>Opponent</h3>${seg('opp', [...DIFFICULTIES.map((d, i) => [i, d]), ['local', 'Two players']], o.opp)}
    <button class="primary" id="go">Start the shootout</button>`, root => {
    wireSegs(root, (k, v) => { o[k] = k === 'size' ? +v : v === 'local' ? v : +v; });
    $('go').addEventListener('click', () => {
      closeSheet();
      const local = o.opp === 'local';
      CTX = { kind: 'pens' };
      startShootout({ size: o.size, difficulty: local ? 2 : o.opp, controllers: local ? ['human', 'human'] : ['human', 'ai'], names: local ? [P.club, 'Player 2'] : [P.club, AI_CLUBS[o.opp]], colours: P.colours, first: 0 }, null);
    });
  });
  draw();
}
function startShootout(o, after) {
  unlock();
  M = PEN.createShootout(o);
  M.after = after;
  sel = aim = drag = aiAnim = null; paused = false; aiBusy = false; evIdx = 0; acc = 0; preview = null; netJiggle = null;
  if (!after) startedAt = performance.now();
  show('match'); renderHUD();
  requestAnimationFrame(() => { fit(view, M.fmt); startTurn(); });
  banner('PENALTIES', 'Best of five');
  say('Penalty shootout. Best of five.');
}
function penAI() {
  if (aiBusy || aiAnim) return;
  aiBusy = true;
  const me = M, seed = (me.kicks[0].length * 31 + me.kicks[1].length * 17 + 7) * 7919 + Math.floor(Math.random() * 1e6);
  setTimeout(() => {
    aiBusy = false;
    if (M !== me || me.over || paused) return;
    if (me.phase === 'keeper') { const d = PEN.aiDive(me, seed); PEN.setDive(me, d.angle, d.power); startTurn(); }
    else if (me.phase === 'shoot') { const s = PEN.aiShot(me, me.opts.difficulty, seed); sel = me.shooterId; aiAnim = { id: me.shooterId, angle: s.angle, power: s.power, t: 0, dur: reduceMotion() ? 0.15 : 0.6 }; }
  }, me.phase === 'keeper' ? 350 : 650);
}
function penResolved() {
  const keeper = 1 - M.shooter, shooter = M.shooter, shown = M.w;
  PEN.resolveKick(M);
  const scored = M.kicks[shooter][M.kicks[shooter].length - 1];
  if (scored) banner('GOAL', esc(M.opts.names[shooter])); else toast(M.msg);
  say(`${M.opts.names[shooter]}: ${M.msg.toLowerCase()}`);
  if (!scored && M.msg === 'Saved' && keeper === 0 && M.opts.controllers[0] === 'human') {
    const got = grant(PROG(), 'keeper'); if (got.length) { store.save(); setTimeout(() => toast('★ Safe Hands unlocked'), 1300); }
  }
  M.hold = { w: shown, until: time + (reduceMotion() ? 0.5 : 1.1) };
  const ph = M.phase; M.phase = 'pause'; renderHUD();
  setTimeout(() => {
    if (!M || !M.hold) return;
    M.hold = null; M.phase = ph;
    if (M.over) pensOver(); else startTurn();
  }, reduceMotion() ? 550 : 1150);
}
function pensOver() {
  const t = PEN.tally(M), w = M.result.winner, o = M.opts, kicks = M.kicks;
  sfx.whistle();
  if (M.after) { M = M.after; M.pensKicks = kicks; renderHUD(); matchOver(w, t); return; }
  const T = PROG().totals; T.shootP = (T.shootP || 0) + 1; if (w === 0) T.shootW = (T.shootW || 0) + 1; store.save();
  const local = o.controllers.every(c => c === 'human');
  if (w === 0 && !local) sfx.win();
  openSheet(`<div class="ft"><span class="k">SHOOTOUT</span><div class="res">${esc(o.names[0])} ${t[0]}–${t[1]} ${esc(o.names[1])}</div><div class="verdict ${w === 0 ? 'win' : 'loss'}">${esc(local ? `${o.names[w]} win` : w === 0 ? 'Victory' : 'Defeat')}</div></div>
    <p class="note ctr pens">${esc(o.names[0])} ${penDots(0)}<br>${esc(o.names[1])} ${penDots(1)}</p>
    <div class="btns"><button class="primary" id="again">Again</button><button class="ghost" id="home2">Home</button></div>`, () => {
    $('again').addEventListener('click', () => { closeSheet(); startShootout({ size: o.size, names: o.names, colours: o.colours, controllers: o.controllers, difficulty: o.difficulty, first: 0 }, null); });
    $('home2').addEventListener('click', quitToHome);
  });
}

/* ---------- Daily Finish ---------- */
const dailyRec = (key, size) => { const d = D().daily[size]; return d[key] = d[key] || { attempts: 0, solved: false }; };
function dailyDoneToday() { const k = dateKey(); return [3, 5].some(z => D().daily[z][k] && D().daily[z][k].solved); }
function dailyStreak(size) {
  const rec = D().daily[size], d = new Date();
  if (!(rec[dateKey(d)] || {}).solved) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((rec[dateKey(d)] || {}).solved) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
async function getPuzzle(key, size) {
  const ck = `${key}|${size}`, cache = D().dailyCache;
  if (cache[ck] && cache[ck].v === 2) return cache[ck];
  let pz = await work({ type: 'daily', key, size }, 20000).catch(() => null);
  if (!pz) { await new Promise(r => setTimeout(r, 30)); pz = dailyPuzzle(key, size); }
  if (pz) {
    for (const k of Object.keys(cache)) if (k.split('|')[0] < dateKey(new Date(Date.now() - 3 * 864e5))) delete cache[k];
    cache[ck] = pz; store.save();
  }
  return pz;
}
async function dailySheet() {
  const size = P.size, key = dateKey();
  openSheet(`${head('Daily Finish')}<p class="note">Setting up today's ${size}-a-side puzzle and checking it can be solved with the real physics…</p>`, r => wireSegs(r, () => {}));
  const pz = await getPuzzle(key, size).catch(() => null);
  if ($('sheet').hidden) return;
  if (!pz) { openSheet(`${head('Daily Finish')}<p class="note">Today's puzzle couldn't be built on this device. Try the other team size, or come back tomorrow.</p>`, r => wireSegs(r, () => {})); return; }
  const rec = dailyRec(key, size), streak = dailyStreak(size);
  const ch = CHALLENGES[pz.type];
  openSheet(`${head('Daily Finish')}
    <div class="ft"><span class="k">${key} · ${size}-A-SIDE</span><div class="res">${esc(pz.title)}</div>${rec.solved ? `<div class="verdict win">Solved${rec.firstTry ? ' first time' : ` in ${rec.attempts} attempts`}</div>` : ''}</div>
    ${seg('size', [[3, '3-a-side'], [5, '5-a-side']], size)}
    <div class="kv"><div><b>${pz.flicks}</b><span>Flick${pz.flicks > 1 ? 's' : ''} allowed</span></div><div><b>${rec.attempts}</b><span>Attempts today</span></div><div><b>${streak}</b><span>Streak · best ${Math.max(D().dailyBest[size], streak)}</span></div></div>
    <p class="note">Everyone gets this layout today (physics v${pz.v}). Opponents don't move.${ch.maxPower ? ` Power is capped at ${Math.round(ch.maxPower * 100)}%.` : ''} Before it was published here, a search with the same physics found a solution. Replays after you solve it are practice and don't change your result.</p>
    <button class="primary" id="go">${rec.solved ? 'Practise' : rec.attempts ? 'Try again' : 'Start'}</button>
    ${rec.solved || rec.attempts >= 3 ? '<button class="ghost" id="watch">Watch a solution</button>' : '<p class="note">A solution replay opens after you solve it or after three attempts.</p>'}`, root => {
    wireSegs(root, (k, v) => { if (k === 'size') { P.size = +v; store.save(); renderHome(); dailySheet(); } });
    $('go').addEventListener('click', () => { closeSheet(); dailyStart(pz, { practice: rec.solved }); });
    $('watch') && $('watch').addEventListener('click', () => { closeSheet(); dailyStart(pz, { demo: true }); });
  });
}
function dailyStart(pz, { practice = false, demo = false } = {}) {
  DZ = { pz, pr: newProgress(), practice, demo: demo ? { q: pz.solution.map(c => ({ ...c })) } : null };
  if (!practice && !demo) { dailyRec(pz.key, pz.size).attempts++; store.save(); }
  startMatch('daily', { size: pz.size, rules: 'arcade', length: 'f20', difficulty: 0, names: [P.club, 'Defence'], colours: P.colours, layout: pz.layout }, { kind: 'daily' });
}
function dailyResolved() {
  const pr = applyFlick(DZ.pz, DZ.pr, M.w, lastPower);
  if (M.w.goal >= 0) banner(M.w.goal === 0 ? 'GOAL' : 'OWN GOAL', '');
  if (pr.done) { M.over = true; M.phase = 'over'; renderHUD(); setTimeout(() => dailyDone(pr), pr.ok ? 1100 : 500); return; }
  M.phase = 'aim'; M.turn = 0; M.turnFlicks = 1;
  startTurn();
}
function dailyDone(pr) {
  const pz = DZ.pz, rec = dailyRec(pz.key, pz.size), counted = !DZ.demo && !DZ.practice, got = [];
  if (counted && pr.ok && !rec.solved) {
    rec.solved = true; rec.firstTry = rec.attempts === 1; rec.flicks = pr.used;
    const T = PROG().totals; T.dailies = (T.dailies || 0) + 1;
    const st = dailyStreak(pz.size); D().dailyBest[pz.size] = Math.max(D().dailyBest[pz.size], st);
    if (st >= 7) got.push(...grant(PROG(), 'daily7'));
    sfx.win();
  }
  store.save();
  const streak = dailyStreak(pz.size);
  const text = `Flick XI Daily Finish ${pz.key} (${pz.size}-a-side): ${rec.solved ? `solved${rec.firstTry ? ' first time' : ` in ${rec.attempts} attempts`}` : 'not solved yet'} · streak ${streak}`;
  openSheet(`<div class="ft"><span class="k">DAILY FINISH${DZ.demo ? ' · SOLUTION' : DZ.practice ? ' · PRACTICE' : ''}</span><div class="res">${esc(pz.title)}</div><div class="verdict ${pr.ok ? 'win' : 'loss'}">${esc(pr.ok ? 'Solved' : pr.why)}</div></div>
    ${got.length ? `<div class="ach-new"><span>★ ${esc(ACHIEVEMENTS.find(x => x.id === 'daily7').t)}</span></div>` : ''}
    <div class="kv"><div><b>${rec.attempts}</b><span>Attempts</span></div><div><b>${streak}</b><span>Streak</span></div><div><b>${D().dailyBest[pz.size]}</b><span>Longest</span></div></div>
    <div class="btns"><button class="primary" id="again">${pr.ok ? 'Practise again' : 'Try again'}</button><div class="btns h">${rec.solved || rec.attempts >= 3 ? '<button class="ghost" id="watch">Watch a solution</button>' : ''}<button class="ghost" id="share">Copy result</button><button class="ghost" id="home2">Home</button></div></div>`, () => {
    $('again').addEventListener('click', () => { closeSheet(); dailyStart(pz, { practice: rec.solved }); });
    $('watch') && $('watch').addEventListener('click', () => { closeSheet(); dailyStart(pz, { demo: true }); });
    $('share').addEventListener('click', async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Copy blocked'; } });
    $('home2').addEventListener('click', quitToHome);
  });
}

/* ---------- Achievements ---------- */
function achSheet() {
  const a = PROG().ach;
  openSheet(`${head(`Achievements · ${Object.keys(a).length}/${ACHIEVEMENTS.length}`)}
    <div class="list">${ACHIEVEMENTS.map(x => `<div class="ach ${a[x.id] ? 'on' : ''}"><span class="ic">${a[x.id] ? '★' : '☆'}</span><div><b>${esc(x.t)}</b><span>${esc(x.d)}${a[x.id] ? ` · ${a[x.id]}` : ''}</span></div></div>`).join('')}</div>
    <p class="note">Unlocked from real play only. Some also unlock pitches and disc designs (Settings → Locker).</p>`, r => wireSegs(r, () => {}));
}

/* ---------- navigation ---------- */
function go(k) {
  closeSheet();
  if (k === 'quick') setupSheet('quick');
  else if (k === 'local') setupSheet('local');
  else if (k === 'modes') modesSheet();
  else if (k === 'train') trainSheet();
  else if (k === 'career') careerHub();
  else if (k === 'cup') cupSheet();
  else if (k === 'daily') dailySheet();
  else if (k === 'survival') survSheet();
  else if (k === 'pens') pensSheet();
  else if (k === 'ach') achSheet();
  else if (k === 'stats') statsSheet();
  else if (k === 'settings') settingsSheet();
}

function boot() {
  applyTheme();
  view = makeView($('cv'));
  wireInput($('cv'));
  renderHome();
  $('sizeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; P.size = +b.dataset.size; store.save(); renderHome(); });
  $('playBtn').addEventListener('click', () => startMatch('quick', { size: P.size, rules: P.rules, difficulty: P.difficulty, length: P.length, f0: P.formation[P.size] }));
  $('resumeBtn').addEventListener('click', () => {
    const a = store.load().active; if (!a) return;
    try { M = deserialize(a); } catch { store.setActive(null); renderHome(); return; }
    CTX = M.opts.ctx || { kind: M.opts.mode }; DZ = null;
    sel = aim = drag = aiAnim = null; paused = false; aiBusy = false; evIdx = 0; acc = 0; startedAt = performance.now();
    show('match'); renderHUD(); requestAnimationFrame(() => { fit(view, M.fmt); startTurn(); });
  });
  $('homeMenu').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });
  $('pauseBtn').addEventListener('click', () => { cancelAim(); pauseSheet(); });
  $('spinSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; spin = +b.dataset.spin * 0.8; renderHUD(); previewKey = ''; });
  $('sheet').addEventListener('click', e => { if (e.target === $('sheet') && !$('sheetIn').querySelector('.ft') && !paused) closeSheet(); });
  addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => { if (document.hidden && M && !M.over && $('sheet').hidden && $('match').classList.contains('on')) { cancelAim(); pauseSheet(); } });
  requestAnimationFrame(frame);
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.endsWith('claude.ai') && !location.hostname.endsWith('claudeusercontent.com')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  if (new URLSearchParams(location.search).has('test')) window.FX = { get M() { return M; }, get CTX() { return CTX; }, get DZ() { return DZ; }, startMatch, startShootout, dailyStart, getPuzzle, fire, P, store, go, fullTime, matchOver };
}
boot();
