// Menus and results. Each screen fills the panel; text that comes from saved data is escaped.
import { MODES, CHASES, dayKey } from '../game/modes.js';
import { TYPES } from '../game/difficulty.js';
import { AWARDS, average, strikeRate, strengths, blank } from '../game/stats.js';
import { PITCHES, ZONE_TYPES } from '../config.js';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), fact = (k, v) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
const click = (p, map) => { p.onclick = e => { const b = e.target.closest('[data-a]'); if (b) map[b.dataset.a]?.(b.dataset.v, b); }; };
const head = (t, a = 'back', l = 'Back') => `<div class="head"><h2>${t}</h2><button class="chip" data-a="${a}">${l}</button></div>`;
const names = { ...Object.fromEntries(Object.values(MODES).map(m => [m.id, m.name])), ...Object.fromEntries(CHASES.map(c => [c.id, c.name])) };

export const screens = {
  menu(p, app) {
    const S = app.stats, D = S.daily, today = D.results[dayKey()], best = { six: S.best.six, daily: today?.runs, hundred: S.hundred.balls && `${S.hundred.balls} balls`, chase: `${CHASES.filter(c => S.chases[c.id]?.won).length}/4` };
    p.innerHTML = `<div><h1>Willow</h1><p class="dim">One bat. One wicket. How long can you last?</p></div>
      <button class="go" data-a="play" data-v="endless">Bat<span>${S.best.endless ? `Best ${S.best.endless}` : 'Endless innings'}</span></button>
      <div class="list">${['six', 'daily', 'hundred', 'chase', 'nets'].map(k => `<button data-a="play" data-v="${k}"><b>${MODES[k].name}</b><small>${MODES[k].blurb}</small><em>${esc(best[k] ?? '')}</em></button>`).join('')}</div>
      <div class="row"><button class="chip" data-a="go" data-v="how">How to play</button><button class="chip" data-a="go" data-v="stats">Statistics</button><button class="chip" data-a="go" data-v="settings">Settings</button></div>`;
    click(p, { play: k => (k === 'chase' || k === 'nets' ? app.show(k) : app.start(MODES[k])), go: k => app.show(k) });
  },
  chase(p, app) {
    p.innerHTML = head('Pressure chase') + `<div class="list">${CHASES.map(c => { const s = app.stats.chases[c.id]; return `<button data-a="play" data-v="${c.id}"><b>${c.name}</b><small>${c.survive ? 'Runs do not matter. Do not get out.' : `Score ${c.target} from ${c.balls} ${c.balls > 1 ? 'balls' : 'ball'}, one wicket.`}</small><em>${s ? `${s.won}/${s.played}` : ''}</em></button>`; }).join('')}</div><p class="dim">The figure on the right is wins out of attempts.</p>`;
    click(p, { back: app.menu, play: id => { const c = CHASES.find(c => c.id === id); app.start(MODES.chase, { ...c, id: 'chase', chase: c.id }); } });
  },
  nets(p, app) {
    const n = app.nets, sw = (k, l) => `<label class="field"><span>${l}</span><button class="switch" role="switch" aria-label="${l}" aria-checked="${n[k]}" data-a="sw" data-v="${k}"></button></label>`;
    p.innerHTML = head('Training nets') + `<button class="go" data-a="play">Start practice</button>
      <div><label class="field" for="nt"><span>Delivery</span><select id="nt"><option value="any">Mixed</option>${Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join('')}</select></label>
      <label class="field" for="ns"><span>Speed <output id="nso">${n.speed} mph</output></span><input id="ns" type="range" min="45" max="95" value="${n.speed}"></label>
      <label class="field" for="np"><span>Pitch</span><select id="np">${Object.entries(PITCHES).map(([k, t]) => `<option value="${k}">${t.name}: ${t.note.toLowerCase()}</option>`).join('')}</select></label>
      ${sw('slow', 'Slow motion')}${sw('repeat', 'Repeat the same ball')}${sw('path', 'Show the path before each ball')}${sw('info', 'Show the collision after each hit')}</div>`;
    const $ = i => p.querySelector(i), dis = () => { $('#ns').disabled = n.type === 'any'; }; $('#nt').value = n.type; $('#np').value = n.pitch; dis();
    $('#nt').onchange = e => { n.type = e.target.value; if (n.type !== 'any') { const m = TYPES[n.type].mph; n.speed = Math.round((m[0] + m[1]) / 2); $('#ns').value = n.speed; $('#nso').textContent = n.speed + ' mph'; } dis(); app.save(); };
    $('#np').onchange = e => { n.pitch = e.target.value; app.save(); }; $('#ns').oninput = e => { n.speed = +e.target.value; $('#nso').textContent = n.speed + ' mph'; app.save(); };
    click(p, { back: app.menu, play: () => app.start(MODES.nets), sw: (k, b) => { n[k] = !n[k]; b.setAttribute('aria-checked', n[k]); app.save(); } });
  },
  pause(p, app) {
    const nets = app.inn.rules.nets;
    p.innerHTML = `<h2>Paused</h2><p class="dim">${esc(names[app.key] || app.mode.name)}. ${app.inn.runs} from ${app.inn.balls}.</p><button class="go" data-a="resume">Resume</button><div class="row">${nets ? '<button class="chip" data-a="nets">Change the delivery</button>' : ''}<button class="chip" data-a="again">Restart</button><button class="chip" data-a="settings">Settings</button><button class="chip" data-a="menu">Quit to menu</button></div>`;
    click(p, { resume: app.resume, again: app.again, menu: app.menu, settings: () => app.show('settings', 'pause'), nets: () => app.show('nets') });
  },
  over(p, app) {
    const i = app.inn, R = i.rules, r = app.result, won = i.result === 'won', L = i.log, n = v => L.filter(b => b.runs === v).length;
    const title = won ? (R.survive ? 'Survived' : R.id === 'hundred' ? 'A hundred!' : 'Target reached') : R.target || R.survive ? (i.out ? (i.out === 'bowled' ? 'Bowled' : 'Out') + (R.survive ? '' : `, ${R.target - i.runs} short`) : `${R.target - i.runs} short`) : i.out === 'bowled' ? 'Bowled' : i.out ? 'Hit into an out zone' : 'Over complete';
    p.innerHTML = `<div><p class="${won ? 'best' : 'dim'}">${title}</p><div class="big">${i.runs}</div>${r.best ? `<p class="best">New personal best${r.old ? `, up from ${r.old}` : ''}</p>` : app.bestAtStart ? `<p class="dim">Best ${app.bestAtStart}</p>` : ''}</div>
      ${R.balls === 6 ? `<div class="over6">${L.map(b => `<b class="n${b.out ? 'W' : b.runs}">${b.out ? 'W' : b.runs || '•'}</b>`).join('')}</div>` : ''}
      <dl class="facts">${fact('Balls', i.balls)}${fact('Strike rate', Math.round(strikeRate(i.runs, i.balls)))}${fact('Fours', n(4))}${fact('Sixes', n(6))}</dl>
      ${r.awards.length ? `<p class="best">${r.awards.map(k => AWARDS[k][0]).join(', ')} unlocked</p>` : ''}${R.daily ? `<p class="dim">${app.stats.daily.streak} day streak. Your first try of the day is the one that counts: ${app.stats.daily.results[app.day]?.runs ?? i.runs}.</p>` : ''}
      <button class="go" data-a="again">${won || R.balls ? 'Play again' : 'Bat again'}</button>
      <div class="row">${app.hasOut ? '<button class="chip" data-a="rep" data-v="out">Replay the wicket</button>' : ''}${app.hasShot ? '<button class="chip" data-a="rep" data-v="shot">Replay best shot</button>' : ''}${R.daily ? '<button class="chip" data-a="share">Share result</button>' : ''}<button class="chip" data-a="menu">Menu</button></div>`;
    click(p, { again: app.again, menu: app.menu, rep: v => app.replay(v), share: async (_, b) => {
      const d = app.stats.daily.results[app.day], marks = { W: '🟨', 6: '🟥', 4: '🟧', 1: '🟩', 0: '⬛' }, text = `Willow daily over ${app.day}\n${d.runs} runs ${d.balls.map(x => marks[x]).join('')}`;
      try { if (navigator.share && self === top) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } } catch (e) { if (e.name !== 'AbortError') b.textContent = 'Could not copy'; }
    } });
  },
  how(p, app) {
    p.innerHTML = head('How to play') + `<p>Your thumb moves the bat, all the time. Nothing is automatic: the ball goes where the blade sends it.</p>
      <div class="list"><button disabled><b>Block</b><small>Hold the bat still behind the ball. It drops dead at your feet.</small></button><button disabled><b>Drive</b><small>Lift the bat back, then sweep forward. Meet the ball as the blade passes straight down.</small></button><button disabled><b>Loft</b><small>Meet it earlier, with the blade already angled up. More reward, more risk.</small></button><button disabled><b>High balls</b><small>Raise your hands first, or drop the bat back and leave it. It only matters if it hits the stumps.</small></button></div>
      <h3>Where it goes</h3><ul class="zones">${Object.values(ZONE_TYPES).map(z => `<li><i style="background:repeating-linear-gradient(120deg,${z.color} 0 6px,#14191B 6px 11px)"></i>${z.label === 'OUT' ? 'You are out' : z.label === '1' ? '1 run' : z.label + ' runs'}</li>`).join('')}</ul><p class="dim">Zones only count after you have hit the ball. A ball that stops first is a dot.</p>
      <button class="go" data-a="nets">Practise in the nets</button>`;
    click(p, { back: app.menu, nets: () => app.show('nets') });
  },
  stats(p, app) {
    const S = app.stats, av = average(S), st = strengths(S), max = Math.max(1, ...Object.values(S.types).map(t => t.balls ? t.runs / t.balls : 0));
    if (!S.innings) { p.innerHTML = head('Statistics') + '<p class="dim">Your numbers appear here after your first innings.</p><button class="go" data-a="play">Bat</button>'; return click(p, { back: app.menu, play: () => app.start(MODES.endless) }); }
    p.innerHTML = head('Statistics') + `<dl class="facts">${fact('Highest', S.high)}${fact('Average', av === null ? 'Not out' : av.toFixed(1))}${fact('Strike rate', Math.round(strikeRate(S.runs, S.balls)))}${fact('Runs', S.runs)}${fact('Innings', S.innings)}${fact('Balls', S.balls)}${fact('Longest', `${S.longest} balls`)}${fact('Fours', S.fours)}${fact('Sixes', S.sixes)}${fact('Fifties', S.fifties)}${fact('Hundreds', S.hundreds)}${fact('Doubles', S.doubles)}${fact('Boundaries in a row', S.streakBest)}${fact('Bowled', S.dismissals.bowled)}${fact('Hit out', S.dismissals.caught)}${fact('Best daily streak', S.daily.best)}</dl>
      ${st.length > 1 ? `<p>You play <b>${st[0].name.toLowerCase()}</b> balls best. <b>${st.at(-1).name}</b> gives you the most trouble: out ${st.at(-1).outs} times in ${st.at(-1).balls} balls.</p>` : '<p class="dim">Face at least 8 balls of two types to see your strengths.</p>'}
      <h3>Runs a ball, by delivery</h3><div class="bars">${Object.entries(S.types).filter(([k]) => TYPES[k]).sort((a, b) => b[1].runs / b[1].balls - a[1].runs / a[1].balls).map(([k, t]) => `<span>${TYPES[k].name}</span><u><i style="width:${t.runs / t.balls / max * 100}%"></i></u><span>${(t.runs / t.balls).toFixed(1)}, out ${t.outs}/${t.balls}</span>`).join('')}</div>
      <h3>Bests</h3><table>${Object.entries(S.best).map(([k, v]) => `<tr><td>${esc(names[k] || k)}</td><td>${esc(v)}</td></tr>`).join('')}${S.hundred.wins ? `<tr><td>Hundreds completed</td><td>${S.hundred.wins}, fastest ${Math.floor(S.hundred.time / 60)}m ${Math.round(S.hundred.time % 60)}s</td></tr>` : ''}</table>
      <h3>Achievements</h3><div class="awards">${Object.entries(AWARDS).map(([k, [n, d]]) => `<div class="${S.awards[k] ? '' : 'no'}"><b>${n}</b><small>${S.awards[k] ? esc(S.awards[k]) : d}</small></div>`).join('')}</div>
      <h3>Recent innings</h3><table><tr><th>Mode</th><th>Runs</th><th>Balls</th><th>Out</th></tr>${S.history.slice(0, 12).map(h => `<tr><td>${esc(names[h.m] || h.m)}</td><td>${esc(h.r)}</td><td>${esc(h.b)}</td><td>${h.o === 'caught' ? 'hit out' : esc(h.o || 'not out')}</td></tr>`).join('')}</table>
      <div class="row"><button class="chip" data-a="wipe">Reset statistics</button></div>`;
    let sure = false; click(p, { back: app.menu, wipe: (_, b) => { if (!sure) { sure = true; b.textContent = 'Tap again to erase everything'; return; } app.stats = blank(); app.saveStats(); app.show('stats'); } });
  },
  settings(p, app, from) {
    const s = app.set, chips = (k, o) => `<div class="field"><span>${{ control: 'Controls', theme: 'Theme', replay: 'Wicket replay', lefty: 'Play from' }[k]}</span><div class="row">${o.map(([v, l]) => `<button class="chip" data-a="pick" data-v="${k}:${v}" aria-pressed="${String(s[k]) === String(v)}">${l}</button>`).join('')}</div></div>`;
    const range = (k, l, a, b, st) => `<label class="field" for="r-${k}"><span>${l} <output id="o-${k}">${s[k].toFixed(2)}</output></span><input id="r-${k}" type="range" min="${a}" max="${b}" step="${st}" value="${s[k]}"></label>`, sw = (k, l) => `<div class="field"><span>${l}</span><button class="switch" role="switch" aria-label="${l}" aria-checked="${s[k]}" data-a="sw" data-v="${k}"></button></div>`;
    p.innerHTML = head('Settings', 'back', from === 'pause' ? 'Done' : 'Back') + `<div>${chips('control', [['joystick', 'Joystick'], ['swipe', 'Swipe or mouse']])}${range('sensitivity', 'Sensitivity', 0.5, 2.5, 0.05)}${range('deadzone', 'Dead zone', 0, 0.3, 0.01)}${range('stickSize', 'Joystick size', 0.7, 1.5, 0.05)}${chips('lefty', [['false', 'Right hand'], ['true', 'Left hand']])}${sw('sound', 'Sound')}${sw('haptics', 'Vibration')}${chips('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']])}${chips('replay', [['ask', 'On request'], ['auto', 'Always']])}</div>
      <h3>Calibrate</h3><div class="row" style="align-items:center;flex-wrap:nowrap;gap:18px"><div id="pad"><i></i></div><p id="padtext">Circle your thumb as wide as is comfortable, then let go. Willow sets the sensitivity so that reach is a full swing.</p></div>
      ${navigator.vibrate ? '' : '<p class="dim">This browser does not support vibration.</p>'}<p class="dim">Your scores stay on this device.</p>`;
    for (const k of ['sensitivity', 'deadzone', 'stickSize']) p.querySelector('#r-' + k).oninput = e => { s[k] = +e.target.value; p.querySelector('#o-' + k).textContent = s[k].toFixed(2); app.applySettings(); };
    const back = () => (from === 'pause' ? app.show('pause') : app.menu());
    click(p, { back, sw: (k, b) => { s[k] = !s[k]; b.setAttribute('aria-checked', s[k]); app.save(); }, pick: v => { const [k, x] = v.split(':'); s[k] = x === 'true' ? true : x === 'false' ? false : x; const y = p.scrollTop; app.applySettings(); app.show('settings', from); p.scrollTop = y; } });
    const pad = p.querySelector('#pad'), knob = pad.firstElementChild; let far = 0, on = false;
    pad.onpointerdown = e => { on = true; far = 0; pad.setPointerCapture(e.pointerId); };
    pad.onpointermove = e => { if (!on) return; const b = pad.getBoundingClientRect(), x = e.clientX - b.x - 75, y = e.clientY - b.y - 75; far = Math.max(far, Math.hypot(x, y)); knob.style.transform = `translate(${x}px,${y}px)`; };
    pad.onpointerup = pad.onpointercancel = () => { if (!on) return; on = false; knob.style.transform = ''; if (far < 20) return; s.sensitivity = Math.round(Math.max(0.5, Math.min(2.5, app.input.r / far)) * 20) / 20; app.applySettings(); p.querySelector('#r-sensitivity').value = s.sensitivity; p.querySelector('#o-sensitivity').textContent = s.sensitivity.toFixed(2); p.querySelector('#padtext').textContent = `Done. Sensitivity is now ${s.sensitivity.toFixed(2)}.`; };
  },
};
