// Flick XI match engine: teams, formations, turns, rules, statistics. No DOM, so tests and the AI can run it headless.
import { FORMATS, FORMATIONS, DEFAULT_FORMATION, MAT, ATTR, NEUTRAL, MATCH_LENGTHS } from './config.js';
import { makeWorld, addBody, flick, step, snapshot, restore } from './physics.js';

export function newStats() {
  return { goals: 0, ownGoals: 0, shots: 0, onTarget: 0, passes: 0, interceptions: 0, reboundShots: 0, reboundGoals: 0,
    flicks: 0, powerSum: 0, bonus: 0, possTurns: 0, turns: 0, streak: 0, bestStreak: 0, forfeits: 0, gifted: 0 };
}

function pieceBody(opts, fmt, p, t, x, y) {
  const a = opts.rules === 'tactical' ? ATTR[p.role] : NEUTRAL;
  return { x, y, r: fmt.discR * a.r, m: MAT.disc.m * a.m, k: MAT.disc.k * a.k, mu: MAT.disc.mu * a.mu,
    team: t, role: p.role, n: p.n, vmax: fmt.maxV * a.v, curve: a.curve };
}

// kick: team kicking off (null for no kick-off layout). opts.layout places everything explicitly (Daily Finish, penalties).
export function buildWorld(opts, formations, kick = null) {
  const fmt = FORMATS[opts.size];
  const w = makeWorld(fmt);
  if (opts.layout) {
    for (const p of opts.layout.pieces) addBody(w, pieceBody(opts, fmt, p, p.team, p.x * fmt.W, p.y * fmt.H));
    const [bx, by] = opts.layout.ball;
    addBody(w, { x: bx * fmt.W, y: by * fmt.H, r: fmt.ballR, m: MAT.ball.m, k: MAT.ball.k, mu: MAT.ball.mu, team: -1 });
    return w;
  }
  for (let t = 0; t < 2; t++) {
    const key = formations[t] || DEFAULT_FORMATION[opts.size];
    let pieces = FORMATIONS[opts.size][key].p;
    if (opts.custom && opts.custom[t]) pieces = opts.custom[t];
    for (const p of pieces) {
      const fx = t === 0 ? p.x : 1 - p.x, fy = t === 0 ? p.y : 1 - p.y;
      addBody(w, pieceBody(opts, fmt, p, t, fx * fmt.W, fy * fmt.H));
    }
  }
  addBody(w, { x: fmt.W / 2, y: fmt.H / 2, r: fmt.ballR, m: MAT.ball.m, k: MAT.ball.k, mu: MAT.ball.mu, team: -1 });
  if (kick != null && !opts.custom) kickoffLayout(w, fmt, kick);
  return w;
}

// Kick-off fairness: each side's outfield pieces start at least a set distance from the ball (fmt.kickD:
// [kicking team, receiving team]), tuned per format by simulation so the kicking-off side scores the next goal
// about half the time.
function kickoffLayout(w, fmt, kick) {
  const ball = w.ball;
  for (const p of w.bodies) {
    if (p.team === -1 || p.role === 'GK') continue;
    const D = fmt.kickD[p.team === kick ? 0 : 1];
    let dx = p.x - ball.x, dy = p.y - ball.y, d = Math.hypot(dx, dy);
    if (d >= D) continue;
    if (d < 1) { dx = 0; dy = p.team === 0 ? 1 : -1; d = 1; }
    let nx = ball.x + dx / d * D, ny = ball.y + dy / d * D;
    const lim = p.team === 0 ? fmt.H / 2 + p.r + 2 : fmt.H / 2 - p.r - 2;
    if ((p.team === 0 && ny < lim) || (p.team === 1 && ny > lim)) {
      const yy = lim - ball.y, xx = Math.sqrt(Math.max(0, D * D - yy * yy));
      ny = lim; nx = ball.x + (dx >= 0 ? xx : -xx);
    }
    p.x = Math.max(p.r, Math.min(fmt.W - p.r, nx)); p.y = ny;
  }
  for (const p of w.bodies) if (p.team !== -1) {
    for (let i = 0; i < 30 && w.bodies.some(b => b !== p && Math.hypot(b.x - p.x, b.y - p.y) < b.r + p.r + 1); i++) {
      p.x = Math.max(p.r, Math.min(fmt.W - p.r, p.x + (p.x < fmt.W / 2 ? -1 : 1) * p.r * 0.5));
    }
  }
}

export function createMatch(opts) {
  const o = { size: 5, rules: 'arcade', length: 'ft3', mode: 'quick', controllers: ['human', 'ai'], difficulty: 2,
    names: ['FC27', 'Opponent'], colours: ['#D65B54', '#6EA6DB'], first: 0, ...opts };
  o.formations = o.formations || [DEFAULT_FORMATION[o.size], DEFAULT_FORMATION[o.size]];
  const len = MATCH_LENGTHS[o.length] || MATCH_LENGTHS.ft3;
  const s = {
    opts: o, len, fmt: FORMATS[o.size], w: buildWorld(o, o.formations, o.mode === 'training' ? null : o.first),
    score: [0, 0], turn: o.first, kick: o.first, flicksUsed: 0, turnFlicks: 1,
    bonusNext: [0, 0], seqBonusUsed: false, phase: 'aim', stats: [newStats(), newStats()],
    log: [], clock: 0, over: false, result: null, msg: '', lastOut: null, goalsLog: [],
  };
  return s;
}

export const isTraining = s => s.opts.mode === 'training';

// Pull-to-power curve: midfielders (tactical) get finer control at low power.
export function effectivePower(body, power) { return Math.pow(Math.max(0, Math.min(1, power)), body.curve || 1); }

export function canFlick(s, id) {
  const b = s.w.bodies[id];
  return !s.over && s.phase === 'aim' && b && b.team === s.turn;
}

export function doFlick(s, id, angle, power, spin = 0) {
  if (!canFlick(s, id)) return false;
  const b = s.w.bodies[id];
  const p = effectivePower(b, power);
  if (s.opts.rules !== 'tactical') spin = 0;
  s.prePos = snapshot(s.w);
  flick(s.w, id, angle, p, spin);
  s.phase = 'sim';
  const st = s.stats[s.turn];
  st.flicks++; st.powerSum += power;
  if (!isTraining(s)) s.flicksUsed++;
  s.turnFlicks--;
  s.msg = ''; s.bonusNow = false;
  return true;
}

// Advance the simulation by one fixed step. Returns true when the flick has finished.
export function simStep(s) {
  if (s.phase !== 'sim') return true;
  const moving = step(s.w);
  if (s.w.goal >= 0) {
    s.goalT = s.goalT == null ? s.w.t : s.goalT;
    if (!moving || s.w.t - s.goalT > 0.7) return true;  // let the net ripple briefly, then resolve
    return false;
  }
  return !moving;
}

// What a flick achieved, from the actual simulation events. Shared by the match and the AI.
export function analyseFlick(w, team) {
  const fmt = w.fmt, opp = 1 - team, ev = w.events;
  const touches = ev.filter(e => e.type === 'touch');
  const out = { goal: w.goal, own: w.goal >= 0 && w.goal !== team, touched: false, pass: false, intercept: false,
    shot: false, onTarget: false, rebound: false, power: 0 };
  const ownT = touches.filter(t => t.team === team);
  out.touched = ownT.length > 0;
  const bx = w.ball.x, by = w.ball.y;
  const near = nearestPiece(w, bx, by);
  out.near = near ? near.team : -1;
  const moved = w.ballStart ? Math.hypot(bx - w.ballStart[0], by - w.ballStart[1]) : 0;

  if (touches.length && touches[0].team === team && w.goal < 0) {
    const first = touches[0].id;
    let mate = null;
    for (const t of touches) { if (t.team !== team) break; if (t.id !== first) { mate = t.id; break; } }
    const oppAfter = touches.some(t => t.team === opp);
    if (mate != null && !oppAfter && moved >= 2.5 * fmt.discR && out.near === team) {
      const m = w.bodies[mate];
      if (Math.hypot(m.x - bx, m.y - by) <= m.r + w.ball.r + 2.2 * fmt.discR) out.pass = true;
    }
    const last = touches[touches.length - 1];
    if (last.team === opp && out.near === opp) out.intercept = true;
  }

  // Shots: ball's direction after the team's last touch, projected to the goal line it attacks.
  if (out.touched) {
    const lt = ownT[ownT.length - 1];
    const goalY = team === 0 ? 0 : w.H;
    const proj = (x, y, vx, vy) => {
      if ((goalY === 0 && vy >= 0) || (goalY === w.H && vy <= 0)) return null;
      const t = (goalY - y) / vy; return x + vx * t;
    };
    const dist = Math.abs(goalY - lt.y);
    const xa = proj(lt.x, lt.y, lt.vx, lt.vy);
    if (xa != null && dist <= 0.62 * w.H) {
      const off = Math.abs(xa - w.W / 2);
      if (off <= fmt.goalW) out.shot = true;
      if (off <= fmt.goalW / 2) out.onTarget = true;
    }
    const walls = ev.filter(e => e.type === 'wall' && e.t >= lt.t);
    if (walls.length) {
      const wl = walls[walls.length - 1];
      const xb = proj(wl.x, wl.y, wl.vx, wl.vy);
      const onT = xb != null && Math.abs(xb - w.W / 2) <= fmt.goalW / 2;
      if (onT || w.goal === team) { out.rebound = true; out.shot = true; out.onTarget = true; }
    }
    if (w.goal === team) { out.shot = true; out.onTarget = true; }
  }
  return out;
}

export function nearestPiece(w, x, y) {
  let best = null, bd = Infinity;
  for (const b of w.bodies) {
    if (b.team === -1) continue;
    const d = Math.hypot(b.x - x, b.y - y) - b.r;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

export function resolve(s) {
  const team = s.turn, opp = 1 - team, w = s.w, st = s.stats[team];
  const out = analyseFlick(w, team);
  s.lastOut = out; s.goalT = null;
  const training = isTraining(s);
  if (out.shot) st.shots++;
  if (out.onTarget) st.onTarget++;
  if (out.rebound) st.reboundShots++;
  if (out.pass) st.passes++;
  if (out.intercept) s.stats[opp].interceptions++;
  const notes = [];

  if (out.goal >= 0) {
    const ben = out.goal;
    s.score[ben]++;
    s.stats[ben].goals++;
    if (out.own) { st.ownGoals++; s.stats[ben].gifted++; }
    if (out.rebound && !out.own) st.reboundGoals++;
    s.stats[ben].streak++; s.stats[ben].bestStreak = Math.max(s.stats[ben].bestStreak, s.stats[ben].streak);
    s.stats[1 - ben].streak = 0;
    s.goalsLog.push({ team: ben, own: out.own, flick: s.flicksUsed, rebound: out.rebound });
    s.msg = out.own ? 'Own goal' : out.rebound ? 'Goal: off the cushion' : 'Goal';
    s.lastGoal = ben;
    if (!training && ((s.len.goals && s.score[ben] >= s.len.goals) || s.golden)) { finish(s); return out; }
    if (!training && checkEnd(s) && finish(s)) return out;
    // conceding team kicks off; formations may have changed
    s.turn = training ? 0 : 1 - ben; s.kick = s.turn;
    s.w = buildWorld(s.opts, s.opts.formations, training ? null : s.turn);
    s.turnFlicks = 1; s.seqBonusUsed = false; s.bonusNext = [0, 0];
    s.phase = 'aim';
    return out;
  }

  boxLimit(s, notes);
  if (!training) {
    const near = nearestPiece(w, w.ball.x, w.ball.y);
    if (near) s.stats[near.team].possTurns++;
    s.stats[0].turns++; s.stats[1].turns++;
  }
  if (training) { s.turnFlicks = 1; s.phase = 'aim'; s.msg = notes.join(' · '); return out; }
  if (checkEnd(s) && finish(s)) return out;
  if (s.goldenStart) { s.goldenStart = false; notes.unshift('Golden goal: next goal wins'); }

  const tactical = s.opts.rules === 'tactical';
  if (tactical && out.pass && !s.seqBonusUsed && s.turnFlicks <= 0) {
    s.turnFlicks = 1; s.seqBonusUsed = true; st.bonus++; s.bonusNow = true;
    notes.unshift('Pass and move: bonus flick');
  }
  if (s.turnFlicks > 0) { s.phase = 'aim'; s.msg = notes.join(' · '); return out; }
  if (tactical && out.intercept) { s.bonusNext[opp] = 1; notes.unshift('Interception: counter flick next turn'); }
  passTurn(s);
  s.msg = notes.join(' · ');
  return out;
}

function passTurn(s) {
  const nt = 1 - s.turn;
  s.turn = nt; s.turnFlicks = 1; s.seqBonusUsed = false; s.phase = 'aim';
  if (s.bonusNext[nt]) { s.turnFlicks = 2; s.seqBonusUsed = true; s.bonusNext[nt] = 0; s.stats[nt].bonus++; s.bonusNow = true; }
}

// Turn timer ran out: the turn is lost (counts towards the flick limit so a match can't stall).
export function forfeit(s) {
  if (s.phase !== 'aim' || s.over) return;
  s.stats[s.turn].forfeits++;
  if (!isTraining(s)) s.flicksUsed++;
  s.msg = 'Time up: turn lost';
  if (checkEnd(s) && finish(s)) return;
  passTurn(s);
  s.msg = 'Time up: turn lost';
}

function checkEnd(s) {
  if (s.len.flicks && s.flicksUsed >= s.len.flicks) return true;
  if (s.len.seconds && s.clock >= s.len.seconds) return true;
  return false;
}

// Returns false when a knockout match goes to golden goal instead of ending.
// Golden goal: up to 12 more flicks, next goal wins; still level after that means penalties (result.pens).
export const GOLDEN_FLICKS = 12;
function finish(s) {
  const [a, b] = s.score;
  if (s.opts.knockout && a === b && !s.golden) {
    s.golden = true; s.goldenStart = true;
    s.len = { ...s.len, goals: 0, seconds: 0, flicks: s.flicksUsed + GOLDEN_FLICKS };
    return false;
  }
  s.over = true; s.phase = 'over';
  s.result = { winner: a > b ? 0 : b > a ? 1 : -1, pens: !!s.opts.knockout && a === b };
  return true;
}

// Box limit: only the keeper and one outfield piece may rest in their own goal area.
// Extra pieces are moved to the edge of the area, so parking every piece on the line isn't possible.
export function inBox(s, b) {
  const f = s.fmt, x0 = (f.W - f.boxW) / 2, x1 = x0 + f.boxW;
  if (b.x < x0 || b.x > x1) return false;
  return b.team === 0 ? b.y > f.H - f.boxH : b.y < f.boxH;
}

function boxLimit(s, notes) {
  const f = s.fmt, w = s.w;
  for (let t = 0; t < 2; t++) {
    const inside = w.bodies.filter(b => b.team === t && b.role !== 'GK' && inBox(s, b));
    if (inside.length <= f.boxLimit) continue;
    inside.sort((a, b) => t === 0 ? b.y - a.y : a.y - b.y);   // keep the deepest one(s)
    for (const b of inside.slice(f.boxLimit)) {
      const y = t === 0 ? f.H - f.boxH - b.r - 2 : f.boxH + b.r + 2;
      const spot = freeSpot(w, b, b.x, y);
      b.x = spot[0]; b.y = spot[1];
      notes.push(`Box limit: #${b.n} moved out`);
    }
  }
}

function freeSpot(w, self, x, y) {
  for (let i = 0; i < 40; i++) {
    const dx = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * self.r * 0.7;
    const cx = Math.max(self.r, Math.min(w.W - self.r, x + dx));
    const ok = w.bodies.every(b => b === self || Math.hypot(b.x - cx, b.y - y) >= b.r + self.r + 1);
    if (ok) return [cx, y];
  }
  return [x, y];
}

export function serialize(s) {
  const { opts, score, turn, kick, flicksUsed, turnFlicks, bonusNext, seqBonusUsed, stats, clock, goalsLog, golden, len } = s;
  return { v: 1, opts, score, turn, kick, flicksUsed, turnFlicks, bonusNext, seqBonusUsed, stats, clock, goalsLog, golden, len, pos: snapshot(s.w) };
}
export function deserialize(d) {
  const s = createMatch(d.opts);
  Object.assign(s, { score: d.score, turn: d.turn, kick: d.kick, flicksUsed: d.flicksUsed, turnFlicks: d.turnFlicks,
    bonusNext: d.bonusNext, seqBonusUsed: d.seqBonusUsed, stats: d.stats, clock: d.clock, goalsLog: d.goalsLog || [], golden: !!d.golden });
  if (d.len) s.len = d.len;
  restore(s.w, d.pos);
  return s;
}

export function summary(s, team = 0) {
  const st = s.stats[team], o = s.stats[1 - team];
  const totalPoss = st.possTurns + o.possTurns;
  return {
    flicks: st.flicks, shots: st.shots, onTarget: st.onTarget, passes: st.passes, interceptions: st.interceptions,
    accuracy: st.shots ? Math.round(100 * st.onTarget / st.shots) : 0,
    conversion: st.shots ? Math.round(100 * (st.goals - (st.gifted || 0)) / st.shots) : 0,
    possession: totalPoss ? Math.round(100 * st.possTurns / totalPoss) : 50,
    avgPower: st.flicks ? Math.round(100 * st.powerSum / st.flicks) : 0,
    bonus: st.bonus, ownGoals: st.ownGoals, reboundShots: st.reboundShots, bestStreak: st.bestStreak, goals: st.goals,
  };
}
