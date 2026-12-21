// Flick XI automated tests: node tests/run.mjs
import { FORMATS, FORMATIONS, MATCH_LENGTHS, MAT } from '../src/config.js';
import { makeWorld, addBody, flick, step, runToRest, cloneWorld, travel, speedFor } from '../src/physics.js';
import { createMatch, doFlick, simStep, resolve, analyseFlick, forfeit, serialize, deserialize, inBox, buildWorld } from '../src/match.js';
import { chooseSync, LEVELS, rng } from '../src/ai.js';
import { GOLDEN_FLICKS } from '../src/match.js';
import * as PEN from '../src/penalty.js';
import * as CAR from '../src/career.js';
import * as DAILY from '../src/daily.js';
import * as PROG from '../src/progress.js';
import * as REF from '../server/referee.mjs';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ': ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
const near = (a, b, e, m) => ok(Math.abs(a - b) <= e, `${m || ''} ${a} vs ${b}`);

const ballBody = f => ({ x: f.W / 2, y: f.H / 2, r: f.ballR, m: MAT.ball.m, k: MAT.ball.k, mu: MAT.ball.mu, team: -1 });
const disc = (f, x, y, team = 0) => ({ x, y, r: f.discR, m: 1, k: MAT.disc.k, mu: MAT.disc.mu, team, role: 'MID', vmax: f.maxV });
const play = s => { let n = 0; while (!simStep(s)) if (++n > 5000) throw new Error('sim did not finish'); return resolve(s); };
const noOverlap = w => { for (const a of w.bodies) for (const b of w.bodies) if (a.id < b.id) ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r - 0.6, `overlap ${a.id}/${b.id}`); };
const inside = w => { for (const b of w.bodies) { ok(b.x >= b.r - 0.5 && b.x <= w.W - b.r + 0.5, 'x escaped ' + b.id); if (b.team !== -1) ok(b.y >= b.r - 0.5 && b.y <= w.H - b.r + 0.5, 'disc y escaped'); else ok(b.y > -w.fmt.goalD - 0.5 && b.y < w.H + w.fmt.goalD + 0.5, 'ball escaped'); } };

console.log('Formats and formations');
for (const size of [3, 5]) {
  const f = FORMATS[size];
  for (const key of Object.keys(FORMATIONS[size])) t(`${size}-a-side ${key}: ${size} pieces, own half, no overlaps`, () => {
    const w = buildWorld({ size, rules: 'tactical' }, [key, key]);
    ok(w.bodies.filter(b => b.team === 0).length === size, 'home count');
    ok(w.bodies.filter(b => b.team === 1).length === size, 'away count');
    for (const b of w.bodies) if (b.team === 0) ok(b.y > f.H / 2 + b.r, 'home in own half'); else if (b.team === 1) ok(b.y < f.H / 2 - b.r, 'away in own half');
    noOverlap(w);
  });
}

console.log('Physics');
t('flick direction and power', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, disc(f, 100, 800)); addBody(w, { ...ballBody(f), x: 500, y: 100 });
  flick(w, 0, -Math.PI / 2, 0.5); step(w);
  near(w.bodies[0].vx, 0, 1e-6, 'vx'); ok(w.bodies[0].vy < 0, 'moves up');
  near(Math.hypot(w.bodies[0].vx, w.bodies[0].vy), f.maxV * 0.5, 30, 'speed');
});
t('friction stops shots in 1-3 s', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, disc(f, 300, 900)); addBody(w, { ...ballBody(f), x: 40, y: 40 });
  flick(w, 0, -Math.PI / 2, 1); runToRest(w, false);
  ok(w.t > 0.8 && w.t < 3.2, 'time ' + w.t.toFixed(2));
});
t('momentum conserved in disc-ball collision', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, disc(f, 300, 600)); addBody(w, { ...ballBody(f), x: 300, y: 540 });
  w.bodies.forEach(b => { b.k = 0; b.mu = 0; });
  flick(w, 0, -Math.PI / 2, 0.4);
  const p0 = w.bodies[0].m * w.bodies[0].vy;
  for (let i = 0; i < 20; i++) step(w);
  const p1 = w.bodies[0].m * w.bodies[0].vy + w.bodies[1].m * w.bodies[1].vy;
  near(p1, p0, Math.abs(p0) * 0.01, 'momentum');
  ok(w.events.some(e => e.type === 'touch'), 'touch recorded');
  ok(w.bodies[1].vy < w.bodies[0].vy, 'light ball faster than disc');
});
t('wall rebound keeps ball on pitch, energy lost', () => {
  const f = FORMATS[3], w = makeWorld(f);
  addBody(w, { ...ballBody(f), x: 100, y: 400 }); addBody(w, disc(f, 400, 700));
  w.ball.vx = -1500; w.ball.vy = 0; runToRest(w, false); inside(w);
  ok(w.events.some(e => e.type === 'wall'), 'wall event'); ok(w.ball.x > w.ball.r, 'came back');
});
t('goalpost collision deflects', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, { ...ballBody(f), x: w.gx0, y: 200 }); addBody(w, disc(f, 500, 700));
  w.ball.vy = -1600; runToRest(w, false);
  ok(w.events.some(e => e.type === 'post'), 'post hit'); inside(w);
});
t('goal only when the whole ball crosses the line', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, { ...ballBody(f), x: f.W / 2, y: -f.ballR + 1 }); addBody(w, disc(f, 500, 700));
  step(w); ok(w.goal === -1, 'not yet');
  const w2 = makeWorld(f);
  addBody(w2, { ...ballBody(f), x: f.W / 2, y: 60 }); addBody(w2, disc(f, 500, 700));
  w2.ball.vy = -900; runToRest(w2, false);
  ok(w2.goal === 0, 'home goal'); ok(w2.ball.y + w2.ball.r <= 0.01 || w2.events.find(e => e.type === 'goal'), 'crossed');
});
t('ball can stop on the line without a goal', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, { ...ballBody(f), x: f.W / 2, y: 30 }); addBody(w, disc(f, 500, 700));
  w.ball.vy = -speedFor(28, w.ball.k, w.ball.mu); runToRest(w, false);
  ok(w.goal === -1 && w.ball.y + w.ball.r >= 0, 'stopped on line y=' + w.ball.y.toFixed(1));
});
t('discs cannot enter the goal', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, disc(f, f.W / 2, 200)); addBody(w, { ...ballBody(f), x: 40, y: 600 });
  flick(w, 0, -Math.PI / 2, 1); runToRest(w, false);
  ok(w.bodies[0].y >= w.bodies[0].r - 0.5, 'disc stayed on pitch');
});
t('no tunnelling at max speed through a disc', () => {
  const f = FORMATS[5], w = makeWorld(f);
  addBody(w, { ...ballBody(f), x: 300, y: 800 }); addBody(w, disc(f, 300, 500));
  w.ball.vy = -2700; for (let i = 0; i < 60; i++) step(w);
  ok(w.events.some(e => e.type === 'touch'), 'collision happened'); ok(w.bodies[1].vy < 0, 'disc pushed');
});
t('deterministic: same flick, same result', () => {
  const a = createMatch({ size: 5 }), b = createMatch({ size: 5 });
  doFlick(a, 4, -1.3, 0.9, 0); doFlick(b, 4, -1.3, 0.9, 0); play(a); play(b);
  a.w.bodies.forEach((x, i) => { ok(x.x === b.w.bodies[i].x && x.y === b.w.bodies[i].y, 'pos ' + i); });
});
t('random chaos: 300 flicks never overlap or escape', () => {
  const R = rng(7);
  for (const size of [3, 5]) {
    const s = createMatch({ size, length: 'f20', controllers: ['human', 'human'] });
    for (let i = 0; i < 150; i++) {
      if (s.over) break;
      const mine = s.w.bodies.filter(b => b.team === s.turn);
      doFlick(s, mine[Math.floor(R() * mine.length)].id, R() * 6.283, R(), 0);
      let n = 0; while (!simStep(s)) n++;
      if (s.w.goal < 0) { noOverlap(s.w); inside(s.w); }
      resolve(s);
    }
  }
});
t('spin curls the ball but within limits', () => {
  const f = FORMATS[5];
  const run = spin => { const w = makeWorld(f); addBody(w, disc(f, 310, 800)); addBody(w, { ...ballBody(f), x: 310, y: 740 }); flick(w, 0, -Math.PI / 2, 0.8, spin); runToRest(w, false); return w.ball.x; };
  const x0 = run(0), xl = run(-1), xr = run(1);
  near(x0, 310, 0.5, 'straight'); ok(xr > x0 + 10 && xl < x0 - 10, `curl ${xl.toFixed(0)} ${xr.toFixed(0)}`); ok(Math.abs(xr - x0) < 160, 'limited');
});

console.log('Rules and turns');
t('turns alternate and opponents cannot be flicked', () => {
  const s = createMatch({ size: 3, controllers: ['human', 'human'] });
  const away = s.w.bodies.find(b => b.team === 1).id;
  ok(!doFlick(s, away, 0, 1), 'opponent refused');
  const home = s.w.bodies.find(b => b.team === 0 && b.role === 'GK').id;
  ok(doFlick(s, home, -Math.PI / 2, 0.1), 'own flick'); ok(!doFlick(s, home, 0, 1), 'no flick while moving');
  play(s); ok(s.turn === 1, 'turn passed');
});
t('goal: score, reset, conceding team kicks off', () => {
  const s = createMatch({ size: 5, controllers: ['human', 'human'] });
  const w = s.w; w.ball.x = w.W / 2; w.ball.y = 40; w.bodies.filter(b => b.team === 1).forEach((b, i) => { b.x = 40; b.y = 150 + i * 80; });
  const st = s.w.bodies.find(b => b.team === 0 && b.role === 'STR'); st.x = w.W / 2; st.y = 40 + st.r + w.ball.r + 2;
  doFlick(s, st.id, -Math.PI / 2, 0.4); play(s);
  ok(s.score[0] === 1, 'scored'); ok(s.turn === 1 && s.kick === 1, 'away kicks off');
  near(s.w.ball.x, s.w.W / 2, 0.01); near(s.w.ball.y, s.w.H / 2, 0.01);
  ok(s.stats[0].shots === 1 && s.stats[0].onTarget === 1, 'shot on target counted');
});
t('own goal credited to the opponent', () => {
  const s = createMatch({ size: 5, controllers: ['human', 'human'] });
  const w = s.w; w.ball.x = w.W / 2; w.ball.y = w.H - 40;
  const p = w.bodies.find(b => b.team === 0 && b.role === 'DEF'); p.x = w.W / 2; p.y = w.H - 40 - p.r - w.ball.r - 2;
  const gk = w.bodies.find(b => b.team === 0 && b.role === 'GK'); gk.x = 40;
  doFlick(s, p.id, Math.PI / 2, 0.4); play(s);
  ok(s.score[1] === 1 && s.stats[0].ownGoals === 1, 'own goal');
});
t('first to 3 ends the match', () => {
  const s = createMatch({ size: 3, length: 'ft3', controllers: ['human', 'human'] });
  s.score = [2, 0];
  const w = s.w; w.ball.x = w.W / 2; w.ball.y = 40; w.bodies.filter(b => b.team === 1).forEach((b, i) => { b.x = 40; b.y = 150 + i * 80; });
  const st = w.bodies.find(b => b.team === 0 && b.role === 'STR'); st.x = w.W / 2; st.y = 40 + st.r + w.ball.r + 2;
  doFlick(s, st.id, -Math.PI / 2, 0.4); play(s);
  ok(s.over && s.result.winner === 0, 'won');
});
t('flick limit ends with most goals (draw allowed)', () => {
  const s = createMatch({ size: 3, length: 'f20', controllers: ['human', 'human'] });
  for (let i = 0; i < 20 && !s.over; i++) forfeit(s);
  ok(s.over && s.result.winner === -1, 'draw at limit');
});
t('timeout forfeits the turn', () => {
  const s = createMatch({ size: 3, controllers: ['human', 'human'] });
  forfeit(s); ok(s.turn === 1 && s.stats[0].forfeits === 1, 'forfeit');
});
t('tactical: successful pass earns one bonus flick per sequence', () => {
  const s = createMatch({ size: 5, rules: 'tactical', controllers: ['human', 'human'] });
  const w = s.w;
  const a = w.bodies.find(b => b.team === 0 && b.n === 8), m = w.bodies.find(b => b.team === 0 && b.n === 9);
  w.ball.x = 300; w.ball.y = 700; a.x = 300; a.y = 700 + a.r + w.ball.r + 1; m.x = 300; m.y = 560;
  doFlick(s, a.id, -Math.PI / 2, 0.42); const out = play(s);
  ok(out.pass, 'pass detected'); ok(s.turn === 0 && s.stats[0].bonus === 1, 'bonus flick');
  // second pass in the same sequence: no further bonus
  const w2 = s.w, b2 = w2.bodies.find(b => b.team === 0 && b.n === 4);
  w2.ball.x = 200; w2.ball.y = 800; b2.x = 200; b2.y = 800 + b2.r + w2.ball.r + 1; a.x = 200; a.y = 660;
  doFlick(s, b2.id, -Math.PI / 2, 0.42); play(s);
  ok(s.turn === 1, 'no second bonus');
});
t('arcade: no bonus flicks', () => {
  const s = createMatch({ size: 5, rules: 'arcade', controllers: ['human', 'human'] });
  const w = s.w, a = w.bodies.find(b => b.team === 0 && b.n === 8), m = w.bodies.find(b => b.team === 0 && b.n === 9);
  w.ball.x = 300; w.ball.y = 700; a.x = 300; a.y = 700 + a.r + w.ball.r + 1; m.x = 300; m.y = 560;
  doFlick(s, a.id, -Math.PI / 2, 0.42); play(s); ok(s.turn === 1, 'turn passed');
});
t('box limit moves the extra outfield piece out', () => {
  const s = createMatch({ size: 5, controllers: ['human', 'human'] });
  const w = s.w, f = s.fmt, defs = w.bodies.filter(b => b.team === 0 && b.role === 'DEF');
  defs[0].x = f.W / 2 - 60; defs[0].y = f.H - 40; defs[1].x = f.W / 2 + 60; defs[1].y = f.H - 40;
  const gk = w.bodies.find(b => b.team === 0 && b.role === 'GK');
  doFlick(s, gk.id, -Math.PI / 2, 0.05); play(s);
  ok(w.bodies.filter(b => b.team === 0 && b.role !== 'GK' && inBox(s, b)).length === 1, 'one left'); noOverlap(w);
});
t('save and resume restores the match', () => {
  const s = createMatch({ size: 5 }); doFlick(s, 4, -1.2, 0.8); play(s);
  const d = JSON.parse(JSON.stringify(serialize(s))), r = deserialize(d);
  ok(r.turn === s.turn && r.flicksUsed === s.flicksUsed, 'state');
  r.w.bodies.forEach((b, i) => near(b.x, s.w.bodies[i].x, 1e-9));
});

console.log('AI');
for (let L = 0; L < 5; L++) t(`${LEVELS[L].name}: legal move, time`, () => {
  const s = createMatch({ size: 5, rules: 'tactical' }); s.turn = 1;
  const t0 = Date.now(), m = chooseSync(s, L, 3), ms = Date.now() - t0;
  ok(s.w.bodies[m.id].team === 1, 'own piece'); ok(m.power > 0 && m.power <= 1, 'power');
  console.log(`       ${LEVELS[L].name}: ${m.considered} sims, ${ms} ms, ${m.tag}`);
  ok(ms < 6000, 'too slow');
});
t('Professional finds an open goal', () => {
  let goals = 0;
  for (let k = 0; k < 6; k++) {
    const s = createMatch({ size: 5, controllers: ['ai', 'ai'] });
    const w = s.w;
    w.bodies.filter(b => b.team === 1).forEach((b, i) => { b.x = i % 2 ? w.W - 40 : 40; b.y = 60 + i * 75; });
    w.ball.x = 200 + k * 30; w.ball.y = 420;
    const m = chooseSync(s, 2, k + 1); doFlick(s, m.id, m.angle, m.power); play(s);
    if (s.score[0]) goals++;
  }
  ok(goals >= 4, 'goals ' + goals + '/6');
});


console.log('Golden goal and knockouts');
t('knockout draw goes to golden goal, then penalties', () => {
  const s = createMatch({ size: 5, length: 'f20', knockout: true });
  s.flicksUsed = 20; s.score = [1, 1];
  forfeit(s);                                // the turn that ends normal time
  ok(!s.over && s.golden, 'golden goal started');
  ok(s.len.flicks === 21 + GOLDEN_FLICKS, 'golden flicks ' + s.len.flicks);
  s.flicksUsed = s.len.flicks - 1; forfeit(s);
  ok(s.over && s.result.pens && s.result.winner === -1, 'penalties needed');
});
t('league draw stays a draw', () => {
  const s = createMatch({ size: 3, length: 'f20' }); s.flicksUsed = 20; forfeit(s);
  ok(s.over && s.result.winner === -1 && !s.result.pens, 'draw');
});
t('serialize keeps golden goal', () => {
  const s = createMatch({ size: 5, length: 'f20', knockout: true }); s.flicksUsed = 20; forfeit(s);
  const d = deserialize(JSON.parse(JSON.stringify(serialize(s))));
  ok(d.golden && d.len.flicks === s.len.flicks, 'restored');
});
t('kick-off layout keeps fmt.kickD from the ball', () => {
  for (const size of [3, 5]) for (const k of [0, 1]) {
    const s = createMatch({ size, first: k }), f = FORMATS[size], b = s.w.ball;
    for (const p of s.w.bodies) if (p.team !== -1 && p.role !== 'GK') ok(Math.hypot(p.x - b.x, p.y - b.y) >= Math.min(...f.kickD) - 1, `${size} ${k} too close`);
    noOverlap(s.w);
  }
});

console.log('Penalties');
t('shootout: best of five ends early once decided', () => {
  const s = PEN.createShootout({ size: 5 });
  const kick = goal => { s.w.goal = goal ? s.shooter : -1; s.w.events = []; PEN.resolveKick(s); };
  kick(true); kick(false); kick(true); kick(false); kick(true); kick(false);   // 3-0 after 3 each
  ok(s.over && s.result.winner === 0 && s.result.score.join() === '3,0', JSON.stringify(s.result));
});
t('shootout: sudden death after 5-5 level', () => {
  const s = PEN.createShootout({ size: 3 });
  const kick = goal => { s.w.goal = goal ? s.shooter : -1; s.w.events = []; PEN.resolveKick(s); };
  for (let i = 0; i < 10; i++) kick(true);
  ok(!s.over, 'still going'); kick(true); kick(false);
  ok(s.over && s.result.winner === 0, 'sudden death');
});
t('keeper dive is clamped to the goal line', () => {
  const s = PEN.createShootout({ size: 5 });
  for (const a of [Math.PI / 2, -Math.PI / 2, 2, -2, 0.3]) { const d = PEN.clampDive(s, a); const off = Math.min(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))), Math.abs(Math.atan2(Math.sin(d - Math.PI), Math.cos(d - Math.PI)))); ok(off <= PEN.KEEPER_CONE + 1e-9, 'angle ' + a); }
});
t('penalties are fair: guessing the side with a measured dive saves, guessing wrong concedes', () => {
  for (const size of [3, 5]) {
    let wrong = 0, right = 0, n = 0;
    for (let k = 0; k < 24; k++) {
      const s = PEN.createShootout({ size, first: k % 2 }), sh = PEN.aiShot(s, 3, 100 + k);
      // a disc moving right of the ball's centre strikes its right side, so the ball goes left (and vice versa)
      const ballLeft = Math.cos(sh.angle) > 0, sideAng = ballLeft ? Math.PI : 0;
      n++;
      if (PEN.trial(s, { angle: Math.PI - sideAng, power: 0.5 }, sh)) wrong++;
      if (PEN.trial(s, { angle: sideAng, power: 0.5 }, sh)) right++;
    }
    console.log(`       ${size}-a-side: right side ${n - right}/${n} saved, wrong side ${n - wrong}/${n} saved`);
    ok(wrong >= n * 0.8, 'wrong-way dive should concede');
    ok(right <= n * 0.3, 'right-way dive should usually save');
  }
});

console.log('Career');
t('career: 10 clubs a division, 18 rounds, promotion after a winning season', () => {
  const c = CAR.newCareer({ size: 5, name: 'FC27', colours: ['#D65B54', '#E8ECEE'], formation: '2-1-1', seed: 7 });
  ok(c.divs.length === 5 && c.divs.every(d => d.length === 10), 'divisions');
  ok(c.fixtures.length === 18 && c.fixtures.every(r => r.length === 5), 'fixtures');
  const seen = new Set(); for (const r of c.fixtures) for (const [h, a] of r) seen.add(h + '-' + a); ok(seen.size === 90, 'double round robin');
  let guard = 0, cupGames = 0;
  while (c.pending && guard++ < 40) { if (c.pending.kind === 'cup') cupGames++; CAR.recordResult(c, 3, 0, c.pending.kind === 'cup' ? { won: true } : {}); }
  ok(c.seasonOver, 'season over'); ok(cupGames === 3, 'cup ties ' + cupGames);
  const sm = CAR.endSeason(c);
  ok(sm.pos === 1 && sm.newDiv === 3, 'promoted ' + JSON.stringify(sm));
  ok(c.trophies.cup.length === 1 && c.divs.every(d => d.length === 10), 'cup and sizes');
  ok(c.season === 2 && c.round === 0 && c.pending, 'new season');
});
t('career: relegation from a losing season', () => {
  const c = CAR.newCareer({ size: 3, name: 'FC27', colours: ['#D65B54', '#E8ECEE'], formation: '1-1', seed: 9 });
  // move the user to League Two first
  const d4 = c.divs[4], d3 = c.divs[3]; d4.splice(d4.indexOf(0), 1, d3[0]); d3[0] = 0; CAR.startSeason(c);
  let g = 0; while (c.pending && g++ < 40) CAR.recordResult(c, 0, 3, c.pending.kind === 'cup' ? { won: false } : {});
  const sm = CAR.endSeason(c); ok(sm.note === 'Relegated' && sm.newDiv === 4, JSON.stringify(sm));
});

console.log('Daily Finish');
t('daily puzzles: deterministic and solvable (3 days x 2 sizes)', () => {
  for (const key of ['2026-12-21', '2026-12-22', '2026-12-23']) for (const size of [3, 5]) {
    const a = DAILY.puzzle(key, size), b = DAILY.puzzle(key, size);
    ok(a && JSON.stringify(a) === JSON.stringify(b), 'deterministic ' + key);
    // replay the stored solution with the real physics
    const w = buildWorld({ size, rules: 'arcade', layout: a.layout }, [], null), pr = DAILY.newProgress();
    for (const c of a.solution) { flick(w, c.id, c.angle, c.power, 0); runToRest(w, true); DAILY.applyFlick(a, pr, w, c.power); if (pr.done) break; }
    ok(pr.done && pr.ok, `${key} ${size} solution fails: ${pr.why}`);
  }
});

console.log('Progress');
t('achievements come from real match facts', () => {
  const P = { ach: {}, totals: {} };
  const s = createMatch({ size: 5 }); s.score = [3, 0]; s.stats[0].goals = 3; s.stats[0].shots = 3; s.result = { winner: 0 };
  s.goalsLog = [{ team: 0 }, { team: 0 }, { team: 0 }];
  const got = PROG.afterMatch(P, s, { mode: 'quick', difficulty: 4, size: 5 });
  for (const id of ['first', 'hat', 'clean', 'giant', 'perfect']) ok(got.includes(id), id);
  ok(PROG.isUnlocked(PROG.DISCS.find(d => d.id === 'split'), P), 'split unlocked');
  ok(!PROG.isUnlocked(PROG.PITCHES.find(d => d.id === 'neon'), { ach: {}, totals: {} }), 'neon locked');
});

console.log('Online referee');
t('referee rejects out-of-turn, foreign pieces, bad numbers and stale moves', () => {
  const room = REF.createRoom({ size: 5, first: 0 });
  const mine = room.s.w.bodies.find(b => b.team === 0 && b.role !== 'GK').id, theirs = room.s.w.bodies.find(b => b.team === 1).id;
  ok(REF.submit(room, 1, { seq: 0, id: theirs, angle: 1, power: 0.5 }).why === 'not your turn');
  ok(REF.submit(room, 0, { seq: 0, id: theirs, angle: 1, power: 0.5 }).why === 'not your piece');
  ok(REF.submit(room, 0, { seq: 0, id: mine, angle: NaN, power: 0.5 }).why === 'bad number');
  ok(REF.submit(room, 0, { seq: 0, id: mine, angle: 1, power: 3 }).why === 'power out of range');
  ok(REF.submit(room, 0, { seq: 5, id: mine, angle: 1, power: 0.5 }).why === 'stale move');
  const r = REF.submit(room, 0, { seq: 0, id: mine, angle: -Math.PI / 2, power: 0.7 });
  ok(r.ok && room.seq === 1 && r.result.turn === 1, 'accepted');
});
t('referee: a replayed log reaches the same state hash', () => {
  const room = REF.createRoom({ size: 3, first: 1 }), R = rng(5);
  for (let i = 0; i < 14 && !room.s.over; i++) {
    const team = room.s.turn, pcs = room.s.w.bodies.filter(b => b.team === team);
    if (i === 6) { REF.timeout(room, team); continue; }
    const p = pcs[Math.floor(R() * pcs.length)];
    const r = REF.submit(room, team, { seq: room.seq, id: p.id, angle: Math.atan2(room.s.w.ball.y - p.y, room.s.w.ball.x - p.x) + (R() - 0.5) * 0.3, power: 0.4 + R() * 0.6 });
    ok(r.ok, r.why);
  }
  const again = REF.replay(room.opts, JSON.parse(JSON.stringify(room.log)));
  ok(REF.stateHash(again) === REF.stateHash(room), 'hash');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
