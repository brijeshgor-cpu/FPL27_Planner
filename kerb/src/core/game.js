// The game simulation: fixed-timestep, deterministic, no DOM. Rendering, audio and UI read its
// state and drain its events; tests and bots drive it directly.
import { COLS, STEP, HOP_TIME, NEAR_WINDOW, QUEUE_MAX, DIR } from './config.js';
import { World } from './world.js';
import { Camera } from './camera.js';
import { Scoring } from './scoring.js';
import { params } from './difficulty.js';
import { modeConfig } from './modes.js';
import { VEH } from './biomes.js';
import { dangerAt, sweptHit, supportAt, drift, snap, colOf } from './collision.js';
import { iceSlide } from './pathfind.js';

export const CAUSES = {
  vehicle: 'Hit by a vehicle', train: 'Hit by a train', tram: 'Hit by a tram', plane: 'Clipped by an aircraft',
  water: 'Fell into the river', swept: 'Carried off by the river', caught: 'Left behind by the kerb', moves: 'Out of moves',
};

export class Game {
  constructor(o = {}) {
    this.modeId = o.mode || 'classic';
    this.mode = modeConfig(this.modeId, { zenLevel: o.zenLevel });
    this.seed = (o.seed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
    this.dailyKey = o.dailyKey || null;
    this.practice = !!o.practice;
    this.world = new World(this.seed, this.mode);
    this.cam = new Camera(3);
    this.sc = new Scoring();
    this.t = 0; this.playTime = 0;
    this.state = 'ready';
    this.events = []; this.queue = []; this.pending = [];
    this.p = { row: 0, x: 4.5, hop: null, on: null, face: DIR.UP, ghost: 0, lastSafe: { row: 0, x: 4.5 }, bump: 0 };
    this.idle = 0; this.moves = this.mode.moves || 0; this.movesMade = 0;
    this.nmRows = new Set(); this.crossed = new Set();
    this.biomes = new Set(['suburbia']);
    this.cause = null; this.causeDetail = null; this.recoveries = 0;
    this.warn = 0;
    this.world.ensure(45);
  }
  get getRow() { return (i) => this.world.get(i); }
  emit(e) { this.events.push(e); }
  drain() { const e = this.events; this.events = []; return e; }

  input(dir) {
    if (this.state === 'dead' || this.state === 'paused') return false;
    if (this.state === 'ready') { this.state = 'play'; this.emit({ type: 'start' }); }
    if (dir === DIR.STAY) return true;
    if (this.queue.length >= QUEUE_MAX) return false;
    this.queue.push(dir);
    return true;
  }

  // Where the player counts for collisions right now (the departure cell for the first half of a hop).
  occupancy() {
    const P = this.p, h = P.hop;
    if (!h) return { row: P.row, x: P.x };
    const k = (this.t - h.t0) / h.dur;
    return k < 0.5 ? { row: h.fromRow, x: h.fromX } : { row: h.toRow, x: h.toX };
  }
  // Smooth visual position for rendering and the camera.
  visual() {
    const P = this.p, h = P.hop;
    if (!h) return { row: P.row, x: P.x, k: 1, lift: 0 };
    const k = Math.min(1, (this.t - h.t0) / h.dur);
    const e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
    return { row: h.fromRow + (h.toRow - h.fromRow) * e, x: h.fromX + (h.toX - h.fromX) * e, k, lift: Math.sin(Math.PI * k) };
  }

  step(dt = STEP) {
    if (this.state !== 'play' && this.state !== 'ready') return;
    const t0 = this.t;
    this.t += dt;
    const t = this.t, P = this.p, W = this.world;
    const playing = this.state === 'play';
    if (playing) { this.idle += dt; this.playTime += dt; }

    if (P.hop && t >= P.hop.t0 + P.hop.dur) { this.land(); if (this.state === 'dead') return; }
    if (!P.hop && this.queue.length && playing) this.tryMove(this.queue.shift());

    if (!P.hop && P.on) {
      P.x += drift(W.get(P.row), P.on, t0, t);
      if (P.x < 0.02 || P.x > COLS - 0.02) return this.die('swept');
    }
    if (P.ghost > 0) P.ghost -= dt;
    else {
      const oc = this.occupancy(), R = W.get(oc.row);
      const hit = sweptHit(R, oc.x, t0, t);
      if (hit) {
        const sub = R.kind === 'rail' ? R.lane.sub : null;
        return this.die(sub === 'plane' ? 'plane' : sub === 'tram' ? 'tram' : sub ? 'train' : 'vehicle',
          sub ? (sub === 'plane' ? 'aircraft' : sub === 'tram' ? 'tram' : R.lane.freight ? 'freight train' : 'train') : VEH[hit.o.type]?.name);
      }
    }

    // Near misses behind the player: a vehicle passes through the cell just left.
    if (this.pending.length) {
      const oc = this.occupancy();
      this.pending = this.pending.filter((n) => {
        if (t > n.until) return false;
        if (t < n.from || this.nmRows.has(n.row) || oc.row === n.row) return true;
        if (dangerAt(W.get(n.row), n.x, t, 0)) { this.awardNear(n.row, 'behind'); return false; }
        return true;
      });
    }

    const vr = this.visual().row;
    const p = params(Math.max(P.row, this.sc.maxRow), this.mode);
    this.cam.update(dt, vr, p, this.idle, this.mode.zen, playing);
    const room = this.cam.room(P.hop ? Math.max(P.row, P.hop.toRow) : P.row);
    this.warn = !this.mode.zen && playing ? Math.max(0, Math.min(1, (1.6 - room) / 1.6)) : 0;
    if (!this.mode.zen && room < 0) return this.die('caught');

    this.sc.update(dt, this.idle);
    for (const e of this.sc.events) this.emit(e);
    this.sc.events.length = 0;

    if (this.mode.moves && this.moves <= 0 && !P.hop && playing) return this.end('moves');

    W.ensure(P.row + 45);
    W.prune(Math.floor(this.cam.y) - 12);
  }

  tryMove(dir) {
    const P = this.p, W = this.world, R = W.get(P.row);
    let x = P.x;
    if (P.on) x += drift(R, P.on, this.t, this.t + HOP_TIME);
    let tr = P.row, tx = x;
    if (dir === DIR.UP) tr++; else if (dir === DIR.DOWN) tr--; else if (dir === DIR.LEFT) tx--; else if (dir === DIR.RIGHT) tx++;
    const T = W.get(tr);
    const bump = (why) => { P.bump = this.t; P.face = dir; this.emit({ type: 'bump', why }); return false; };
    if (!T || T.wall) return bump('edge');
    if (T.kind !== 'river') {
      if (tx < 0 || tx > COLS) return bump('edge');
      tx = snap(tx);
      if (T.block[colOf(tx)]) return bump('obstacle');
    } else if (tx < 0.1 || tx > COLS - 0.1) return bump('edge');
    const newRow = tr > this.sc.maxRow;
    if (newRow && (R.kind === 'road' || R.kind === 'rail') && !this.nmRows.has(P.row))
      this.pending.push({ row: P.row, x: P.x, from: this.t + HOP_TIME * 0.5, until: this.t + HOP_TIME * 0.5 + NEAR_WINDOW });
    P.hop = { fromRow: P.row, fromX: P.x, toRow: tr, toX: tx, t0: this.t, dur: HOP_TIME, dir, newRow };
    P.on = null; P.face = dir; this.idle = 0;
    if (this.mode.moves) this.moves--;
    this.movesMade++;
    if (dir === DIR.DOWN) this.sc.back(this.t);
    this.emit({ type: 'hop', dir });
    return true;
  }

  land() {
    const P = this.p, h = P.hop, W = this.world;
    P.row = h.toRow; P.x = h.toX; P.hop = null;
    const T = W.get(P.row);
    if (T.kind === 'river') {
      const ob = supportAt(T, P.x, this.t);
      if (!ob && P.ghost <= 0) return this.die('water');
      P.on = ob;
      this.emit({ type: 'landWater', what: ob ? ob.type : null });
    } else P.on = null;
    if (h.newRow) {
      this.sc.reachRow(P.row);
      if (T.kind === 'safe') {
        const g = W.groupEndingBelow(P.row);
        if (g && !this.crossed.has(g.id)) { this.crossed.add(g.id); if (g.difficult) this.sc.crossing(g); else this.emit({ type: 'crossed', group: g }); }
      }
      const b = W.biome(P.row);
      if (!this.biomes.has(b.id)) { this.biomes.add(b.id); this.sc.milestone(b.name); }
      if ((T.kind === 'road' || T.kind === 'rail') && !this.nmRows.has(P.row)) {
        for (let s = this.t - NEAR_WINDOW; s < this.t - HOP_TIME * 0.5; s += 0.025) {
          if (dangerAt(T, P.x, s, 0)) { this.awardNear(P.row, 'ahead'); break; }
        }
      }
    }
    if (T.kind === 'safe') {
      P.lastSafe = { row: P.row, x: P.x };
      if (T.ice && T.ice[colOf(P.x)] && !h.slide) {
        const sl = iceSlide(this.getRow, P.row, P.x, h.dir);
        if (sl) {
          P.hop = { fromRow: P.row, fromX: P.x, toRow: sl.r, toX: sl.x, t0: this.t, dur: HOP_TIME * 1.3, dir: h.dir, newRow: sl.r > this.sc.maxRow, slide: true };
          this.emit({ type: 'slide' });
        }
      }
    }
    this.emit({ type: 'land', kind: T.kind });
  }

  awardNear(row, kind) {
    this.nmRows.add(row);
    this.sc.nearMiss(this.t, kind);
  }

  die(cause, detail) {
    if (this.mode.zen) {
      const P = this.p;
      this.recoveries++;
      P.hop = null; P.on = null; P.ghost = 1.6; this.queue.length = 0;
      P.row = P.lastSafe.row; P.x = P.lastSafe.x;
      const R = this.world.get(P.row);
      if (!R || R.kind !== 'safe' || R.block[colOf(P.x)]) { P.row = Math.max(0, this.sc.maxRow); while (this.world.get(P.row).kind !== 'safe') P.row--; P.x = 4.5; }
      this.sc.setMomentum(this.sc.m * 0.5);
      this.emit({ type: 'recover', cause });
      return;
    }
    this.cause = cause; this.causeDetail = detail || null;
    this.state = 'dead';
    this.emit({ type: 'death', cause, detail });
  }
  end(cause) { this.cause = cause; this.state = 'dead'; this.emit({ type: 'death', cause }); }

  pause() { if (this.state === 'play' || this.state === 'ready') { this.prevState = this.state; this.state = 'paused'; } }
  resume() { if (this.state === 'paused') this.state = this.prevState || 'play'; }

  causeText() {
    if (this.cause === 'vehicle' && this.causeDetail) return 'Hit by a ' + this.causeDetail;
    if (this.cause === 'train' && this.causeDetail) return 'Hit by a ' + this.causeDetail;
    return CAUSES[this.cause] || '—';
  }
  summary() {
    const s = this.sc;
    return {
      mode: this.modeId, seed: this.seed, daily: this.dailyKey, practice: this.practice,
      score: Math.floor(s.score), dist: s.maxRow, near: s.near, bestMult: s.bestMult, bestTier: s.bestTier,
      bestStreak: s.bestStreak, crossings: s.crossings, time: Math.round(this.playTime * 10) / 10,
      cause: this.cause, causeText: this.causeText(), biomes: [...this.biomes], moves: this.movesMade,
      zenLevel: this.mode.zen ? this.mode.zenLevel || 'normal' : null,
    };
  }
  // Run the simulation forward (tests/bots).
  advance(seconds) { const n = Math.round(seconds / STEP); for (let i = 0; i < n && this.state !== 'dead'; i++) this.step(STEP); }
}
