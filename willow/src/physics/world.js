// One delivery's world: ball, bat, pitch, wicket and zones, advanced in fixed ticks.
// Inside a tick the earliest impact is found, resolved, and the rest of the tick continues from there.
import { Bat } from './bat.js';
import { Wicket } from './wicket.js';
import { sweepBat, sweepSegment, solveImpulse } from './collide.js';
import { crossZone } from './zones.js';
import { RULES } from '../config.js';

const bell = (s, c, w) => Math.exp(-(((s - c) / w) ** 2));

export class World {
  constructor(P, opts = {}) {
    this.P = P; this.dt = 1 / P.hz; this.bat = new Bat(P); this.wicket = new Wicket(P);
    this.field = opts.field; this.zones = opts.zones || []; this.onEvent = opts.onEvent || (() => {});
    this.noBat = !!opts.noBat; // used to look at a delivery before it is bowled
    this.tick = 0; this.ball = null; this.done = null; this.stick = { x: 0, y: 0 };
  }
  setStick(x, y) { this.stick.x = x; this.stick.y = y; }

  // d: a committed delivery { x, y, vx, vy, spin, lift, restitution, friction, seam }
  release(d) {
    const B = this.P.ball;
    this.ball = { m: B.mass, r: B.radius, I: 0.4 * B.mass * B.radius ** 2, x: d.x, y: d.y, vx: d.vx, vy: d.vy, w: d.spin || 0,
      a: 0, lift: d.lift || 0, e: d.restitution ?? this.P.pitch.restitution, mu: d.friction ?? this.P.pitch.friction, seam: d.seam || 0,
      bounces: 0, struck: false, rolling: false, live: true };
    this.time = 0; this.landed = false; this.struckAt = null; this.done = null; this.contact = null; this.contacts = [];
    this.wicket.reset();
  }
  emit(type, data) { this.onEvent({ type, tick: this.tick, ...data }); }

  step() {
    const { P, dt, ball: b, bat } = this;
    if (!this.noBat) { bat.setStick(this.stick.x, this.stick.y); bat.drive(dt, P.gravity); }
    if (b && b.live) {
      this.time += dt; this.airForces(b, dt);
      let left = dt, n = 0;
      while (left > 0 && b.live) {
        const hit = this.firstHit(b, left);
        if (!hit) { b.x += b.vx * left; b.y += b.vy * left; b.a += b.w * left; bat.advance(left); break; }
        if (++n > P.maxImpactsPerStep) { this.jam(); break; }
        b.x += b.vx * hit.t; b.y += b.vy * hit.t; b.a += b.w * hit.t; bat.advance(hit.t); left -= hit.t;
        this.resolve(b, hit);
      }
      this.settle(b, dt);
    } else bat.advance(dt);
    if (!this.noBat) { bat.collideGround(); if (b && b.live) this.separate(b); }
    this.wicket.step(dt, P.gravity);
    if (b && !this.done) this.adjudicate(b);
    this.tick++;
  }

  airForces(b, dt) {
    const B = this.P.ball;
    if (b.rolling) return;
    const v = Math.hypot(b.vx, b.vy), k = B.drag * v;
    const m = B.magnus * b.w + b.lift; // spin curve, plus the seam-position swing committed at release
    const ax = -k * b.vx - m * b.vy, ay = -k * b.vy + m * b.vx - this.P.gravity;
    b.vx += ax * dt; b.vy += ay * dt; b.w *= 1 - B.spinDecay * dt;
  }

  firstHit(b, left) {
    const B = this.P.bat, slop = this.P.slop; let best = null;
    const take = (h, kind, extra) => { if (h && (!best || h.t < best.t)) { best = h; best.kind = kind; best.extra = extra; } };
    if (!b.rolling && b.vy < 0) { const t = Math.max(0, (b.y - b.r) / -b.vy); if (t <= left) take({ t, nx: 0, ny: 1, x: b.x + b.vx * t, y: 0 }, 'ground'); }
    const reach = B.bladeEnd + B.bladeRadius + b.r + (Math.hypot(b.vx - this.bat.vx, b.vy - this.bat.vy) + Math.abs(this.bat.w)) * left;
    if (!this.noBat && Math.hypot(b.x - this.bat.x, b.y - this.bat.y) < reach) {
      take(sweepBat(b, this.bat, B.bladeStart, B.bladeEnd, B.bladeRadius, left, slop), 'blade');
      take(sweepBat(b, this.bat, B.handleTop, B.handleEnd, B.handleRadius, left, slop), 'handle');
    }
    if (Math.abs(b.x - this.P.wicket.x) < 0.6 && b.y < 1.2) this.wicket.sweep(b, left, slop, take);
    if (this.field) take(crossZone(b, this.field, this.zones, left), 'edge');
    return best;
  }

  resolve(b, hit) {
    if (hit.kind === 'edge') return this.leave(b, hit);
    if (hit.kind === 'ground') return this.bounce(b, hit);
    if (hit.kind === 'stump' || hit.kind === 'bail') {
      const j = this.wicket.hit(b, hit);
      return this.emit('wicketHit', { speed: j.speed, x: hit.x, y: hit.y });
    }
    const B = this.P.bat, bat = this.bat, bv = bat.velAt(hit.x, hit.y);
    const vb = { x: b.vx + b.w * b.r * hit.ny, y: b.vy - b.w * b.r * hit.nx };
    const vrel = { x: vb.x - bv.x, y: vb.y - bv.y }, vn = vrel.x * hit.nx + vrel.y * hit.ny;
    const base = hit.kind === 'handle' ? B.handleRestitution : B.restitutionEdge + (B.restitutionPeak - B.restitutionEdge) * bell(hit.s, B.sweetSpot, B.sweetWidth);
    let e = Math.max(0.05, base - B.restitutionSpeedLoss * -vn); if (-vn < 0.3) e = 0;
    const before = 0.5 * b.m * (b.vx ** 2 + b.vy ** 2), eb = bat.energy() + before + 0.5 * b.I * b.w ** 2, inV = [b.vx, b.vy], inW = b.w;
    const j = solveImpulse(b, { m: B.mass, I: B.inertia, x: bat.x, y: bat.y }, hit, vrel, e, B.friction);
    const batW = bat.w;
    this.kick(b, hit, j); bat.impulse(hit.x, hit.y, -j.jx, -j.jy);
    b.rolling = false;
    if (!b.struck) { b.struck = true; this.struckAt = this.time; }
    const middle = hit.kind === 'blade' ? bell(hit.s, B.sweetSpot, B.sweetWidth) : 0;
    const square = Math.min(1, -vn / (Math.hypot(vrel.x, vrel.y) + 1e-9));
    const c = { x: hit.x, y: hit.y, nx: hit.nx, ny: hit.ny, s: hit.s, part: hit.kind, e, jn: j.jn, jt: j.jt, closing: -vn, middle, square,
      batV: [bv.x, bv.y], batW, batA: bat.a, inV, inW, outV: [b.vx, b.vy], outW: b.w, energyIn: before, energyOut: 0.5 * b.m * (b.vx ** 2 + b.vy ** 2),
      sysBefore: eb, sysAfter: bat.energy() + 0.5 * b.m * (b.vx ** 2 + b.vy ** 2) + 0.5 * b.I * b.w ** 2, time: this.time };
    if (-vn > 0.3) { this.contacts.push(c); if (!this.contact || c.jn > this.contact.jn) this.contact = c; this.emit('bat', { contact: c }); }
  }
  kick(b, hit, j) {
    b.vx += j.jx / b.m; b.vy += j.jy / b.m;
    b.w += b.r * (hit.ny * j.jx - hit.nx * j.jy) / b.I; // contact sits at -r*n from the ball's centre
  }

  bounce(b, hit) {
    const G = this.P.pitch;
    // a proud seam tilts the surface the ball meets, once, on its first bounce; the tilt was fixed at release
    if (b.bounces === 0 && b.seam && !b.struck) { hit.nx = Math.sin(b.seam); hit.ny = Math.cos(b.seam); }
    const vrel = { x: b.vx + b.w * b.r * hit.ny, y: b.vy - b.w * b.r * hit.nx }, vn = vrel.x * hit.nx + vrel.y * hit.ny;
    if (vn > -1e-6) { hit.nx = 0; hit.ny = 1; }
    const first = b.bounces === 0 && !b.struck, e = first ? b.e : G.restitution, speed = Math.max(0, -vn);
    const j = solveImpulse(b, null, hit, vrel, speed < G.settleSpeed ? 0 : Math.max(0.1, e - G.restitutionSpeedLoss * speed), first ? b.mu : G.friction);
    this.kick(b, hit, j); b.y = Math.max(b.y, b.r); if (b.vy < 0) b.vy = 0;
    if (b.struck && !this.noBat && !this.done && this.time - this.struckAt > 0.2) this.landed = true;
    if (speed < G.settleSpeed) { b.rolling = true; b.vy = 0; b.y = b.r; } else { b.bounces++; this.emit('bounce', { speed, x: b.x }); }
  }
  settle(b, dt) {
    if (!b.rolling) return;
    if (b.vy > 0.05 || b.y > b.r + 0.01) { b.rolling = false; return; }
    const v = Math.abs(b.vx), d = this.P.pitch.rollingDecel * dt;
    b.vx = v <= d ? 0 : b.vx - Math.sign(b.vx) * d; b.w = -b.vx / b.r; b.vy = 0; b.y = b.r;
  }

  // Bat, ball and turf all touching with nowhere to go: the hands give way instead of the ball being squeezed through.
  jam() { this.bat.vx *= 0.3; this.bat.vy *= 0.3; this.bat.w *= 0.3; }
  // Remove any residual overlap (always sub-millimetre in open play) by moving the bat off the ball when it is pinned.
  separate(b) {
    const B = this.P.bat;
    for (const [s0, s1, r] of [[B.bladeStart, B.bladeEnd, B.bladeRadius], [B.handleTop, B.handleEnd, B.handleRadius]]) {
      const A = this.bat.at(s0), C = this.bat.at(s1), dx = C.x - A.x, dy = C.y - A.y;
      const u = Math.max(0, Math.min(1, ((b.x - A.x) * dx + (b.y - A.y) * dy) / (dx * dx + dy * dy)));
      const nx = b.x - A.x - dx * u, ny = b.y - A.y - dy * u, d = Math.hypot(nx, ny), pen = r + b.r - d;
      if (pen <= 0 || d === 0) continue;
      if (ny < 0 && b.y <= b.r + 0.02) { this.bat.x -= nx / d * pen; this.bat.y -= ny / d * pen; }
      else { b.x += nx / d * pen; b.y = Math.max(b.r, b.y + ny / d * pen); }
    }
  }

  leave(b, hit) {
    b.live = false;
    if (b.struck && hit.extraZone) this.finish(hit.extraZone.type === 'out' ? 'caught' : 'runs', hit.extraZone, hit);
    else this.finish('dot', null, hit);
  }
  finish(result, zone, at) {
    if (this.done) return; // each delivery is resolved once
    this.done = { result, zone, time: this.time, struck: this.ball.struck, x: at?.x ?? this.ball.x, y: at?.y ?? this.ball.y, contact: this.contact };
    this.emit('result', { done: this.done });
  }
  adjudicate(b) {
    if (this.wicket.broken) return this.finish('bowled', null, { x: this.P.wicket.x, y: 0.7 });
    if (!b.live) return;
    if (this.landed) { this.landed = false; if (this.isDead(b)) return this.finish('dot', null, b); }
    const slow = b.rolling && Math.abs(b.vx) < this.P.ball.restSpeed;
    if (slow || this.time > RULES.maxBallTime || (b.struck && this.time - this.struckAt > RULES.maxStruckTime)) this.finish('dot', null, b);
  }
  // Once a struck ball lands, run it on with the same physics. If it would stop short of every zone and the wicket,
  // the ball is dead now, rather than after several seconds of trickling.
  isDead(b) {
    const w = new World(this.P, { field: this.field, zones: this.zones, noBat: true });
    w.release(b); Object.assign(w.ball, b); w.struckAt = 0;
    while (!w.done) w.step();
    return w.done.result === 'dot';
  }
  frame() {
    const b = this.ball;
    return { bat: this.bat.state(), ball: b ? [b.x, b.y, b.a, b.live ? 1 : 0] : null, wicket: this.wicket.state(), stick: [this.stick.x, this.stick.y] };
  }
}
