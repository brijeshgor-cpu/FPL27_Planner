// Developer lab: tune constants, repeat an identical ball, slow it down, step it, and read the collision record.
import { PHYSICS, FIELD, ZONES, BOWLING, clone } from '../config.js';
import { World } from '../physics/world.js';
import { FixedStep } from '../loop.js';
import { preview, Bowler } from '../game/bowling.js';
import { TYPES } from '../game/difficulty.js';
import { DEFAULTS } from '../game/save.js';
import { RNG } from '../rng.js';
import { View, blend } from './view.js';
import { Input } from './input.js';
const $ = id => document.getElementById(id), P = clone(PHYSICS), cv = $('c'), view = new View(cv), set = { ...DEFAULTS, control: 'swipe' }, input = new Input(cv, view, set); input.enabled = true;
const SPEC = [ // group, [path, label, min, max, step]
  ['Delivery', [['d.mph', 'Speed (mph)', 45, 95, 1], ['d.y', 'Release height', 1.2, 2.6, 0.05], ['d.angle', 'Release angle (deg)', -35, 25, 0.5], ['d.spin', 'Spin (rad/s)', -200, 200, 5], ['d.lift', 'Swing', -0.4, 0.4, 0.02], ['d.seam', 'Seam tilt', -0.15, 0.15, 0.01]]],
  ['Bat', [['bat.mass', 'Mass (kg)', 0.6, 2.4, 0.05], ['bat.inertia', 'Moment of inertia', 0.03, 0.25, 0.005], ['bat.com', 'Centre of mass from grip', 0.3, 0.7, 0.01], ['bat.sweetSpot', 'Sweet spot from grip', 0.35, 0.75, 0.01], ['bat.sweetWidth', 'Sweet spot width', 0.06, 0.4, 0.01], ['bat.restitutionPeak', 'Restitution, middle', 0.2, 0.85, 0.01], ['bat.restitutionEdge', 'Restitution, ends', 0.05, 0.5, 0.01], ['bat.friction', 'Face friction', 0, 0.8, 0.02]]],
  ['Hands', [['hands.angleFreq', 'Stiffness (rad/s)', 10, 80, 1], ['hands.angleDamp', 'Damping ratio', 0.3, 2, 0.05], ['hands.maxTorque', 'Maximum torque (Nm)', 20, 220, 5], ['hands.maxAngSpeed', 'Speed limit (rad/s)', 8, 35, 1], ['hands.gripFreq', 'Hand stiffness', 10, 60, 1], ['hands.maxForce', 'Maximum force (N)', 80, 800, 10], ['stance.reachX', 'Reach forward', 0.1, 0.6, 0.02], ['stance.reachY', 'Reach up', 0.1, 0.5, 0.02], ['set.sensitivity', 'Stick sensitivity', 0.5, 2.5, 0.05]]],
  ['Ball and air', [['ball.mass', 'Mass (kg)', 0.05, 0.4, 0.01], ['gravity', 'Gravity', 0, 20, 0.1], ['ball.drag', 'Drag', 0, 0.06, 0.002], ['ball.magnus', 'Spin curve', 0, 0.02, 0.0005]]],
  ['Pitch', [['pitch.restitution', 'Restitution', 0.2, 0.95, 0.01], ['pitch.friction', 'Friction', 0, 0.8, 0.02], ['pitch.rollingDecel', 'Rolling drag', 0.3, 5, 0.1]]]];
const D = { mph: 68, y: 2.1, angle: -4, spin: 0, lift: 0, seam: 0 }, src = { d: D, set };
const ref = p => { const k = p.split('.'), l = k.pop(); let o = k.length && src[k[0]] ? src[k.shift()] : P; for (const q of k) o = o[q]; return [o, l]; };
$('params').innerHTML = SPEC.map(([g, r], i) => `<details ${i < 3 ? 'open' : ''}><summary>${g}</summary>${r.map(([p, l, a, b, s]) => { const [o, k] = ref(p); return `<label><span>${l}</span><input type="number" data-p="${p}" step="${s}" value="${o[k]}" aria-label="${l}"><input type="range" data-p="${p}" min="${a}" max="${b}" step="${s}" value="${o[k]}" aria-label="${l}"></label>`; }).join('')}</details>`).join('');
$('params').oninput = e => { const p = e.target.dataset.p; if (!p || e.target.value === '') return; const [o, k] = ref(p); o[k] = +e.target.value; for (const i of document.querySelectorAll(`[data-p="${p}"]`)) if (i !== e.target) i.value = o[k]; loadBall(); };

let world, prev, cur, state = 'run', rate = 1, wait = 0, path = [], fly = [], custom = null, tape = [], playback = null, show = { shapes: true, path: true, vectors: true };
const ball = () => { if (custom) return custom; const v = D.mph * BOWLING.mphToSim, a = D.angle * Math.PI / 180; return { type: 'good', mph: D.mph, x: FIELD.releaseX, y: D.y, vx: -v * Math.cos(a), vy: v * Math.sin(a), spin: D.spin, lift: D.lift, seam: D.seam }; };
function loadBall() { path = preview(P, ball(), true).path; }
function bowl(inputs) { world = new World(P, { field: FIELD, zones: ZONES }); const [x, y] = input.read(); world.setStick(x, y); for (let i = 0; i < 60; i++) world.step(); world.release(ball()); prev = null; cur = world.frame(); fly = []; wait = 0; playback = inputs || null; if (!inputs) tape = []; readout(); }
const loop = new FixedStep(1 / P.hz, tick);
function tick() {
  prev = cur; const i = tape.length, s = playback ? playback[Math.min(world.tick - 60, playback.length - 1)] || [0, 0] : input.read(); if (!playback && i < 4000) tape.push(s);
  world.setStick(s[0], s[1]); world.step(); cur = world.frame(); if (world.ball.live && world.tick % 2 === 0) fly.push([world.ball.x, world.ball.y]);
  if (world.done && !wait) { wait = 1; readout(); } if (wait && (wait += 1) > 360 && state === 'run' && !playback) bowl(); if (world.contact && !world.told) { world.told = true; readout(); }
}
const f = (v, d = 1) => v.toFixed(d), sp = v => Math.hypot(...v);
function readout() {
  const c = world.contact, dn = world.done, R = [['Result', dn ? dn.result + (dn.zone ? ` (${dn.zone.type})` : '') : 'in play']];
  if (c) R.push(['Part of bat', `${c.part}, ${f(c.s, 2)} m from grip`], ['Middle', f(c.middle * 100, 0) + '%'], ['Ball in', `${f(sp(c.inV))} m/s`], ['Ball out', `${f(sp(c.outV))} m/s at ${f(Math.atan2(c.outV[1], c.outV[0]) * 57.3, 0)}°`], ['Bat at contact', `${f(sp(c.batV))} m/s, ${f(c.batW)} rad/s`], ['Bat angle', f(c.batA * 57.3, 0) + '°'], ['Normal', `${f(c.nx, 2)}, ${f(c.ny, 2)}`], ['Impulse, normal', f(c.jn, 2) + ' Ns'], ['Impulse, friction', f(c.jt, 2) + ' Ns'], ['Restitution', f(c.e, 2)], ['Spin in, out', `${f(c.inW, 0)}, ${f(c.outW, 0)} rad/s`], ['Ball energy', `${f(c.energyIn)} to ${f(c.energyOut)} J`], ['System energy lost', `${f((1 - c.sysAfter / c.sysBefore) * 100, 0)}%`], ['Contacts', world.contacts.length]);
  $('out').innerHTML = R.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}
const chip = (l, fn, on) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = l; if (on) b.setAttribute('aria-pressed', on()); b.onclick = () => { fn(b); if (on) b.setAttribute('aria-pressed', on()); }; $('bar').append(b); return b; };
chip('Bowl again', () => bowl()); chip('Replay same input', () => { if (tape.length) { state = 'run'; bowl(tape); } });
const pb = chip('Pause', () => { state = state === 'run' ? 'pause' : 'run'; pb.textContent = state === 'run' ? 'Pause' : 'Run'; }); chip('Step', () => { state = 'pause'; pb.textContent = 'Run'; tick(); }); chip('Step 10', () => { state = 'pause'; pb.textContent = 'Run'; for (let i = 0; i < 10; i++) tick(); });
chip('Slow motion', () => { rate = rate === 1 ? 0.15 : 1; }, () => rate !== 1); for (const [k, l] of [['shapes', 'Shapes'], ['path', 'Paths'], ['vectors', 'Vectors']]) chip(l, () => { show[k] = !show[k]; }, () => show[k]);
const sel = document.createElement('select'); sel.style.width = '150px'; sel.setAttribute('aria-label', 'Delivery'); sel.innerHTML = '<option value="">Manual ball</option>' + Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join(''); $('bar').append(sel);
sel.onchange = () => { custom = sel.value ? new Bowler(P, new RNG(Date.now() >>> 0), { types: [sel.value], level: 60 }).next() : null; loadBall(); bowl(); };
function over(c) {
  const line = (a, col, w) => { if (a.length < 2) return; c.strokeStyle = col; c.lineWidth = w; c.beginPath(); a.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); }, ray = (x, y, vx, vy, s, col) => line([[x, y], [x + vx * s, y + vy * s]], col, 0.022);
  if (show.path) { c.globalAlpha = 0.5; line(path, '#8FC7D6', 0.015); c.globalAlpha = 1; line(fly, '#EAC781', 0.018); }
  if (show.shapes) { const B = P.bat; c.strokeStyle = '#7DF0E0'; c.lineWidth = 0.008; for (const [a, b, r] of [[B.bladeStart, B.bladeEnd, B.bladeRadius], [B.handleTop, B.handleEnd, B.handleRadius]]) { const p = world.bat.at(a), q = world.bat.at(b), n = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2; c.beginPath(); c.arc(p.x, p.y, r, n, n + Math.PI); c.arc(q.x, q.y, r, n + Math.PI, n + 2 * Math.PI); c.closePath(); c.stroke(); } c.beginPath(); c.arc(world.ball.x, world.ball.y, world.ball.r, 0, 7); c.stroke(); const m = world.bat; c.fillStyle = '#7DF0E0'; c.beginPath(); c.arc(m.x, m.y, 0.018, 0, 7); c.fill(); }
  const k = world.contact; if (k && show.vectors) { ray(k.x, k.y, -k.inV[0], -k.inV[1], 0.07, '#8FC7D6'); ray(k.x, k.y, ...k.outV, 0.07, '#EAC781'); ray(k.x, k.y, ...k.batV, 0.07, '#E88A35'); ray(k.x, k.y, k.nx, k.ny, 0.4, '#F4F5F6'); c.fillStyle = '#fff'; c.beginPath(); c.arc(k.x, k.y, 0.025, 0, 7); c.fill(); }
}
let last = 0; function frame(t) { requestAnimationFrame(frame); const dt = last ? Math.min(0.1, (t - last) / 1000) : 0; last = t; if (state === 'run') loop.advance(dt, rate); view.draw(state === 'run' ? blend(prev, cur, loop.alpha()) : cur, { dt, now: t, physics: P, keepBall: true, over, stick: input.drawn() }); }
const size = () => { const b = cv.getBoundingClientRect(); view.layout(b.width, b.height, { l: 0, r: 0, t: 0, b: 0 }); input.layout(b.width, b.height, { l: 0, r: 0, t: 0, b: 0 }); }; new ResizeObserver(size).observe(cv); size(); loadBall(); bowl(); requestAnimationFrame(frame);
