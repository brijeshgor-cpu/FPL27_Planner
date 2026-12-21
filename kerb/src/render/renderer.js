// Canvas 2D renderer. Reads game state only; never changes it. Top-down view with a slight
// elevation: objects have a top face, a darker front face and a soft shadow.
import { COLS, VIEW_COLS } from '../core/config.js';
import { objX, trainState, lightPhase } from '../core/lanes.js';
import { biomeById, VEH } from '../core/biomes.js';
import { Sprites, blit, drawCharacterInk, INK } from './sprites.js';
import { obstacleShape, vehicleShape, OB_SHADOW, VEH_COL, CAR_COLS } from './shapes.js';

const FREIGHT = ['#D9694F', '#4F94D4', '#F2B94B', '#6CC08A', '#B27FD0'];
const shadeHex = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// Time of day by distance (classic modes): day until row 150, then a 300-row cycle.
export function timeOfDay(row) {
  if (row < 150) return { night: 0, sunset: 0, morning: 0 };
  const p = (row - 150) % 300;
  return {
    sunset: smooth(0, 15, p) * (1 - smooth(30, 45, p)),
    night: smooth(25, 45, p) * (1 - smooth(110, 130, p)),
    morning: smooth(110, 125, p) * (1 - smooth(140, 160, p)),
  };
}

export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d');
    this.dark = document.createElement('canvas'); this.dc = this.dark.getContext('2d');
    this.spr = new Sprites(); this.puffs = [];
    this.fx = []; this.pulses = []; this.flash = 0; this.shake = 0;
    this.settings = { effects: 'full', contrast: false, motion: true };
    this.resize();
  }
  resize() {
    const dpr = this.forceDpr || Math.min(window.devicePixelRatio || 1, 2);
    const W = this.cv.clientWidth || window.innerWidth, H = this.cv.clientHeight || window.innerHeight;
    this.W = W; this.H = H; this.dpr = dpr;
    for (const cv of [this.cv, this.dark]) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    this.T = Math.floor(Math.min(W / 9.6, H / 11.5));
    this.ox = Math.round(W / 2 - (COLS * this.T) / 2);
    this.lw = Math.max(1.5, this.T * 0.05);
    if (this.spr) this.spr.clear();
  }
  sx(x) { return this.ox + x * this.T; }
  sy(r, camY) { return this.H - (r - camY + 1) * this.T; }
  popup(text, x, row, col = '#E9B86D') { this.fx.push({ text, x, row, t0: performance.now(), col }); }
  pulse(x, row, col = '#E9B86D') { this.pulses.push({ x, row, t0: performance.now(), col }); }

  draw(g, now) {
    const c = this.c, T = this.T, W = this.W, H = this.H;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    let camY = g.cam.y;
    let shx = 0;
    if (this.shake > 0 && this.settings.motion) { shx = (Math.random() - 0.5) * this.shake * T * 0.15; this.shake = Math.max(0, this.shake - 0.06); }
    c.save(); c.translate(shx, 0);
    c.fillStyle = '#171C23'; c.fillRect(-20, 0, W + 40, H);
    const t = g.t, rBot = Math.floor(camY) - 1, rTop = Math.ceil(camY + H / T) + 1;
    const W_ = g.world;
    const rows = [];
    for (let r = rBot; r <= rTop; r++) { const R = W_.get(r); if (R) rows.push(R.i === r ? R : { ...R, i: r }); }
    for (const R of rows) this.ground(R, camY, t, W_);
    // Out-of-bounds margin: shade with stripes so it reads without colour.
    c.fillStyle = 'rgba(12,16,22,0.38)';
    c.fillRect(-20, 0, this.sx(0) + 20, H); c.fillRect(this.sx(COLS), 0, W, H);
    for (const R of rows) if (R.kind === 'river') this.platforms(R, camY, t);
    const vis = g.visual();
    const prow = Math.round(vis.row);
    for (let k = rows.length - 1; k >= 0; k--) {
      const R = rows[k];
      this.objects(R, camY, t);
      if (R.i === prow && g.state !== 'menu') this.player(g, vis, camY, now);
    }
    for (const R of rows) this.signals(R, camY, t);
    // Lighting
    const tod = g.mode.night ? { night: 1, sunset: 0, morning: 0 } : timeOfDay(g.sc.maxRow);
    if (this.settings.effects !== 'off' || g.mode.night) this.lighting(g, rows, camY, t, tod, vis);
    if (this.settings.effects !== 'off') this.weather(g.world.weather(g.p.row), now, tod);
    this.effects(g, camY, now, vis);
    c.restore();
  }

  ground(R, camY, t, world) {
    const c = this.c, T = this.T, y = this.sy(R.i, camY), b = biomeById(R.biome), pal = b.pal;
    const x0 = -20, w = this.W + 40;
    const cells = (a, bcol) => { for (let col = -3; col < COLS + 3; col++) { c.fillStyle = (col + R.i) % 2 ? a : bcol; c.fillRect(this.sx(col), y, T + 0.5, T + 0.5); } };
    switch (R.type) {
      case 'wall':
        c.fillStyle = '#5E7F66'; c.fillRect(x0, y, w, T + 1);
        for (let col = -3; col < COLS + 3; col++) { const cx = this.sx(col) + T / 2; c.fillStyle = '#4E6E57'; c.beginPath(); c.arc(cx, y + T * 0.45, T * 0.42, 0, 7); c.fill(); }
        break;
      case 'grass': case 'park': case 'field':
        cells(R.type === 'park' ? pal.park : pal.grass, R.type === 'park' ? shadeHex(pal.park, -0.04) : pal.grass2);
        if (R.type === 'field') { c.fillStyle = 'rgba(120,100,60,0.10)'; for (let k = 0; k < 3; k++) c.fillRect(x0, y + T * (0.15 + k * 0.3), w, T * 0.08); }
        if (R.type === 'park' && R.deco > 0.5) { c.fillStyle = 'rgba(232,229,218,0.35)'; c.fillRect(x0, y + T * 0.42, w, T * 0.16); }
        this.tufts(R, y, R.type === 'field' ? '#7E9E5C' : shadeHex(pal.grass, -0.18));
        break;
      case 'snow':
        cells(pal.grass, pal.grass2);
        this.tufts(R, y, '#B9C8D2', true);
        if (R.ice) for (let col = 0; col < COLS; col++) if (R.ice[col]) {
          const X = this.sx(col);
          c.fillStyle = '#BFE0EE'; c.beginPath(); c.roundRect(X + 2, y + 2, T - 4, T - 4, T * 0.2); c.fill();
          c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2; c.beginPath(); c.moveTo(X + T * 0.25, y + T * 0.7); c.lineTo(X + T * 0.55, y + T * 0.3); c.moveTo(X + T * 0.5, y + T * 0.75); c.lineTo(X + T * 0.75, y + T * 0.45); c.stroke();
        }
        break;
      case 'pave': case 'platform': case 'island': case 'apron': {
        const base = R.type === 'apron' ? pal.pave : R.type === 'island' ? shadeHex(pal.pave, 0.05) : pal.pave;
        c.fillStyle = base; c.fillRect(x0, y, w, T + 1);
        c.strokeStyle = 'rgba(0,0,0,0.07)'; c.lineWidth = 1;
        c.beginPath(); for (let col = -3; col < COLS + 3; col++) { const X = this.sx(col) + 0.5; c.moveTo(X, y); c.lineTo(X, y + T); } c.moveTo(x0, y + T / 2 + 0.5); c.lineTo(x0 + w, y + T / 2 + 0.5); c.stroke();
        if (R.type === 'platform') {
          const up = world.get(R.i + 1), dn = world.get(R.i - 1);
          c.fillStyle = '#E9B86D';
          if (up && up.kind === 'rail') c.fillRect(x0, y + 2, w, T * 0.1);
          if (dn && dn.kind === 'rail') c.fillRect(x0, y + T * 0.88, w, T * 0.1);
        }
        if (R.type === 'apron' && R.deco > 0.6) { c.fillStyle = 'rgba(233,184,109,0.7)'; c.fillRect(x0, y + T * 0.47, w, 3); }
        if (R.type === 'island') { c.fillStyle = 'rgba(232,229,218,0.8)'; for (let col = -3; col < COLS + 3; col += 2) c.fillRect(this.sx(col) + T * 0.2, y + T * 0.44, T * 0.6, T * 0.12); }
        break;
      }
      case 'road': case 'tram': {
        c.fillStyle = pal.road; c.fillRect(x0, y, w, T + 1);
        const up = world.get(R.i + 1), dn = world.get(R.i - 1);
        const roadish = (o) => o && (o.type === 'road' || o.type === 'tram');
        c.fillStyle = '#E8E5DA';
        if (roadish(up) && up.g === R.g) {
          const opp = up.lane && R.lane && up.lane.dir !== R.lane.dir && up.type === 'road' && R.type === 'road';
          if (opp) { c.fillStyle = '#E9B86D'; c.fillRect(x0, y - 2, w, 2); c.fillRect(x0, y + 2, w, 2); }
          else { const off = 0; for (let X = this.sx(-3) + off; X < this.W + 20; X += T) { c.beginPath(); c.roundRect(X + T * 0.15, y - 2, T * 0.45, 4, 2); c.fill(); } }
        } else { c.fillStyle = pal.edge; c.fillRect(x0, y - 1, w, T * 0.1); c.fillStyle = 'rgba(0,0,0,0.18)'; for (let X = this.sx(-3); X < this.W + 20; X += T * 0.5) c.fillRect(X, y - 1, 2, T * 0.1); c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(x0, y + T * 0.09, w, 2); }
        if (!roadish(dn) || dn.g !== R.g) { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x0, y + T * 0.86, w, T * 0.04); c.fillStyle = pal.edge; c.fillRect(x0, y + T * 0.9, w, T * 0.1); c.fillStyle = 'rgba(0,0,0,0.18)'; for (let X = this.sx(-3) + T * 0.25; X < this.W + 20; X += T * 0.5) c.fillRect(X, y + T * 0.9, 2, T * 0.1); }
        if (R.lane && R.lane.light) {
          // zebra crossing at the centre column and stop line on the approach side
          c.fillStyle = 'rgba(232,229,218,0.85)';
          for (let k = 0; k < 3; k++) c.fillRect(this.sx(3.6), y + T * (0.1 + k * 0.3), T * 1.8, T * 0.16);
          const sl = R.lane.dir > 0 ? this.sx(3.35) : this.sx(5.55);
          c.fillRect(sl, y + T * 0.05, T * 0.1, T * 0.9);
        }
        if (R.lane && R.lane.cls === 'bikes') { c.fillStyle = 'rgba(110,170,120,0.25)'; c.fillRect(x0, y + T * 0.08, w, T * 0.84); }
        if (R.type === 'tram') { c.fillStyle = '#7E858C'; c.fillRect(x0, y + T * 0.3, w, 2); c.fillRect(x0, y + T * 0.68, w, 2); this.railWarn(R, y, t); }
        break;
      }
      case 'rail': case 'runway': {
        if (R.type === 'runway') {
          c.fillStyle = '#3A3F45'; c.fillRect(x0, y, w, T + 1);
          c.fillStyle = '#E8E5DA';
          if (R.part === 0) { for (let X = this.sx(-3); X < this.W + 20; X += T * 1.5) c.fillRect(X, y - 2, T * 0.8, 4); c.fillRect(x0, y + T - 3, w, 3); } else c.fillRect(x0, y, w, 3);
        } else {
          c.fillStyle = '#6E6A63'; c.fillRect(x0, y, w, T + 1);
          c.fillStyle = '#5A4A3E'; for (let X = this.sx(-3); X < this.W + 20; X += T / 2.2) c.fillRect(X, y + T * 0.16, T * 0.16, T * 0.68);
          c.fillStyle = '#B9BEC3'; c.fillRect(x0, y + T * 0.28, w, 3); c.fillRect(x0, y + T * 0.68, w, 3);
        }
        this.railWarn(R, y, t);
        break;
      }
      case 'river': {
        c.fillStyle = pal.water; c.fillRect(x0, y, w, T + 1);
        { const up = world.get(R.i + 1), dn = world.get(R.i - 1);
          c.fillStyle = 'rgba(255,255,255,0.55)';
          if (!up || up.kind !== 'river') for (let X = -20 + ((t * 8) % 16) - 16; X < this.W + 20; X += T * 0.32) { c.beginPath(); c.arc(X, y + 1, T * 0.1, 0, Math.PI); c.fill(); }
          c.fillStyle = 'rgba(20,60,90,0.18)'; if (!dn || dn.kind !== 'river') c.fillRect(x0, y + T * 0.9, w, T * 0.1); }
        c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 2;
        const drift = (R.lane.dir || 1) * t * 0.35 * T;
        c.beginPath();
        for (let k = -2; k < this.W / T + 3; k++) {
          const X = ((k * T * 1.7 + drift + R.i * 37) % (this.W + 4 * T)) - 2 * T, Y = y + T * (0.3 + ((k * 7 + R.i) % 3) * 0.2);
          c.moveTo(X, Y); c.quadraticCurveTo(X + T * 0.2, Y - T * 0.08, X + T * 0.4, Y);
        }
        c.stroke();
        break;
      }
      default: cells(pal.grass, pal.grass2);
    }
  }
  // Grass tufts, flowers and snow sparkles at fixed, pseudo-random cells.
  tufts(R, y, col, snow = false) {
    const c = this.c, T = this.T;
    for (let k = -3; k < COLS + 3; k++) {
      const h = (Math.imul(k + 7, 73856093) ^ Math.imul(R.i, 19349663)) >>> 0, v = h % 100;
      if (R.block && k >= 0 && k < COLS && R.block[k]) continue;
      const X = this.sx(k) + T * (0.2 + ((h >> 8) % 60) / 100), Y = y + T * (0.3 + ((h >> 16) % 45) / 100);
      if (v < 22) {
        c.strokeStyle = col; c.lineWidth = Math.max(1.5, T * 0.045); c.lineCap = 'round'; c.beginPath();
        if (snow) { c.moveTo(X - T * 0.05, Y); c.lineTo(X + T * 0.05, Y); c.moveTo(X, Y - T * 0.05); c.lineTo(X, Y + T * 0.05); }
        else { c.moveTo(X - T * 0.08, Y - T * 0.08); c.lineTo(X - T * 0.03, Y + T * 0.04); c.moveTo(X, Y - T * 0.12); c.lineTo(X, Y + T * 0.04); c.moveTo(X + T * 0.08, Y - T * 0.08); c.lineTo(X + T * 0.03, Y + T * 0.04); }
        c.stroke(); c.lineCap = 'butt';
      } else if (v < 27 && !snow) {
        const pc = ['#FFFFFF', '#F5D25C', '#F7B9CC'][h % 3];
        c.fillStyle = pc; for (let p = 0; p < 4; p++) { c.beginPath(); c.arc(X + Math.cos(p * 1.57) * T * 0.045, Y + Math.sin(p * 1.57) * T * 0.045, T * 0.04, 0, 7); c.fill(); }
        c.fillStyle = '#F2A33A'; c.beginPath(); c.arc(X, Y, T * 0.03, 0, 7); c.fill();
      }
    }
  }
  railWarn(R, y, t) {
    const s = trainState(R.lane, t);
    if (!s.warning || s.active) return;
    if (Math.floor(t * 4) % 2) return;
    const c = this.c, T = this.T;
    c.save(); c.beginPath(); c.rect(-20, y, this.W + 40, T); c.clip();
    c.fillStyle = 'rgba(217,83,83,0.30)';
    for (let X = -40; X < this.W + 40; X += T * 0.6) { c.beginPath(); c.moveTo(X, y + T); c.lineTo(X + T * 0.3, y + T); c.lineTo(X + T * 0.6, y); c.lineTo(X + T * 0.3, y); c.fill(); }
    c.restore();
  }

  platforms(R, camY, t) {
    const c = this.c, T = this.T, y = this.sy(R.i, camY), lane = R.lane;
    c.lineWidth = this.lw; c.strokeStyle = INK; c.lineJoin = 'round';
    const bob = this.settings.motion ? Math.sin(t * 2.2 + R.i) * T * 0.02 : 0;
    for (const o of lane.objs) {
      const X = this.sx(objX(lane, o, t)), w = o.len * T;
      if (X > this.W + T || X + w < -T) continue;
      // ripples where it sits in the water
      c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(X + w / 2, y + T * 0.62, w * 0.55, T * 0.32, 0, 0, 7); c.fill();
      if (o.type === 'lily') {
        const cx = X + T / 2, cy = y + T / 2 + bob, r = T * 0.4;
        c.fillStyle = '#5DAF5A'; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, r, 0.35 + o.hue * 6, Math.PI * 2 - 0.25 + o.hue * 6); c.closePath(); c.fill(); c.stroke();
        c.strokeStyle = 'rgba(30,70,30,0.35)'; c.lineWidth = 1.5; c.beginPath();
        for (let k = 0; k < 4; k++) { const a = o.hue * 6 + 1 + k * 1.3; c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * r * 0.75, cy + Math.sin(a) * r * 0.75); }
        c.stroke(); c.lineWidth = this.lw; c.strokeStyle = INK;
        if (o.hue > 0.55) { for (let k = 0; k < 5; k++) { const a = k * 1.256; c.fillStyle = '#F7B9CC'; c.beginPath(); c.arc(cx - T * 0.1 + Math.cos(a) * T * 0.07, cy - T * 0.06 + Math.sin(a) * T * 0.07, T * 0.06, 0, 7); c.fill(); } c.fillStyle = '#F5D25C'; c.beginPath(); c.arc(cx - T * 0.1, cy - T * 0.06, T * 0.045, 0, 7); c.fill(); }
      } else if (o.type === 'boat') {
        const yy = y + bob;
        c.fillStyle = '#F7F6F0'; c.beginPath();
        if (lane.dir > 0) { c.moveTo(X + T * 0.1, yy + T * 0.16); c.lineTo(X + w - T * 0.45, yy + T * 0.16); c.quadraticCurveTo(X + w, yy + T * 0.2, X + w, yy + T / 2); c.quadraticCurveTo(X + w, yy + T * 0.8, X + w - T * 0.45, yy + T * 0.84); c.lineTo(X + T * 0.1, yy + T * 0.84); c.quadraticCurveTo(X, yy + T / 2, X + T * 0.1, yy + T * 0.16); }
        else { c.moveTo(X + w - T * 0.1, yy + T * 0.16); c.lineTo(X + T * 0.45, yy + T * 0.16); c.quadraticCurveTo(X, yy + T * 0.2, X, yy + T / 2); c.quadraticCurveTo(X, yy + T * 0.8, X + T * 0.45, yy + T * 0.84); c.lineTo(X + w - T * 0.1, yy + T * 0.84); c.quadraticCurveTo(X + w, yy + T / 2, X + w - T * 0.1, yy + T * 0.16); }
        c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#E8665A'; c.fillRect(X + T * 0.15, yy + T * 0.7, w - T * 0.5, T * 0.07);
        c.fillStyle = '#4F94D4'; c.beginPath(); c.roundRect(X + w * 0.28, yy + T * 0.3, w * 0.32, T * 0.38, T * 0.08); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.ellipse(X + w * 0.36, yy + T * 0.38, T * 0.06, T * 0.03, -0.5, 0, 7); c.fill();
      } else {
        const yy = y + bob;
        c.fillStyle = '#A0714A'; c.beginPath(); c.roundRect(X + 1, yy + T * 0.16, w - 2, T * 0.66, T * 0.33); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.roundRect(X + T * 0.3, yy + T * 0.24, w - T * 0.6, T * 0.1, T * 0.05); c.fill();
        c.strokeStyle = 'rgba(70,40,20,0.45)'; c.lineWidth = Math.max(1, this.lw * 0.6); c.beginPath();
        c.moveTo(X + T * 0.4, yy + T * 0.5); c.lineTo(X + w * 0.55, yy + T * 0.5); c.moveTo(X + w * 0.35, yy + T * 0.65); c.lineTo(X + w - T * 0.45, yy + T * 0.65); c.stroke();
        c.lineWidth = this.lw; c.strokeStyle = INK;
        const ex = lane.dir > 0 ? X + w - T * 0.2 : X + T * 0.2;
        c.fillStyle = '#E3B985'; c.beginPath(); c.ellipse(ex, yy + T * 0.49, T * 0.17, T * 0.29, 0, 0, 7); c.fill(); c.stroke();
        c.strokeStyle = 'rgba(120,80,40,0.7)'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(ex, yy + T * 0.49, T * 0.08, T * 0.15, 0, 0, 7); c.stroke();
        c.lineWidth = this.lw; c.strokeStyle = INK;
      }
    }
  }

  obstacle(o, X, y) {
    const c = this.c, T = this.T, r = OB_SHADOW[o.kind] ?? 0.34;
    c.fillStyle = 'rgba(20,30,25,0.18)'; c.beginPath(); c.ellipse(X + T * 0.56, y + T * 0.72, T * r, T * r * 0.48, 0, 0, 7); c.fill();
    const sp = this.spr.get(`o|${o.kind}|${T}|${this.dpr}`, T * 1.2, T * 1.5, 3, this.lw, this.dpr, (b) => obstacleShape(b, o.kind, T * 0.1, T * 0.4, T));
    let bob = 0;
    if (o.kind === 'sheep' && this.settings.motion) bob = Math.abs(Math.sin(performance.now() / 380 + o.c)) * -T * 0.04;
    blit(c, sp, X - T * 0.1, y - T * 0.4 + bob);
  }

  vehicle(type, X, y, w, dir, hue, t) {
    const c = this.c, T = this.T;
    const ci = Math.floor(hue * CAR_COLS.length) % CAR_COLS.length;
    const col = VEH_COL[type] || CAR_COLS[ci];
    c.fillStyle = 'rgba(15,20,25,0.25)'; c.beginPath(); c.roundRect(X + T * 0.04, y + T * 0.3, w, T * 0.6, T * 0.25); c.fill();
    const sp = this.spr.get(`v|${type}|${ci}|${dir}|${Math.round(w)}|${T}|${this.dpr}`, w + T * 0.2, T, 3, this.lw, this.dpr, (b) => vehicleShape(b, type, T * 0.1, w, dir, col, hue, T));
    const bob = this.settings.motion ? Math.round(Math.sin(t * 14 + hue * 20) * T * 0.012 * 2) / 2 : 0;
    blit(c, sp, X - T * 0.1, y + bob);
    if (type === 'amb') {
      const on = Math.floor(t * 6) % 2, h = T * 0.64, top = (T - h) / 2 - T * 0.04;
      c.fillStyle = on ? '#4A8BE0' : '#E25A55'; c.beginPath(); c.roundRect(X + w * 0.44, y + top + h * 0.02, w * 0.12, h * 0.22, 3); c.fill();
      c.strokeStyle = INK; c.lineWidth = this.lw * 0.8; c.stroke();
    }
  }

  train(R, X, y, w, t) {
    const c = this.c, T = this.T, lane = R.lane;
    c.lineWidth = this.lw; c.strokeStyle = INK; c.lineJoin = 'round';
    if (lane.sub === 'plane') {
      if (R.part !== 0) return;
      const cy = y; // boundary between the runway's two rows
      const nose = lane.dir > 0 ? X + w : X, tail = lane.dir > 0 ? X : X + w, d = lane.dir;
      c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(X + w / 2 + 6, cy + T * 0.25, w / 2, T * 0.4, 0, 0, 7); c.fill();
      c.fillStyle = '#DADDE0';
      const mid = X + w / 2;
      c.beginPath(); c.moveTo(mid + d * T * 0.4, cy - T * 0.2); c.lineTo(mid - d * T * 0.6, cy - T * 1.05); c.lineTo(mid - d * T * 1.1, cy - T * 1.05); c.lineTo(mid - d * T * 0.4, cy); c.lineTo(mid - d * T * 1.1, cy + T * 1.05); c.lineTo(mid - d * T * 0.6, cy + T * 1.05); c.lineTo(mid + d * T * 0.4, cy + T * 0.2); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(tail + d * T * 0.6, cy); c.lineTo(tail + d * T * 0.1, cy - T * 0.55); c.lineTo(tail - d * T * 0.1, cy - T * 0.55); c.lineTo(tail + d * T * 0.2, cy); c.lineTo(tail - d * T * 0.1, cy + T * 0.55); c.lineTo(tail + d * T * 0.1, cy + T * 0.55); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#F4F4F0'; c.beginPath(); c.roundRect(X, cy - T * 0.3, w, T * 0.6, T * 0.3); c.fill(); c.stroke();
      c.fillStyle = '#E9B86D'; c.fillRect(X + T * 0.4, cy + T * 0.02, w - T * 0.8, T * 0.08);
      c.fillStyle = 'rgba(30,40,52,0.8)'; for (let k = 0; k < 9; k++) c.fillRect(X + T * 0.6 + k * (w - T * 1.4) / 9, cy - T * 0.14, T * 0.12, T * 0.1);
      c.fillStyle = '#2E343B'; c.beginPath(); c.arc(nose - d * T * 0.35, cy - T * 0.08, T * 0.1, 0, 7); c.fill();
      return;
    }
    const h = T * 0.74, top = y + (T - h) / 2 - T * 0.06;
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(X + 4, top + T * 0.12, w, h);
    const carLen = lane.sub === 'tram' ? w : T * 3;
    const n = Math.ceil(w / carLen);
    for (let k = 0; k < n; k++) {
      const cx = X + k * carLen, cw = Math.min(carLen, X + w - cx) - 3;
      let col = lane.sub === 'tram' ? '#8FBF9A' : lane.sub === 'tube' ? '#E6E6E2' : lane.freight ? FREIGHT[(k + (lane.len | 0)) % 5] : '#D8DCDF';
      const isLoco = (lane.dir > 0 ? k === n - 1 : k === 0) && lane.sub !== 'tram';
      if (isLoco && lane.freight) col = '#3E4A55';
      c.fillStyle = shadeHex(col.startsWith('#') ? col : '#D8DCDF', -0.25); c.beginPath(); c.roundRect(cx, top + T * 0.08, cw, h, T * 0.2); c.fill(); c.stroke();
      c.fillStyle = col; c.beginPath(); c.roundRect(cx, top, cw, h, T * 0.2); c.fill(); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.3)'; c.beginPath(); c.roundRect(cx + T * 0.15, top + h * 0.08, cw - T * 0.3, h * 0.1, h * 0.05); c.fill();
      if (lane.sub === 'tube') { c.fillStyle = '#C9463D'; c.fillRect(cx, top + h * 0.62, cw, h * 0.14); c.fillStyle = '#3D5A8C'; c.fillRect(cx, top + h * 0.78, cw, h * 0.08); }
      else if (!lane.freight) { c.fillStyle = '#E9B86D'; c.fillRect(cx, top + h * 0.66, cw, h * 0.1); }
      if (!lane.freight || isLoco) { c.fillStyle = 'rgba(30,40,52,0.75)'; for (let wx = cx + T * 0.2; wx < cx + cw - T * 0.3; wx += T * 0.45) c.fillRect(wx, top + h * 0.2, T * 0.28, h * 0.3); }
      else { c.fillStyle = 'rgba(0,0,0,0.1)'; for (let wx = cx + T * 0.3; wx < cx + cw; wx += T * 0.3) c.fillRect(wx, top, 2, h); }
      if (lane.sub === 'tram') { c.strokeStyle = '#4A5058'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + cw * 0.4, top); c.lineTo(cx + cw * 0.5, top - T * 0.25); c.lineTo(cx + cw * 0.6, top); c.stroke(); }
    }
    const front = lane.dir > 0 ? X + w : X;
    c.fillStyle = '#FFF1C4'; c.fillRect(lane.dir > 0 ? front - 5 : front + 1, top + h * 0.2, 4, h * 0.2); c.fillRect(lane.dir > 0 ? front - 5 : front + 1, top + h * 0.6, 4, h * 0.2);
  }

  objects(R, camY, t) {
    const T = this.T, y = this.sy(R.i, camY);
    if (R.obst) for (const o of R.obst) this.obstacle(o, this.sx(o.c), y);
    if (R.kind === 'road') {
      for (const o of R.lane.objs) {
        const x = objX(R.lane, o, t), X = this.sx(x);
        if (X > this.W + T * 3 || X + o.len * T < -T * 3) continue;
        this.vehicle(o.type, X, y, o.len * T, R.lane.dir, o.hue, t);
      }
    } else if (R.kind === 'rail') {
      const s = trainState(R.lane, t);
      if (s.active) this.train(R, this.sx(s.x), y, s.len * T, t);
    }
  }

  signals(R, camY, t) {
    const c = this.c, T = this.T, y = this.sy(R.i, camY);
    if (R.kind === 'road' && R.lane.light) {
      const { ph } = lightPhase(R.lane.light, t);
      const X = R.lane.dir > 0 ? this.sx(-0.75) : this.sx(COLS + 0.25);
      c.fillStyle = '#23272C'; c.beginPath(); c.roundRect(X, y + T * 0.12, T * 0.5, T * 0.76, 5); c.fill();
      const stop = ph === 'stop' || ph === 'amber';
      // stop = square lamp at top, go = round lamp at bottom: shape as well as colour
      c.fillStyle = ph === 'stop' ? '#E25A55' : ph === 'amber' ? (Math.floor(t * 5) % 2 ? '#E9B86D' : '#4a3b25') : '#3a2626';
      c.fillRect(X + T * 0.13, y + T * 0.2, T * 0.24, T * 0.24);
      c.fillStyle = !stop ? '#6FD08C' : '#1f3326'; c.beginPath(); c.arc(X + T * 0.25, y + T * 0.68, T * 0.13, 0, 7); c.fill();
    }
    if (R.kind === 'rail' && (R.type !== 'runway' || R.part === 0)) {
      const s = trainState(R.lane, t);
      for (const X of [this.sx(-0.8), this.sx(COLS + 0.2)]) {
        const yy = R.type === 'runway' ? y - T * 0.4 : y + T * 0.1;
        c.fillStyle = '#23272C'; c.beginPath(); c.roundRect(X, yy, T * 0.6, T * 0.34, 5); c.fill();
        const a = s.warning && Math.floor(t * 4) % 2, b = s.warning && !a;
        c.fillStyle = a ? '#FF6A62' : '#3a2626'; c.beginPath(); c.arc(X + T * 0.16, yy + T * 0.17, T * 0.1, 0, 7); c.fill();
        c.fillStyle = b ? '#FF6A62' : '#3a2626'; c.beginPath(); c.arc(X + T * 0.44, yy + T * 0.17, T * 0.1, 0, 7); c.fill();
        if (s.warning && !s.active) { c.fillStyle = '#F4F4F0'; c.font = `700 ${Math.round(T * 0.38)}px system-ui`; c.textAlign = 'center'; c.fillText('!', X + T * 0.3, yy + T * 0.75); }
      }
    }
  }

  player(g, vis, camY, now) {
    const c = this.c, T = this.T;
    const P = g.p;
    const cx = this.sx(vis.x), base = this.sy(vis.row, camY) + T * 0.8;
    const lift = vis.lift * T * 0.36;
    let sq = 1;
    if (this.settings.motion) {
      if (P.hop) sq = vis.k < 0.15 ? 0.82 : 1 + 0.2 * vis.lift; // crouch, then stretch in the air
      else {
        const since = g.t - (g.lastLand || -9);
        sq = since < 0.06 ? 0.74 : since < 0.14 ? 1.08 : 1 + Math.sin(now / 260) * 0.025; // land squash, rebound, breathe
      }
    }
    c.fillStyle = 'rgba(15,25,20,0.25)'; c.beginPath(); c.ellipse(cx, base, T * 0.28 * (1 - vis.lift * 0.3), T * 0.1 * (1 - vis.lift * 0.3), 0, 0, 7); c.fill();
    let bx = 0;
    if (now - P.bumpAt < 140 && this.settings.motion) bx = Math.sin((now - P.bumpAt) / 140 * Math.PI) * T * 0.1 * (P.face === 3 ? -1 : P.face === 4 ? 1 : 0);
    const dead = g.state === 'dead';
    const alpha = P.ghost > 0 ? (Math.floor(now / 90) % 2 ? 0.35 : 0.85) : 1;
    const id = g.char || 'fox';
    if (dead && g.cause !== 'moves' && g.cause !== 'caught') {
      if (g.cause === 'water' || g.cause === 'swept') {
        const k = Math.min(1, (now - g.deadAt) / 450);
        c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 3 * (1 - k) + 1;
        for (const r of [0.2, 0.42]) { c.beginPath(); c.ellipse(cx, base - T * 0.2, T * (r + k * 0.3), T * (r * 0.4 + k * 0.12), 0, 0, 7); c.stroke(); }
        if (k < 0.6) drawCharacterInk(c, id, cx, base - T * 0.2 + k * T * 0.5, T * 0.7, P.face, 1, 1 - k / 0.6, this.dpr);
        return;
      }
      drawCharacterInk(c, id, cx, base, T * 0.7, P.face, 0.4, 1, this.dpr); // flattened
      return;
    }
    drawCharacterInk(c, id, cx + bx, base - lift, T * 0.7, P.face, sq, alpha, this.dpr);
  }
  puff(x, row, n = 4) { if (this.settings.motion && this.settings.effects !== 'off') for (let k = 0; k < n; k++) this.puffs.push({ x, row, a: (k / n) * Math.PI + Math.PI * 0.05, t0: performance.now() }); }
  burst(x, row) { this.bursts = this.bursts || []; this.bursts.push({ x, row, t0: performance.now() }); }

  lighting(g, rows, camY, t, tod, vis) {
    const dark = Math.max(tod.night, 0);
    const c = this.c, W = this.W, H = this.H, T = this.T;
    if (tod.sunset > 0.01) { c.fillStyle = `rgba(233,140,80,${0.16 * tod.sunset})`; c.fillRect(-20, 0, W + 40, H); }
    if (tod.morning > 0.01) { c.fillStyle = `rgba(150,190,230,${0.12 * tod.morning})`; c.fillRect(-20, 0, W + 40, H); }
    if (dark < 0.02) return;
    const d = this.dc;
    d.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    d.globalCompositeOperation = 'source-over';
    d.clearRect(0, 0, W, H);
    const a = (this.settings.contrast ? 0.45 : 0.68) * dark;
    d.fillStyle = `rgba(6,10,22,${a})`; d.fillRect(0, 0, W, H);
    d.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, k = 1) => { const gr = d.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(0,0,0,${k})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = gr; d.beginPath(); d.arc(x, y, r, 0, 7); d.fill(); };
    hole(this.sx(vis.x), this.sy(vis.row, camY) + T * 0.5, T * 2.1, 0.95);
    const lights = [];
    for (const R of rows) {
      const y = this.sy(R.i, camY) + T / 2;
      if (R.kind === 'safe' && (R.i % 4 === 0)) { hole(this.sx(-0.3), y, T * 1.9, 0.6); hole(this.sx(COLS + 0.3), y, T * 1.9, 0.6); lights.push([this.sx(-0.3), y - T * 0.3]); lights.push([this.sx(COLS + 0.3), y - T * 0.3]); }
      if (R.kind === 'road') for (const o of R.lane.objs) {
        const X = this.sx(objX(R.lane, o, t)), w = o.len * T, f = R.lane.dir > 0 ? X + w : X;
        if (X > W + 3 * T || X + w < -3 * T) continue;
        d.fillStyle = 'rgba(0,0,0,0.75)';
        d.beginPath(); d.moveTo(f, y - T * 0.2); d.lineTo(f + R.lane.dir * T * 2.6, y - T * 0.6); d.lineTo(f + R.lane.dir * T * 2.6, y + T * 0.6); d.lineTo(f, y + T * 0.2); d.fill();
        hole(X + w / 2, y, T * 0.9, 0.6);
      }
      if (R.kind === 'rail') { const s = trainState(R.lane, t); if (s.active) { hole(this.sx(s.x + s.len / 2), y, s.len * T * 0.55, 0.8); } if (s.warning) { hole(this.sx(-0.5), y, T * 1.4, 0.9); hole(this.sx(COLS + 0.5), y, T * 1.4, 0.9); } }
      if (R.kind === 'river') hole(W / 2, y, W * 0.5, 0.25);
    }
    c.drawImage(this.dark, 0, 0, W, H);
    for (const [x, y] of lights) { c.fillStyle = 'rgba(255,236,180,0.9)'; c.beginPath(); c.arc(x, y, T * 0.08, 0, 7); c.fill(); }
    // Keep hazards readable: re-draw vehicle lamps on top of the darkness.
    for (const R of rows) if (R.kind === 'road') {
      const y = this.sy(R.i, camY);
      for (const o of R.lane.objs) {
        const X = this.sx(objX(R.lane, o, t)), w = o.len * T, f = R.lane.dir > 0 ? X + w - 3 : X;
        if (X > W + T || X + w < -T) continue;
        c.fillStyle = '#FFF4CC'; c.fillRect(f, y + T * 0.25, 3, T * 0.12); c.fillRect(f, y + T * 0.63, 3, T * 0.12);
        c.fillStyle = '#FF5A55'; const b = R.lane.dir > 0 ? X : X + w - 3; c.fillRect(b, y + T * 0.27, 3, T * 0.1); c.fillRect(b, y + T * 0.63, 3, T * 0.1);
        if (this.settings.contrast) { c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5; c.strokeRect(X, y + T * 0.2, w, T * 0.6); }
      }
    }
  }

  weather(kind, now, tod) {
    const c = this.c, W = this.W, H = this.H, T = this.T;
    const k = this.settings.effects === 'reduced' ? 0.4 : 1;
    const s = now / 1000;
    if (kind === 'rain') {
      c.strokeStyle = `rgba(200,220,240,${0.35 * k})`; c.lineWidth = 1.2; c.beginPath();
      for (let i = 0; i < 90 * k; i++) { const x = ((i * 97.3 + s * 140) % (W + 60)) - 30, y = ((i * 61.7 + s * 620) % (H + 40)) - 20; c.moveTo(x, y); c.lineTo(x - 4, y + 12); }
      c.stroke();
    } else if (kind === 'snow') {
      c.fillStyle = `rgba(255,255,255,${0.75 * k})`;
      for (let i = 0; i < 70 * k; i++) { const x = ((i * 83.1 + Math.sin(s + i) * 20 + s * 18) % (W + 20)) - 10, y = ((i * 47.9 + s * 60) % (H + 20)) - 10; c.beginPath(); c.arc(x, y, 1.5 + (i % 3), 0, 7); c.fill(); }
    } else if (kind === 'fog') {
      const gr = c.createLinearGradient(0, 0, 0, H * 0.6);
      gr.addColorStop(0, `rgba(220,226,230,${0.5 * k})`); gr.addColorStop(1, 'rgba(220,226,230,0)');
      c.fillStyle = gr; c.fillRect(-20, 0, W + 40, H * 0.6);
    }
    void tod; void T;
  }

  effects(g, camY, now, vis) {
    const c = this.c, T = this.T;
    // Rear-boundary warning: amber band with chevrons (shape as well as colour).
    if (g.warn > 0.01) {
      const h = T * 1.3, a = g.warn;
      const gr = c.createLinearGradient(0, this.H - h, 0, this.H);
      gr.addColorStop(0, 'rgba(217,83,83,0)'); gr.addColorStop(1, `rgba(217,83,83,${0.55 * a})`);
      c.fillStyle = gr; c.fillRect(-20, this.H - h, this.W + 40, h);
      c.strokeStyle = `rgba(255,240,220,${0.7 * a})`; c.lineWidth = 3;
      for (let X = this.sx(0.3); X < this.sx(COLS); X += T * 1.2) { c.beginPath(); c.moveTo(X, this.H - T * 0.25); c.lineTo(X + T * 0.3, this.H - T * 0.5); c.lineTo(X + T * 0.6, this.H - T * 0.25); c.stroke(); }
    }
    this.pulses = this.pulses.filter((p) => now - p.t0 < 420);
    for (const p of this.pulses) {
      const k = (now - p.t0) / 420;
      c.strokeStyle = p.col; c.globalAlpha = 1 - k; c.lineWidth = 3 * (1 - k) + 1;
      c.beginPath(); c.arc(this.sx(vis.x), this.sy(vis.row, camY) + T * 0.5, T * (0.35 + k * 0.8), 0, 7); c.stroke();
      c.globalAlpha = 1;
    }
    this.puffs = this.puffs.filter((p) => now - p.t0 < 380);
    for (const p of this.puffs) {
      const k = (now - p.t0) / 380, d = T * (0.25 + k * 0.35);
      c.fillStyle = `rgba(255,255,255,${0.75 * (1 - k)})`;
      c.beginPath(); c.arc(this.sx(p.x) - Math.cos(p.a) * d, this.sy(p.row, camY) + T * 0.82 - Math.sin(p.a) * d * 0.3, T * 0.09 * (1 - k * 0.5), 0, 7); c.fill();
    }
    this.bursts = (this.bursts || []).filter((b) => now - b.t0 < 600);
    for (const b of this.bursts) {
      const k = (now - b.t0) / 600, x = this.sx(b.x), y = this.sy(b.row, camY) + T * 0.4, R = T * (0.45 + k * 0.35);
      c.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
      c.beginPath();
      for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2 + k, r = i % 2 ? R * 0.5 : R; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
      c.closePath(); c.fillStyle = '#FFD45E'; c.fill(); c.lineWidth = this.lw; c.strokeStyle = INK; c.stroke();
      c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 - k, r = i % 2 ? R * 0.25 : R * 0.5; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); c.fillStyle = '#FFFFFF'; c.fill();
      c.globalAlpha = 1;
    }
    this.fx = this.fx.filter((f) => now - f.t0 < 900);
    c.textAlign = 'center';
    for (const f of this.fx) {
      const k = (now - f.t0) / 900;
      c.globalAlpha = 1 - k * k;
      c.font = `700 ${Math.round(T * 0.42)}px system-ui, -apple-system, sans-serif`;
      const fy = this.sy(f.row, camY) - k * T * 0.8 - Math.sin(Math.min(1, k * 4) * Math.PI) * T * 0.15;
      c.font = `900 ${Math.round(T * 0.48)}px ui-rounded, system-ui, -apple-system, sans-serif`;
      c.lineJoin = 'round'; c.lineWidth = this.lw * 1.6; c.strokeStyle = INK; c.strokeText(f.text, this.sx(f.x), fy);
      c.fillStyle = f.col; c.fillText(f.text, this.sx(f.x), fy);
      c.globalAlpha = 1;
    }
    if (this.flash > 0) { c.fillStyle = `rgba(255,255,255,${this.flash})`; c.fillRect(-20, 0, this.W + 40, this.H); this.flash = Math.max(0, this.flash - 0.05); }
  }
}
