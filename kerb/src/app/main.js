// Kerb — application shell: game loop, screens, HUD, input, audio, saving.
import { STEP, DIR } from '../core/config.js';
import { Game } from '../core/game.js';
import { MODES, MODE_ORDER } from '../core/modes.js';
import { TIERS } from '../core/scoring.js';
import { trainState, objX } from '../core/lanes.js';
import { dailyKey, dailySeed, dailyNumber } from '../core/rng.js';
import { Renderer } from '../render/renderer.js';
import { CHARACTERS } from '../render/characters.js';
import { drawCharacterInk } from '../render/sprites.js';
import { Sound, haptic } from './audio.js';
import { load, save, defaults } from './save.js';
import { recordRun, view, currentStreak, ACHIEVEMENTS, unlockMet } from './stats.js';
import { wireInput } from './input.js';

const $ = (s) => document.querySelector(s);
const S = load();
// v1.2: the soundtrack is new, so switch music on once for existing players (they can turn it off again).
if (!S.audio2) { S.audio2 = true; S.settings.music = true; if (S.settings.musicVol < 0.5) S.settings.musicVol = 0.5; save(S); }
const snd = new Sound();
const cv = $('#cv');
const R = new Renderer(cv);
let game = null, screen = 'home', modeId = 'classic', overTimer = null, lastResult = null;
let pbShown = false, iceHint = false;
const bellSeen = new WeakMap();

// ---------- settings ----------
function applySettings() {
  const st = S.settings;
  snd.setSfx(st.sfx); snd.ambOn = st.ambience !== false; snd.setMusic(st.music, st.musicVol);
  R.settings = { effects: st.effects, contrast: st.contrast, motion: st.motion };
  document.body.classList.toggle('reduce-motion', !st.motion);
  document.body.classList.toggle('contrast', st.contrast);
  $('#dpad').classList.toggle('hidden', !(st.dpad && screen === 'play'));
}
const persist = () => save(S);

// ---------- game lifecycle ----------
function today() { return dailyKey(new Date()); }
function newGame(id, attract = false) {
  clearTimeout(overTimer);
  modeId = id;
  const o = { mode: id, zenLevel: S.settings.zenLevel };
  if (id === 'daily') { const k = today(); o.seed = dailySeed(k); o.dailyKey = k; o.practice = !!S.daily.results[k]; }
  game = new Game(o);
  game.char = S.char;
  game.attract = attract;
  pbShown = false; iceHint = false;
}
function startRun(id = modeId) {
  snd.unlock();
  newGame(id);
  show('play');
  $('#hint').textContent = id === 'precision' ? `${game.moves} moves · tap to hop, swipe to steer` : 'Tap to hop · swipe to steer';
  $('#hint').classList.remove('hidden');
  updateHud(true);
}
function bestFor(id) {
  const k = id === 'daily' && game && game.practice ? 'daily' : id;
  return (S.modes[k] && S.modes[k].bestScore) || 0;
}

// ---------- screens ----------
function show(name) {
  screen = name;
  snd.setMode(name === 'play' ? 'game' : name === 'pause' ? 'pause' : name === 'over' ? 'over' : 'menu');
  for (const el of document.querySelectorAll('.screen')) el.classList.remove('on');
  const playing = name === 'play' || name === 'pause' || name === 'over';
  $('#hud').classList.toggle('hidden', !playing);
  $('#app').classList.toggle('paused', name === 'pause');
  if (name !== 'play') $('#hint').classList.add('hidden');
  $('#dpad').classList.toggle('hidden', !(S.settings.dpad && name === 'play'));
  if (name === 'home') { renderHome(); if (!game || !game.attract) newGame('classic', true); }
  if (name === 'modes') renderModes();
  if (name === 'chars') renderChars();
  if (name === 'stats') renderStats(statsTab);
  if (name === 'settings') renderSettings();
  const el = document.getElementById(name);
  if (el) el.classList.add('on');
}
function renderHome() {
  const k = today(), n = dailyNumber(k), r = S.daily.results[k], streak = currentStreak(S, k);
  const best = (S.modes.classic && S.modes.classic.bestScore) || 0;
  $('#homeBest').textContent = best ? `Personal best ${best} · ${S.modes.classic.bestDist} rows` : 'Cross as far as you can.';
  $('#dailyCard').innerHTML = `<div><div class="t">Daily Crossing #${String(n).padStart(3, '0')}</div><div class="d">${r ? `Today: ${r.score} pts · ${r.dist} rows · practise again` : 'Same crossing for everyone today'}</div></div><div class="streak">${streak ? `${streak}-day streak` : 'Start a streak'}</div>`;
}
function renderModes() {
  const k = today();
  $('#modeList').innerHTML = MODE_ORDER.map((id) => {
    const m = MODES[id], st = S.modes[id];
    let extra = '';
    if (id === 'daily') { const r = S.daily.results[k]; extra = r ? `<div class="x">Official result today: ${r.score} pts, ${r.dist} rows. Further runs are practice and don't replace it.</div>` : '<div class="x">Your first finished run today is your official result.</div>'; }
    if (id === 'zen') extra = `<div class="seg" data-zen>${['easy', 'normal', 'hard'].map((l) => `<button data-l="${l}" class="${S.settings.zenLevel === l ? 'on' : ''}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div><div class="x">No camera pressure; a hit sends you back to the last pavement. Zen results never count towards records.</div>`;
    const best = id === 'daily' ? (S.daily.results[k] ? `${S.daily.results[k].score}` : '') : st && st.bestScore ? `Best ${st.bestScore} · ${st.bestDist} rows` : '';
    return `<div class="mode" role="button" tabindex="0" data-mode="${id}"><div class="top"><span class="n">${m.name}</span><span class="b">${best}</span></div><div class="x">${m.blurb}</div>${extra}</div>`;
  }).join('');
}
function charCanvas(id, locked) {
  const c = document.createElement('canvas'), dpr = Math.min(2, devicePixelRatio || 1);
  c.width = 72 * dpr; c.height = 72 * dpr;
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  x.fillStyle = locked ? '#2A323C' : '#8FC58A'; x.beginPath(); x.ellipse(36, 58, 26, 9, 0, 0, 7); x.fill();
  drawCharacterInk(x, id, 36, 60, 34, 2, 1, 1, dpr);
  return c;
}
function renderChars() {
  const g = $('#charGrid'); g.innerHTML = '';
  for (const ch of CHARACTERS) {
    const got = S.unlocked.includes(ch.id);
    const b = document.createElement('button');
    b.className = 'char' + (got ? '' : ' locked') + (S.char === ch.id ? ' sel' : '');
    b.appendChild(charCanvas(ch.id, !got));
    b.insertAdjacentHTML('beforeend', `<div class="n">${got ? ch.name : '???'}</div><div class="u">${got ? (S.char === ch.id ? 'Selected' : 'Tap to select') : ch.unlock.text}</div>`);
    b.onclick = () => { if (!got) { toast(ch.unlock.text, ''); return; } S.char = ch.id; persist(); snd.play('click'); if (game) game.char = ch.id; renderChars(); };
    g.appendChild(b);
  }
}
let statsTab = 'all';
const fmtTime = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`; };
const CAUSE_SHORT = { vehicle: 'Vehicles', train: 'Trains', tram: 'Trams', plane: 'Aircraft', water: 'Water', swept: 'Swept away', caught: 'Left behind', moves: 'Out of moves' };
function renderStats(tab) {
  statsTab = tab;
  const tabs = ['all', ...MODE_ORDER];
  const v = view(S, tab);
  const k = today();
  const causes = Object.entries(v.causes).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const rec = S.recent.filter((r) => tab === 'all' ? r.mode !== 'zen' : r.mode === tab).slice(-20);
  let spark = '<div class="note">Play a few runs to see your trend.</div>';
  if (rec.length >= 2) {
    const mx = Math.max(...rec.map((r) => r.score), 1), w = 300, h = 54;
    const pts = rec.map((r, i) => `${(i / (rec.length - 1)) * w},${h - (r.score / mx) * h}`).join(' ');
    const avg = rec.reduce((a, r) => a + r.score, 0) / rec.length;
    spark = `<svg class="spark" viewBox="-4 -4 ${w + 8} ${h + 8}" preserveAspectRatio="none"><line x1="0" x2="${w}" y1="${h - (avg / mx) * h}" y2="${h - (avg / mx) * h}" stroke="rgba(255,255,255,.18)" stroke-dasharray="4 4"/><polyline fill="none" stroke="#E9B86D" stroke-width="2.5" stroke-linejoin="round" points="${pts}"/></svg><div class="note" style="margin-top:6px">Last ${rec.length} scores · dashed line is the average (${Math.round(avg)})</div>`;
  }
  const tile = (val, l) => `<div class="tile"><div class="v">${val}</div><div class="l">${l}</div></div>`;
  const d = S.daily;
  $('#statsBody').innerHTML = `<div class="tabs">${tabs.map((t) => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t === 'all' ? 'All' : MODES[t].name}</button>`).join('')}</div>
  ${tab === 'zen' ? '<p class="note">Zen practice is kept apart from competitive records.</p>' : ''}
  <div class="tiles">${tile(v.bestScore, 'Highest score')}${tile(v.bestDist, 'Furthest (rows)')}${tile(v.runs, 'Runs')}${tile(v.avgDist.toFixed(1), 'Average rows')}
  ${tile(v.totalRows, 'Rows travelled')}${tile(v.totalNear, 'Near misses')}${tile(v.bestNear, 'Most near misses, one run')}${tile('×' + v.bestMult, 'Highest multiplier')}</div>
  <h3>Recent trend</h3>${spark}
  <h3>More</h3><div class="list">
   <div class="r"><span>Time played</span><span>${fmtTime(v.time)}</span></div>
   <div class="r"><span>Longest surviving run</span><span>${fmtTime(v.longest)}</span></div>
   <div class="r"><span>Daily Crossings completed</span><span>${d.completed}</span></div>
   <div class="r"><span>Current daily streak</span><span>${currentStreak(S, k)} days</span></div>
   <div class="r"><span>Longest daily streak</span><span>${d.longest} days</span></div>
   <div class="r"><span>Characters unlocked</span><span>${S.unlocked.length} / ${CHARACTERS.length}</span></div>
   <div class="r"><span>Achievements</span><span>${Object.keys(S.ach).length} / ${ACHIEVEMENTS.length}</span></div>
   <div class="r"><span>Environments discovered</span><span>${(S.totals.biomes || []).length} / 6</span></div>
  </div>
  <h3>Most common endings</h3><div class="list">${causes.length ? causes.map(([c, n]) => `<div class="r"><span>${CAUSE_SHORT[c] || c}</span><span>${n} · ${Math.round((n / v.runs) * 100)}%</span></div>`).join('') : '<div class="r"><span>No runs yet</span><span></span></div>'}</div>
  <h3>Achievements</h3><div class="list">${ACHIEVEMENTS.map((a) => `<div class="ach ${S.ach[a.id] ? 'got' : ''}"><div class="i">${S.ach[a.id] ? '✓' : '·'}</div><div><div class="n">${a.name}</div><div class="d">${a.text}</div></div></div>`).join('')}</div>`;
}
function renderSettings() {
  const st = S.settings;
  const sw = (key, label, help) => `<div class="set"><div><div class="l">${label}</div>${help ? `<div class="h">${help}</div>` : ''}</div><button class="switch ${st[key] ? 'on' : ''}" data-sw="${key}" role="switch" aria-checked="${!!st[key]}" aria-label="${label}"></button></div>`;
  $('#settingsBody').innerHTML = `<h3>Sound</h3><div class="list">
    <div class="set"><div><div class="l">Sound effects</div></div><input type="range" min="0" max="1" step="0.05" value="${st.sfx}" data-range="sfx" aria-label="Sound effects volume"></div>
    ${sw('music', 'Music', 'Soundtrack that builds as your multiplier climbs')}
    <div class="set"><div><div class="l">Music volume</div></div><input type="range" min="0" max="1" step="0.05" value="${st.musicVol}" data-range="musicVol" aria-label="Music volume"></div>
    ${sw('ambience', 'Ambient sounds', 'Traffic, water and passing trains')}
    ${sw('haptics', 'Haptics', 'Vibration on supported devices')}</div>
  <h3>Controls</h3><div class="list">${sw('dpad', 'Directional pad', 'Show on-screen arrows while playing')}</div>
  <h3>Accessibility</h3><div class="list">
    ${sw('motion', 'Motion effects', 'Turn off for reduced motion: no squash, shake or sliding toasts')}
    ${sw('contrast', 'High contrast', 'Lighter nights, outlined vehicles')}
    <div class="set"><div><div class="l">Environmental effects</div><div class="h">Weather, time of day. Night Shift always stays dark enough to play fairly.</div></div>
      <div class="seg" data-fx>${['full', 'reduced', 'off'].map((l) => `<button data-l="${l}" class="${st.effects === l ? 'on' : ''}">${l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div></div></div>
  <h3>About pausing</h3><p class="note">You can pause any mode. The board is hidden while paused, so a pause can't be used to plan. In Daily Crossing your first finished run of the day is your official result; later runs are practice and never replace it.</p>
  <h3>Data</h3><div class="list"><div class="set"><div><div class="l">Reset progress</div><div class="h">Clears statistics, achievements and unlocks on this device</div></div><button class="ghost danger" id="resetBtn">Reset</button></div></div>
  <p class="note" style="margin-top:16px">Kerb · works offline once loaded · everything is stored on this device.</p>`;
}

// ---------- HUD and feedback ----------
function toast(text, cls = '', life = 1.4) {
  const t = document.createElement('div');
  t.className = 'toast ' + cls; t.textContent = text; t.style.setProperty('--life', life + 's');
  const box = $('#toasts');
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => t.remove(), (life + 0.4) * 1000);
}
let lastHud = '';
function updateHud(force) {
  if (!game) return;
  const sc = game.sc, s = Math.floor(sc.score);
  const best = Math.max(bestFor(modeId), 0);
  const key = `${s}|${sc.tier}|${game.moves}|${Math.round(sc.m)}|${best}`;
  if (!force && key === lastHud) return;
  lastHud = key;
  $('#score').textContent = s;
  $('#hudBest').textContent = game.mode.zen ? `ZEN · ${(game.mode.zenLevel || 'normal').toUpperCase()}` : game.practice ? `PRACTICE · BEST ${best}` : `BEST ${best}`;
  const mult = $('#mult');
  mult.classList.toggle('hidden', sc.tier === 0);
  mult.querySelector('b').textContent = '×' + TIERS[sc.tier].mult;
  mult.querySelector('span').textContent = TIERS[sc.tier].name;
  const nxt = TIERS[sc.tier + 1];
  const k = nxt ? (sc.m - TIERS[sc.tier].at) / (nxt.at - TIERS[sc.tier].at) : 1;
  $('#mbar i').style.width = Math.max(0, Math.min(1, k)) * 100 + '%';
  const ml = $('#movesLeft');
  ml.classList.toggle('hidden', !game.mode.moves);
  if (game.mode.moves) ml.innerHTML = `${game.moves}<small>MOVES</small>`;
}
function handleEvents(now) {
  for (const e of game.drain()) {
    if (game.attract) continue;
    const vis = game.visual();
    switch (e.type) {
      case 'start': $('#hint').classList.add('hidden'); snd.play('start'); break;
      case 'hop': snd.play('hop', { tier: game.sc.tier }); break;
      case 'land': game.lastLand = game.t; if (e.kind !== 'river') snd.play('land'); if (e.kind !== 'river') R.puff(game.p.x, game.p.row); break;
      case 'landWater': snd.play(e.what === 'lily' ? 'plop' : 'log'); break;
      case 'bump': game.p.bumpAt = now; snd.play('bump'); break;
      case 'near':
        R.popup('+' + Math.round(e.pts), vis.x, vis.row + 0.6); R.pulse(vis.x, vis.row);
        toast(e.streak > 1 ? `Near miss ×${e.streak}` : 'Near miss', 'acc', 0.9); snd.play('near', { streak: e.streak }); haptic(S.settings.haptics, 12); break;
      case 'tierUp': toast(`×${e.mult} ${e.name}`, 'acc', 1.1); snd.play('tierUp', { tier: e.tier }); { const m = $('#mult'); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop'); } break;
      case 'tierDown': snd.play('tierDown'); break;
      case 'crossing': snd.play('crossing'); R.popup('+' + Math.round(e.pts), vis.x, vis.row + 0.6, '#7FC79A'); toast('Tough crossing', 'good', 1); break;
      case 'milestone': toast(`${e.name} +${e.pts}`, 'acc', 1.8); snd.play('milestone'); break;
      case 'slide': snd.play('slide'); if (!iceHint) { iceHint = true; toast('Ice: you slide one extra cell', '', 2); } break;
      case 'recover': toast('Back to the pavement', '', 1.2); snd.play('recover'); break;
      case 'death': {
        snd.play({ water: 'splash', swept: 'splash', train: 'crash', tram: 'crash', plane: 'crash', caught: 'caught', moves: 'outOfMoves' }[e.cause] || 'bonk');
        haptic(S.settings.haptics, 40);
        if (e.cause !== 'moves' && e.cause !== 'caught') { R.flash = 0.25; R.shake = 1; if (e.cause !== 'water' && e.cause !== 'swept') R.burst(game.p.x, game.visual().row); }
        game.deadAt = now;
        overTimer = setTimeout(finishRun, 650);
        break;
      }
    }
  }
  // New personal best during the run
  if (!game.attract && !pbShown && !game.mode.zen) {
    const best = bestFor(modeId);
    if (best > 0 && game.sc.score > best) { pbShown = true; toast('New personal best', 'acc', 1.6); snd.play('record'); }
  }
  // Railway bells: once per train, when it's close to the player.
  if (!game.attract && game.state === 'play') {
    for (let r = game.p.row - 1; r <= game.p.row + 4; r++) {
      const row = game.world.get(r);
      if (!row || row.kind !== 'rail' || row.part) continue;
      const s = trainState(row.lane, game.t);
      if (s.warning && !s.active) {
        const cyc = Math.floor((game.t + row.lane.off) / row.lane.P);
        if (bellSeen.get(row.lane) !== cyc) { bellSeen.set(row.lane, cyc); snd.play('bell'); }
      }
    }
  }
}

// ---------- game over ----------
function finishRun() {
  if (!game || game.state !== 'dead') return;
  const sum = game.summary();
  const before = { ...(S.modes[sum.mode === 'daily' && sum.practice ? 'dailyPractice' : sum.mode] || {}) };
  const res = recordRun(S, sum, today());
  persist();
  lastResult = { sum, res };
  const competitive = MODES[sum.mode].competitive;
  const anyRec = competitive && (res.records.score || res.records.dist || res.records.near);
  $('#overTitle').textContent = sum.mode === 'zen' ? 'PRACTICE COMPLETE' : anyRec ? 'NEW RECORD' : 'RUN COMPLETE';
  $('#overTitle').classList.toggle('rec', !!anyRec);
  $('#overScore').textContent = sum.score;
  const badges = [];
  if (competitive) {
    if (res.records.score) badges.push('New best score');
    if (res.records.dist) badges.push('New distance record');
    if (res.records.near) badges.push('New near-miss record');
  }
  if (res.daily && res.daily.official) badges.push('Official daily result');
  if (sum.practice) badges.push('Practice: official result kept');
  $('#overBadges').innerHTML = badges.map((b) => `<span class="badge">${b}</span>`).join('');
  const k = res.key, m = S.modes[k];
  const rows = [];
  if (sum.mode === 'daily') { const o = S.daily.results[sum.daily]; rows.push(['Daily Crossing', `#${String(dailyNumber(sum.daily)).padStart(3, '0')}`]); if (o) rows.push(['Official result', `${o.score}`]); }
  if (sum.mode !== 'zen') rows.push(['Personal best', `${Math.max(before.bestScore || 0, m.bestScore)}`]);
  rows.push(['Distance', `${sum.dist} rows`]);
  rows.push(['Near misses', `${sum.near}`]);
  rows.push(['Highest multiplier', `×${sum.bestMult}`]);
  if (sum.mode === 'precision') rows.push(['Moves used', `${sum.moves}`]);
  if (sum.mode === 'daily') rows.push(['Daily streak', `${currentStreak(S, today())} days`]);
  rows.push(['Cause', sum.causeText]);
  $('#overStats').innerHTML = rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  const unl = [...res.newAch.map((a) => `Achievement: ${a.name}`), ...res.newChars.map((c) => `Unlocked: ${c.name}`)];
  $('#overUnlocks').innerHTML = unl.map((u) => `<div class="unl">${u}</div>`).join('');
  if (unl.length) setTimeout(() => snd.play('unlock'), 900); else if (anyRec) setTimeout(() => snd.play('record'), 900);
  show('over');
  setTimeout(() => $('#againBtn').focus({ preventScroll: true }), 50);
}
function shareText() {
  if (!lastResult) return '';
  const { sum } = lastResult;
  const head = sum.mode === 'daily' ? `KERB — DAILY CROSSING #${String(dailyNumber(sum.daily)).padStart(3, '0')}${sum.practice ? ' (practice)' : ''}` : `KERB — ${MODES[sum.mode].name.toUpperCase()}`;
  const lines = [head, '', `Score: ${sum.score}`, `Distance: ${sum.dist} rows`, `Near misses: ${sum.near}`, `Best multiplier: ×${sum.bestMult}`];
  if (sum.mode === 'daily') lines.push(`Daily streak: ${currentStreak(S, today())} days`);
  lines.push('', 'One step further.');
  return lines.join('\n');
}
async function share() {
  const text = shareText();
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Result copied', 'good'); }
  catch { toast('Could not share on this device'); }
}

// ---------- pause ----------
function pause() {
  if (!game || screen !== 'play' || game.state === 'dead') return;
  game.pause();
  $('#pauseNote').textContent = game.modeId === 'daily' ? (game.practice ? 'Practice run. Your official result is kept.' : 'The board is hidden while paused. Your first finished run today is your official result.') : 'The board is hidden while paused.';
  show('pause');
}
function resume() { if (!game) return; game.resume(); show('play'); last = performance.now(); }

// ---------- wiring ----------
function onMove(dir) {
  snd.unlock();
  if (screen === 'home') { if (dir === DIR.UP) startRun('classic'); return; }
  if (screen !== 'play' || !game) return;
  game.input(dir);
}
wireInput(cv, onMove, (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (screen === 'play') pause(); else if (screen === 'pause') resume();
    else if (['modes', 'chars', 'stats', 'settings'].includes(screen)) show('home');
    return true;
  }
  if (screen === 'over' && (e.code === 'Enter' || e.code === 'Space')) { startRun(modeId); return true; }
  if (screen === 'home' && e.code === 'Enter') { startRun('classic'); return true; }
  return screen !== 'play' && screen !== 'home' && e.code !== 'Tab';
});
document.querySelectorAll('#dpad button').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); onMove(+b.dataset.d); }));
$('#playBtn').onclick = () => startRun('classic');
$('#dailyCard').onclick = () => startRun('daily');
document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { snd.unlock(); snd.play('click'); show(b.dataset.go); }));
document.querySelectorAll('.back').forEach((b) => (b.onclick = () => show(lastResult && screen === 'stats' && cameFromOver ? 'over' : 'home')));
let cameFromOver = false;
$('#modeList').addEventListener('click', (e) => {
  const z = e.target.closest('[data-zen] button');
  if (z) { e.stopPropagation(); S.settings.zenLevel = z.dataset.l; persist(); renderModes(); return; }
  const m = e.target.closest('[data-mode]');
  if (m) startRun(m.dataset.mode);
});
$('#modeList').addEventListener('keydown', (e) => { const m = e.target.closest('[data-mode]'); if (m && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); startRun(m.dataset.mode); } });
$('#statsBody').addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) renderStats(t.dataset.tab); });
$('#settingsBody').addEventListener('click', (e) => {
  const s = e.target.closest('[data-sw]');
  if (s) { S.settings[s.dataset.sw] = !S.settings[s.dataset.sw]; persist(); snd.unlock(); applySettings(); renderSettings(); return; }
  const fx = e.target.closest('[data-fx] button');
  if (fx) { S.settings.effects = fx.dataset.l; persist(); applySettings(); renderSettings(); return; }
  if (e.target.id === 'resetBtn') {
    // Two taps instead of confirm(), which embedded and installed views can block.
    if (e.target.dataset.armed !== '1') { e.target.dataset.armed = '1'; e.target.textContent = 'Tap again'; setTimeout(() => { if (e.target.isConnected) { e.target.dataset.armed = ''; e.target.textContent = 'Reset'; } }, 3000); return; }
    const st = S.settings; Object.assign(S, defaults()); S.settings = st; persist(); renderSettings(); toast('Progress reset');
  }
});
$('#settingsBody').addEventListener('input', (e) => { const r = e.target.dataset.range; if (r) { S.settings[r] = +e.target.value; persist(); applySettings(); } });
$('#pauseBtn').onclick = pause;
$('#resumeBtn').onclick = resume;
$('#restartBtn').onclick = () => startRun(modeId);
$('#quitBtn').onclick = () => { game = null; show('home'); };
$('#againBtn').onclick = () => startRun(modeId);
$('#shareBtn').onclick = share;
$('#homeBtn').onclick = () => { game = null; cameFromOver = false; show('home'); };
$('#overStatsBtn').onclick = () => { cameFromOver = true; statsTab = modeId === 'zen' ? 'zen' : modeId; show('stats'); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); snd.setVisible(!document.hidden); });
// Browsers only allow sound after a tap or key press: start audio on the first one anywhere.
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => snd.unlock(), { capture: true });
window.addEventListener('resize', () => R.resize());
window.addEventListener('blur', () => pause());

// ---------- ambience: what's around the player ----------
let ambAt = 0;
function ambience() {
  if (!game || screen !== 'play' || game.state !== 'play') { snd.ambience(0, 0, 0); return; }
  let traffic = 0, water = 0, rail = 0;
  const px = game.p.x;
  for (let r = game.p.row - 2; r <= game.p.row + 3; r++) {
    const row = game.world.get(r); if (!row) continue;
    const near = 1 - Math.abs(r - game.p.row - 0.5) / 4;
    if (row.kind === 'road') for (const o of row.lane.objs) { const d = Math.abs(objX(row.lane, o, game.t) + o.len / 2 - px); if (d < 5) traffic += (1 - d / 5) * near; }
    if (row.kind === 'river') water = Math.max(water, near);
    if (row.kind === 'rail' && !row.part) { const s = trainState(row.lane, game.t); if (s.active) { const d = Math.abs(s.x + s.len / 2 - px) - s.len / 2; rail = Math.max(rail, Math.max(0, 1 - Math.max(0, d) / 10) * near); } }
  }
  snd.ambience(traffic, water, rail);
}

// ---------- loop ----------
let last = performance.now(), acc = 0, slow = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (game && (screen === 'play' || screen === 'over' || game.attract) && game.state !== 'paused') {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 24) { game.step(STEP); acc -= STEP; n++; }
    if (n >= 24) acc = 0;
    handleEvents(now);
    if (screen === 'play') { updateHud(); snd.setLevel(game.sc.tier); }
    if (now - ambAt > 120) { ambAt = now; ambience(); }
  }
  if (game) R.draw(game, now);
  // Graceful degradation on slow devices: drop to 1× pixels if frames are consistently slow.
  slow = slow * 0.95 + (dt > 0.024 ? 0.05 : 0);
  if (slow > 0.6 && R.dpr > 1) { R.forceDpr = 1; R.resize(); slow = 0; }
  requestAnimationFrame(frame);
}

applySettings();
show('home');
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
// Debug/test hook
if (/[?&]debug/.test(location.search)) window.KERB = { get game() { return game; }, S, startRun, show };
