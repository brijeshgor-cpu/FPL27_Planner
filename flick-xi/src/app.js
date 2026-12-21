// Flick XI app: screens, input controller and game loop. Game rules live in match.js, physics in physics.js.
import { FORMATS, FORMATIONS, DEFAULT_FORMATION, MATCH_LENGTHS, DIFFICULTIES, AI_CLUBS, COLOURS, TURN_SECONDS, ATTR } from './config.js';
import { STEP, cloneWorld, flick as pFlick, step as pStep, firstContact, travel } from './physics.js';
import { createMatch, doFlick, simStep, resolve, forfeit, serialize, deserialize, summary, effectivePower, isTraining, buildWorld } from './match.js';
import { chooseAsync, LEVELS } from './ai.js';
import { makeView, fit, draw, toPitch } from './render.js';
import { sfx, unlock, setAudio } from './audio.js';
import * as store from './storage.js';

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
  settings: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" width="22" height="22">${ICON[k]}</svg>`;

function renderHome() {
  document.querySelectorAll('#sizeSeg button').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.size === P.size)));
  $('quickLine').textContent = `${P.rules === 'tactical' ? 'Tactical' : 'Arcade'} · ${DIFFICULTIES[P.difficulty]} · ${MATCH_LENGTHS[P.length].label} · ${FORMATIONS[P.size][P.formation[P.size]].name} ${P.formation[P.size]}`;
  $('resumeBtn').hidden = !store.load().active;
  $('homeMenu').innerHTML = [
    ['quick', 'Match setup'], ['local', 'Multiplayer'], ['modes', 'Game modes'], ['train', 'Training'], ['stats', 'Statistics'], ['settings', 'Settings'],
  ].map(([k, l]) => `<button data-go="${k}">${svg(k)}<span>${l}</span></button>`).join('');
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
    ['', 'Career', 'Create a club and climb five divisions', 'Phase 3'],
    ['', 'Cup Competition', 'Quarter-finals to the final', 'Phase 3'],
    ['', 'Daily Finish', 'The same football puzzle for everyone, every day', 'Phase 4'],
    ['', 'Survival', 'Win in a row against rising opposition', 'Phase 4'],
    ['', 'Penalty Shootout', 'Alternate taking and saving', 'Phase 4'],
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
      ${seg('mode', [['all', 'All modes'], ['quick', 'vs computer'], ['local', 'Local']], f.mode)}
      ${f.mode !== 'local' ? seg('diff', [['all', 'Any level'], ...DIFFICULTIES.map((d, i) => [i, d])], f.diff) : ''}
      ${a.played ? `<div class="kv">
        <div><b>${a.played}</b><span>Matches</span></div><div><b>${a.w}-${a.d}-${a.l}</b><span>W-D-L</span></div><div><b>${pct(a.w, a.played)}</b><span>Win rate</span></div>
        <div><b>${a.gf}</b><span>Goals scored</span></div><div><b>${a.ga}</b><span>Conceded</span></div><div><b>${a.cs}</b><span>Clean sheets</span></div>
        <div><b>${pct(a.onT, a.shots)}</b><span>Shot accuracy</span></div><div><b>${pct(a.gf, a.shots)}</b><span>Conversion</span></div><div><b>${a.best}</b><span>Best win streak</span></div>
        <div><b>${a.big ? a.big.join('–') : '–'}</b><span>Biggest win</span></div><div><b>${mins}</b><span>Minutes played</span></div><div><b>${pct(a.ga, a.played * 1) === '–' ? '–' : (a.ga / a.played).toFixed(1)}</b><span>Conceded a game</span></div>
      </div>` : '<p class="note">No matches in this filter yet. Records are kept separately for each team size, rule set, mode and level; training never counts.</p>'}
      <p class="note">Shot accuracy: shots heading between the posts ÷ shots. Conversion: goals ÷ shots. A shot is a flick that sends the ball towards the goal from the attacking 60% of the pitch, or a goal.</p>`, root => wireSegs(root, (k, v) => { f[k] = v; draw(); }));
  };
  draw();
}

function settingsSheet() {
  const tg = (k, l) => `<label class="tg"><span>${l}</span><input type="checkbox" data-pref="${k}" ${P[k] ? 'checked' : ''}></label>`;
  openSheet(`${head('Settings')}
    <h3>Appearance</h3>${seg('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], P.theme)}
    <h3>Feedback</h3>${tg('sound', 'Sound')}${tg('haptics', 'Haptics (where supported)')}${tg('motion', 'Decorative animation')}
    <h3>Your club</h3><input type="text" id="club" maxlength="20" value="${esc(P.club)}" aria-label="Club name">
    <h3>Data</h3><button class="ghost" id="reset">Reset all records</button>
    <p class="note">Flick XI · physics v1 · plays offline once loaded · no account, no ads, nothing to buy.</p>`, root => {
    wireSegs(root, (k, v) => { P[k] = v; store.save(); applyTheme(); });
    root.querySelectorAll('[data-pref]').forEach(i => i.addEventListener('change', () => { P[i.dataset.pref] = i.checked; store.save(); applyTheme(); }));
    $('club').addEventListener('change', e => { P.club = e.target.value.trim() || 'FC27'; store.save(); });
    let armed = false;
    $('reset').addEventListener('click', e => { if (!armed) { armed = true; e.target.textContent = 'Tap again to delete every record'; return; } store.resetAll(); Object.assign(P, store.prefs()); closeSheet(); renderHome(); });
  });
}

/* ---------- match lifecycle ---------- */
function startMatch(mode, o) {
  unlock();
  const training = mode === 'training';
  const names = mode === 'local' ? [o.club, o.p2] : training ? [P.club, 'Training'] : [P.club, AI_CLUBS[o.difficulty]];
  const colours = [o.c0 || P.colours[0], o.c1 || P.colours[1]];
  const aiForm = training ? DEFAULT_FORMATION[o.size] : mode === 'local' ? o.f1 : aiFormation(o.size, o.difficulty, 0, 0, 0);
  const opts = {
    size: o.size, rules: o.rules, mode: mode === 'local' ? 'local' : mode, length: training ? 'f20' : o.length,
    difficulty: o.difficulty ?? P.difficulty, controllers: mode === 'local' ? ['human', 'human'] : training ? ['human', 'none'] : ['human', 'ai'],
    names, colours, formations: [o.f0, aiForm], first: training ? 0 : P.nextKick,
  };
  if (training) opts.custom = [null, DRILLS[o.drill].away(o.size)];
  if (!training) { P.nextKick = 1 - P.nextKick; store.save(); }
  M = createMatch(opts);
  beginMatch();
}

function beginMatch() {
  sel = aim = drag = aiAnim = null; spin = 0; paused = false; aiBusy = false; preview = null; previewKey = '';
  evIdx = 0; acc = 0; startedAt = performance.now();
  M.atKickoff = true;
  show('match');
  renderHUD();
  requestAnimationFrame(() => { fit(view, M.fmt); startTurn(); });
  if (!isTraining(M)) { setTimeout(() => sfx.whistle(), 150); store.setActive(serialize(M)); }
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
  renderHUD();
  if (M.opts.controllers[M.turn] === 'ai' && !paused) runAI();
}

async function runAI() {
  if (aiBusy) return;
  aiBusy = true;
  const me = M, t0 = performance.now();
  const seed = (me.flicksUsed + 1) * 7919 + me.score[0] * 31 + me.score[1] * 17 + Math.floor(Math.random() * 1e6);
  const mv = await chooseAsync(me, me.opts.difficulty, seed);
  const wait = Math.max(0, 450 - (performance.now() - t0));
  await new Promise(r => setTimeout(r, wait));
  aiBusy = false;
  if (M !== me || me.over || me.phase !== 'aim') return;
  sel = mv.id;
  aiAnim = { ...mv, t: 0, dur: reduceMotion() ? 0.15 : 0.55 };
}

function fire(id, angle, power) {
  if (!doFlick(M, id, angle, power, spin)) return;
  M.atKickoff = false;
  sfx.flick(power);
  sel = null; aim = null; drag = null; preview = null; evIdx = 0; acc = 0;
  setPower(0);
  renderHUD();
}

function onResolved() {
  const prevScore = M.score.slice();
  const out = resolve(M);
  const scored = M.score[0] !== prevScore[0] || M.score[1] !== prevScore[1];
  if (scored) {
    const t = M.lastGoal;
    banner(M.msg === 'Own goal' ? 'OWN GOAL' : 'GOAL', `${esc(M.opts.names[t])} ${M.score[0]}–${M.score[1]}`);
    // AI formation management at the restart
    if (!M.over && M.opts.controllers[1] === 'ai') {
      const frac = M.len.flicks ? M.flicksUsed / M.len.flicks : M.len.seconds ? M.clock / M.len.seconds : 0;
      const nf = aiFormation(M.opts.size, M.opts.difficulty, M.score[1], M.score[0], frac);
      if (nf !== M.opts.formations[1]) { M.opts.formations[1] = nf; M.w = buildWorld(M.opts, M.opts.formations); toast(`${M.opts.names[1]} switch to ${nf}`); }
    }
    M.atKickoff = true;
  } else if (M.msg) toast(M.msg);
  if (!isTraining(M)) store.setActive(M.over ? null : serialize(M));
  if (M.over) { setTimeout(() => { sfx.whistle(); fullTime(); }, scored ? 1100 : 400); renderHUD(); return; }
  if (scored) { M.phase = 'pause'; setTimeout(() => { if (M) { M.phase = 'aim'; startTurn(); } }, reduceMotion() ? 500 : 1150); renderHUD(); return; }
  startTurn();
}

function fullTime() {
  const secs = Math.round((performance.now() - startedAt) / 1000);
  const local = M.opts.mode === 'local';
  if (!isTraining(M)) store.record(M, secs);
  const [a, b] = M.score, n = M.opts.names;
  const win = a > b, draw = a === b;
  const verdict = local ? (draw ? 'Draw' : `${n[win ? 0 : 1]} win`) : draw ? 'Draw' : win ? 'Victory' : 'Defeat';
  if (win && !local) sfx.win();
  const s0 = summary(M, 0), s1 = summary(M, 1);
  const rows = [['Goals', 'goals'], ['Shots', 'shots'], ['On target', 'onTarget'], ['Shot accuracy %', 'accuracy'], ['Conversion %', 'conversion'], ['Successful passes', 'passes'], ['Interceptions', 'interceptions'], ['Rebound shots', 'reboundShots'], ['Possession turns %', 'possession'], ['Flicks', 'flicks'], ['Bonus flicks', 'bonus'], ['Average power %', 'avgPower'], ['Own goals', 'ownGoals'], ['Longest scoring run', 'bestStreak']];
  const text = `Flick XI · ${M.opts.size}-a-side ${M.opts.rules}: ${n[0]} ${a}–${b} ${n[1]}${M.opts.mode === 'quick' ? ` (${DIFFICULTIES[M.opts.difficulty]})` : ''}. Every flick counts.`;
  openSheet(`<div class="ft"><span class="k">FULL TIME</span><div class="res">${esc(n[0])} ${a}–${b} ${esc(n[1])}</div><div class="verdict ${draw ? 'draw' : win ? 'win' : 'loss'}">${esc(verdict)}</div></div>
    <div class="kv"><div><b>${s0.flicks}</b><span>Flicks taken</span></div><div><b>${s0.shots}</b><span>Shots</span></div><div><b>${s0.onTarget}</b><span>On target</span></div>
    <div><b>${s0.passes}</b><span>Successful passes</span></div><div><b>${s0.accuracy}%</b><span>Shot accuracy</span></div><div><b>${s0.possession}%</b><span>Possession turns</span></div></div>
    <details><summary>Match statistics</summary><table class="st"><thead><tr><th>${esc(n[0])}</th><th></th><th>${esc(n[1])}</th></tr></thead><tbody>${rows.map(([l, k]) => `<tr><td>${s0[k]}</td><td>${l}</td><td>${s1[k]}</td></tr>`).join('')}</tbody></table>
    <p class="note" style="margin-top:8px">Pass: the ball goes from one of your pieces to a team-mate with no opponent touch in between, travels at least 2.5 disc widths and finishes nearest your piece. Interception: your flick's last ball contact is an opponent's and the ball ends nearest them. Possession turn: the team with a piece nearest the ball when everything stops.</p></details>
    <div class="btns"><button class="primary" id="again">Play again</button><div class="btns h"><button class="ghost" id="share">Copy result</button><button class="ghost" id="home2">Home</button></div></div>`, () => {
    $('again').addEventListener('click', () => { const o = M.opts; closeSheet(); M = createMatch({ ...o, first: P.nextKick, formations: [o.formations[0], o.mode === 'quick' ? aiFormation(o.size, o.difficulty, 0, 0, 0) : o.formations[1]] }); P.nextKick = 1 - P.nextKick; store.save(); beginMatch(); });
    $('share').addEventListener('click', async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Copy blocked'; } });
    $('home2').addEventListener('click', quitToHome);
  });
}

function pauseSheet() {
  if (!M) return;
  paused = true;
  const editable = M.opts.controllers.map(c => c === 'human');
  const forms = t => `<h3>${esc(M.opts.names[t])} formation${M.atKickoff ? '' : ' (from the next kick-off)'}</h3><div class="forms" data-team="${t}">${Object.entries(FORMATIONS[M.opts.size]).map(([k, f]) => `<button data-v="${k}" class="${k === M.opts.formations[t] ? 'on' : ''}"><b>${k}</b><span>${f.name}</span></button>`).join('')}</div>`;
  const attrs = M.opts.rules === 'tactical' ? `<details><summary>Piece attributes (Tactical)</summary><p class="note">${Object.entries(ATTR).filter(([k]) => k !== 'ALL').map(([k, a]) => `<b>${k}</b> ${a.label}`).join(' · ')}</p></details>` : '';
  openSheet(`${head('Paused', false)}
    <p class="note">${isTraining(M) ? 'Training: nothing is recorded.' : `${M.opts.size}-a-side · ${M.opts.rules === 'tactical' ? 'Tactical' : 'Arcade'} · ${M.len.label}`}</p>
    ${!isTraining(M) ? [0, 1].filter(t => editable[t]).map(forms).join('') : ''}${attrs}
    <div class="btns"><button class="primary" id="resume">Resume</button><div class="btns h"><button class="ghost" id="restart">Restart</button><button class="ghost" id="quit">Quit</button></div></div>
    <p class="note">${isTraining(M) ? '' : 'Quit abandons the match; it is not recorded.'}</p>`, root => {
    root.querySelectorAll('[data-team]').forEach(g => g.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const t = +g.dataset.team;
      M.opts.formations[t] = b.dataset.v; g.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      if (t === 0 && M.opts.mode !== 'local') { P.formation[M.opts.size] = b.dataset.v; store.save(); }
      if (M.atKickoff && M.phase === 'aim') { M.w = buildWorld(M.opts, M.opts.formations); sel = null; }
    }));
    $('resume').addEventListener('click', resume);
    $('restart').addEventListener('click', () => { const o = M.opts; closeSheet(); M = createMatch({ ...o, formations: o.formations.slice() }); beginMatch(); });
    $('quit').addEventListener('click', () => { store.setActive(null); quitToHome(); });
  });
}
function resume() { closeSheet(); paused = false; if (M && !M.over && M.phase === 'aim' && M.opts.controllers[M.turn] === 'ai' && !aiAnim) runAI(); }
function quitToHome() { closeSheet(); M = null; paused = false; show('home'); renderHome(); }

/* ---------- HUD ---------- */
function renderHUD() {
  if (!M) return;
  const o = M.opts;
  for (const t of [0, 1]) {
    const el = $('tm' + t);
    el.querySelector('.badge').style.background = o.colours[t];
    el.querySelector('.badge').textContent = (o.names[t] || '?').trim().charAt(0).toUpperCase();
    el.querySelector('.nm').textContent = o.names[t];
    el.classList.toggle('active', M.turn === t && !M.over);
  }
  $('score').textContent = isTraining(M) ? `${M.score[0]}` : `${M.score[0]} : ${M.score[1]}`;
  let sub;
  if (isTraining(M)) sub = `Goals · ${M.stats[0].flicks} flicks · ${M.stats[0].shots} shots`;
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
  else if (isTraining(M)) txt = 'Your turn';
  else if (o.controllers[M.turn] === 'ai') txt = `${o.names[M.turn]} ${aiAnim ? 'flicks' : 'thinking…'}`;
  else txt = `${o.mode === 'local' ? o.names[M.turn] + "'s turn" : 'Your turn'} · ${Math.ceil(turnLeft)}s`;
  if (p.textContent !== txt) p.textContent = txt;
  p.classList.toggle('urgent', isHumanTurn() && M.phase === 'aim' && turnLeft < 5 && !isTraining(M));
  const hint = !isHumanTurn() || M.phase !== 'aim' ? '' : drag ? 'Release to flick · back to the disc cancels' : sel != null ? 'Pull back from the disc and release.' : 'Pull back, aim and release.';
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
  const power = Math.max(0, Math.min(1, (d - dead) / pm));
  const angle = Math.atan2(-dy, -dx);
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
    const d = Math.hypot(b.x - px, b.y - py);
    if (d < b.r + tol && d < bd) { bd = d; best = b; }
  }
  return best;
}
function wireInput(cv) {
  cv.addEventListener('pointerdown', e => {
    unlock();
    if (!M || paused || !isHumanTurn() || M.phase !== 'aim') return;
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
function cancelAim() { drag = null; aim = null; setPower(0); }

// Keyboard: Tab-free play for accessibility. 1-5 select, arrows aim/power, Space flicks, Esc cancels/pauses.
let kAim = null;
function onKey(e) {
  if (!M || !$('sheet').hidden || !$('match').classList.contains('on')) return;
  if (e.key === 'Escape') { if (aim || drag) cancelAim(); else pauseSheet(); return; }
  if (!isHumanTurn() || M.phase !== 'aim') return;
  const mine = M.w.bodies.filter(b => b.team === M.turn);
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
    const lerp = M.phase === 'sim' && prev && prevW === M.w && prev.length === M.w.bodies.length;
    let saved = null;
    if (lerp) {
      const a = Math.min(1, acc / STEP);
      saved = M.w.bodies.map(b => [b.x, b.y, b.rot]);
      M.w.bodies.forEach((b, i) => { const p = prev[i]; b.x = p[0] + (b.x - p[0]) * a; b.y = p[1] + (b.y - p[1]) * a; b.rot = p[2] + (b.rot - p[2]) * a; });
      const bl = M.w.ball;
      if (!reduceMotion() && Math.hypot(bl.vx, bl.vy) > 260) { trail.push([bl.x, bl.y]); if (trail.length > 5) trail.shift(); }
      else if (trail.length) trail.shift();
    } else trail = [];
    draw(view, M.w, {
      trail: trail.length > 1 ? trail.slice(0, -1) : null,
      colours: M.opts.colours, sel, aim: showAim, time, reduce: reduceMotion(), preview,
      turnTeam: M.phase === 'aim' ? M.turn : null, showTurn: M.phase === 'aim' && sel == null && isHumanTurn(),
      netJiggle: reduceMotion() ? null : netJiggle,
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
      const done = simStep(M);
      playEvents();
      if (done) { acc = 0; prev = null; trail = []; onResolved(); break; }
    }
  } else if (M.phase === 'aim' && !M.over) {
    if (aiAnim) {
      aiAnim.t += dt; setPower(Math.min(1, aiAnim.t / aiAnim.dur) * aiAnim.power);
      if (aiAnim.t >= aiAnim.dur + 0.08) { const a = aiAnim; aiAnim = null; fire(a.id, a.angle, a.power); }
    } else if (isHumanTurn() && !isTraining(M)) {
      const before = Math.ceil(turnLeft);
      turnLeft -= dt;
      if (Math.ceil(turnLeft) !== before && turnLeft < 5 && turnLeft > 0) sfx.tick();
      if (turnLeft <= 0) { cancelAim(); forfeit(M); toast(M.msg); store.setActive(M.over ? null : serialize(M)); if (M.over) { renderHUD(); fullTime(); } else startTurn(); }
    }
  }
  if (!isTraining(M) && M.len.seconds && M.phase !== 'over') {
    M.clock += dt;
    // a timed match ends at the end of the turn in progress (resolve checks it)
  }
  updatePill();
  if (M.len.seconds) { const el = $('turnInfo'), left = Math.max(0, M.len.seconds - M.clock); el.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} left`; }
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

/* ---------- navigation ---------- */
function go(k) {
  closeSheet();
  if (k === 'quick') setupSheet('quick');
  else if (k === 'local') setupSheet('local');
  else if (k === 'modes') modesSheet();
  else if (k === 'train') trainSheet();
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
  if (new URLSearchParams(location.search).has('test')) window.FX = { get M() { return M; }, startMatch, fire, P };
}
boot();
