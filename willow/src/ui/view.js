// Canvas renderer. World units are metres with y up; the bat, ball, stumps and zones are drawn from the same
// numbers the physics uses, so what you see is what collides.
import { FIELD as F, ZONES, ZONE_TYPES, PHYSICS } from '../config.js';
import { Batter } from './batter.js';
import { wristDir } from '../physics/bat.js';

const DARK = { app: '#101B20', sky0: '#152830', sky1: '#2C474C', far: '#22393D', mid: '#1B2F32', wall: '#30494D', roof: '#192A2E', screen: '#B9C2BE', lawnFar: '#37604A', lawn: '#416A50', lawnAlt: '#3C634A', lawnNear: '#345641', pitch: '#C2AD85', pitchEdge: '#A99570', crease: '#F4F5F6', ink: '#F4F5F6', dim: '#929FA5', black: '#14191B', shade: 'rgba(8,16,16,.34)', stick: 'rgba(244,245,246,.13)', stickLine: 'rgba(244,245,246,.5)', knob: '#EAC781',
  white: '#ECE8DC', white2: '#CFCDC2', white3: '#A3A8A2', line: '#8E948F', skin: '#A8744F', skin2: '#84583B', shoe: '#F1EFE8', shoe2: '#AEB2AD', helmet: '#23505A', helmet2: '#3D7480', grille: '#C9CFCF', glove: '#F2EFE6', glove2: '#C4C4BA', trim: '#EAC781' };
const LIGHT = { ...DARK, app: '#E4ECE8', sky0: '#B9D5DA', sky1: '#E6EFE6', far: '#A3BDB4', mid: '#86A698', wall: '#F2EFE4', roof: '#7D5647', screen: '#FFFFFF', lawnFar: '#5C8A69', lawn: '#528260', lawnAlt: '#4C7A59', lawnNear: '#416A50', ink: '#14252B', dim: '#4C5F66', shade: 'rgba(20,40,34,.3)', stick: 'rgba(16,27,32,.16)', stickLine: 'rgba(16,27,32,.55)', knob: '#F3D594', skin: '#B27C56', white3: '#B0B5AE', helmet: '#1D4752' };

export class View {
  constructor(canvas) { this.cv = canvas; this.c = canvas.getContext('2d'); this.bg = document.createElement('canvas'); this.batter = new Batter(); this.trail = []; this.flash = null; this.mode = 'dark'; this.lefty = false; }
  get L() { return this.mode === 'light' ? LIGHT : DARK; }
  layout(w, h, safe, reserve = 0) {
    this.w = w; this.h = h; this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    const W = F.right - F.left + 2 * F.strip, below = 0.62, H = F.top + F.strip + below, aw = w - safe.l - safe.r, ah = h - safe.t - safe.b - reserve;
    this.s = Math.min(aw / W, ah / H);
    const spare = ah - H * this.s; // tall screens put the spare height under the pitch, where the controls are
    this.top = safe.t + Math.min(spare * 0.3, 120); this.ground = this.top + (F.top + F.strip) * this.s;
    this.x0 = safe.l + (aw - W * this.s) / 2 + (F.strip - F.left) * this.s; // screen x of world 0 (unmirrored)
    this.paint();
  }
  sx(x) { const v = this.x0 + x * this.s; return this.lefty ? this.w - v : v; }
  sy(y) { return this.ground - y * this.s; }
  world(c) { const d = this.dpr, s = this.s * d; this.lefty ? c.setTransform(-s, 0, 0, -s, (this.w - this.x0) * d, this.ground * d) : c.setTransform(s, 0, 0, -s, this.x0 * d, this.ground * d); }
  screen(c) { c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }

  // Everything that does not move, painted once per resize or theme change.
  paint() {
    const L = this.L, b = this.bg, c = b.getContext('2d'); b.width = this.cv.width; b.height = this.cv.height; this.world(c);
    const lo = -(this.h - this.ground) / this.s - 1, hi = this.ground / this.s + 1, xl = -30, xr = 40, hz = 0.62, rect = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    const g = c.createLinearGradient(0, Math.max(hi, F.top), 0, hz); g.addColorStop(0, L.sky0); g.addColorStop(1, L.sky1); rect(g, xl, hz, xr - xl, hi - hz + 1);
    const hills = (col, base, amp, f, ph) => { c.fillStyle = col; c.beginPath(); c.moveTo(xl, hz - 0.1); for (let x = xl; x <= xr; x += 0.1) c.lineTo(x, base + amp * (Math.sin(x * f + ph) + 0.55 * Math.sin(x * f * 2.3 + ph * 2) + 0.16 * Math.abs(Math.sin(x * f * 9)))); c.lineTo(xr, hz - 0.1); c.fill(); };
    hills(L.far, 1.32, 0.13, 0.55, 1); hills(L.mid, 0.94, 0.07, 1.5, 4);
    // pavilion
    rect(L.wall, 5.1, 0.6, 1.9, 0.5); c.fillStyle = L.roof; c.beginPath(); c.moveTo(4.95, 1.08); c.lineTo(5.3, 1.4); c.lineTo(5.95, 1.4); c.lineTo(6.05, 1.56); c.lineTo(6.15, 1.4); c.lineTo(6.8, 1.4); c.lineTo(7.15, 1.08); c.fill();
    for (let i = 0; i < 7; i++) rect(L.roof, 5.2 + i * 0.26, 0.62, 0.13, 0.3); rect(L.screen, 3.2, 0.62, 0.95, 0.42); rect(L.mid, 3.27, 0.58, 0.04, 0.06); rect(L.mid, 4.04, 0.58, 0.04, 0.06);
    // turf, mown in bands that widen towards the viewer
    rect(L.lawnFar, xl, 0.3, xr - xl, hz - 0.3); rect(L.screen, xl, hz - 0.012, xr - xl, 0.016);
    let y = 0.4; for (let i = 0, h = 0.09; y > lo; i++, h *= 1.35) { rect(i % 2 ? L.lawn : L.lawnAlt, xl, y - h, xr - xl, h + 0.01); y -= h; }
    // pitch: a strip seen slightly from above, y = 0 is its centre line
    c.fillStyle = L.pitch; c.beginPath(); c.moveTo(-1.35, 0.13); c.lineTo(xr, 0.13); c.lineTo(xr, -0.2); c.lineTo(-1.5, -0.2); c.fill(); rect(L.pitchEdge, -1.5, -0.225, xr, 0.03);
    c.fillStyle = L.pitchEdge; c.globalAlpha = 0.45; for (const [px, w] of [[2.4, 0.5], [3.3, 0.8], [4.6, 0.45]]) { c.beginPath(); c.ellipse(px, -0.03, w, 0.05, 0, 0, 7); c.fill(); } c.globalAlpha = 1;
    c.strokeStyle = L.crease; c.lineWidth = 0.035; for (const cx of [0.02, F.creaseX]) { c.beginPath(); c.moveTo(cx + 0.03, 0.125); c.lineTo(cx - 0.045, -0.195); c.stroke(); }
    // outside the field of play
    c.globalAlpha = 0.45; rect(L.app, xl, F.top + F.strip, xr - xl, hi); c.globalAlpha = 0.5; rect(L.app, xl, lo, F.left - F.strip - xl, F.top + F.strip - lo); rect(L.app, F.right + F.strip, lo, xr, F.top + F.strip - lo); c.globalAlpha = 1;
    for (const z of ZONES) this.zone(c, z);
    this.screen(c);
  }
  zoneRect(z) { const t = F.strip; return z.edge === 'top' ? [z.a - (z.a === F.left ? t : 0), F.top, z.b - z.a + (z.a === F.left ? t : 0) + (z.b === F.right ? t : 0), t] : [z.edge === 'left' ? F.left - t : F.right, z.a, t, z.b - z.a]; }
  zone(c, z) {
    const L = this.L, T = ZONE_TYPES[z.type], [x, y, w, h] = this.zoneRect(z), t = F.strip;
    c.save(); c.beginPath(); c.rect(x + 0.012, y + 0.012, w - 0.024, h - 0.024); c.clip(); c.fillStyle = L.black; c.fillRect(x, y, w, h); c.fillStyle = T.color;
    const p = z.type === 'out' ? 0.26 : 0.36; for (let k = -h - t; k < w + h + t; k += p) { c.beginPath(); c.moveTo(x + k, y); c.lineTo(x + k + p * 0.55, y); c.lineTo(x + k + p * 0.55 + h, y + h); c.lineTo(x + k + h, y + h); c.fill(); }
    c.restore();
    const long = Math.max(w, h), n = Math.max(1, Math.round(long / 2.6)), px = Math.max(11, this.s * 0.21);
    for (let i = 0; i < n; i++) { // the value, on a plate, repeated along long zones
      const k = (i + 0.5) / n, cx = z.edge === 'top' ? x + w * k : x + t / 2, cy = z.edge === 'top' ? y + t / 2 : y + h * k;
      this.screen(c); c.save(); c.translate(this.sx(cx), this.sy(cy)); if (z.edge !== 'top' && z.type === 'out') c.rotate(-Math.PI / 2);
      c.font = `700 ${px}px "Barlow Semi Condensed", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      const tw = Math.max(c.measureText(T.label).width + px * 0.7, px * 1.25), th = this.s * t; c.fillStyle = L.black; c.fillRect(-tw / 2, -th / 2, tw, th); c.fillStyle = T.color; c.fillText(T.label, 0, px * 0.06); c.restore(); this.world(c);
    }
  }

  // f: { bat: [x, y, a], ball: [x, y, a, live] | null, wicket, stick }
  draw(f, o = {}) {
    const c = this.c, L = this.L, B = PHYSICS.bat, P = o.physics || PHYSICS; this.screen(c); c.globalAlpha = 1; c.drawImage(this.bg, 0, 0, this.w, this.h); this.world(c);
    if (this.flash) { const k = 1 - (o.now - this.flash.t) / 650; if (k > 0) { const [x, y, w, h] = this.zoneRect(this.flash.zone); c.globalAlpha = k * 0.8; c.fillStyle = '#fff'; c.fillRect(x, y, w, h); c.globalAlpha = 1; } else this.flash = null; }
    const [bx, by, ba] = f.bat, dir = wristDir(ba), grip = { x: bx - dir.x * P.bat.com, y: by - dir.y * P.bat.com }, pose = this.batter.pose(grip, dir, o.dt || 0);
    const shadow = (x, w, a = 1) => { c.globalAlpha = a; c.fillStyle = L.shade; c.beginPath(); c.ellipse(x, -0.015, w, w * 0.12, 0, 0, 7); c.fill(); c.globalAlpha = 1; };
    shadow((pose.F.x + pose.B.x) / 2 + 0.05, 0.55); shadow(0, 0.2);
    const ball = f.ball && f.ball[3] ? f.ball : f.ball && o.keepBall ? f.ball : null;
    if (ball) shadow(ball[0], 0.05 + Math.min(0.09, ball[1] * 0.04), Math.max(0.35, 1 - ball[1] * 0.2));
    this.wicket(c, f.wicket, L);
    this.batter.draw(c, pose, L);
    // the bat: exactly the two capsules the ball collides with
    const at = s => ({ x: grip.x + dir.x * s, y: grip.y + dir.y * s }), line = (a, b, w, col) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); };
    line(at(B.handleTop), at(B.handleEnd), B.handleRadius * 2, '#4F8C95'); line(at(B.bladeStart), at(B.bladeEnd), B.bladeRadius * 2, '#E5C38A');
    const n = { x: -dir.y * 0.026, y: dir.x * 0.026 }, off = (p, k) => ({ x: p.x + n.x * k, y: p.y + n.y * k }); line(off(at(B.bladeStart + 0.02), 1), off(at(B.bladeEnd - 0.01), 1), 0.035, '#F1D6A6'); line(off(at(B.bladeStart + 0.02), -1), off(at(B.bladeEnd), -1), 0.03, '#C79F63');
    line(at(B.bladeStart + 0.07), at(B.bladeStart + 0.15), 0.03, '#23505A');
    this.batter.drawHands(c, pose, L, dir);
    if (o.path) { c.fillStyle = L.knob; o.path.forEach((p, i) => { if (i % 2) return; c.globalAlpha = 0.75; c.beginPath(); c.arc(p[0], p[1], 0.022, 0, 7); c.fill(); }); c.globalAlpha = 1; }
    if (o.cue > 0) { c.strokeStyle = L.knob; c.lineWidth = 0.025; c.globalAlpha = 1 - o.cue * 0.6; c.beginPath(); c.arc(F.releaseX, o.cueY, 0.09 + o.cue * 0.3, 0, 7); c.stroke(); c.globalAlpha = 1; }
    if (ball) {
      const r = P.ball.radius; this.trail.push([ball[0], ball[1]]); if (this.trail.length > 9) this.trail.shift();
      this.trail.forEach((p, i) => { c.globalAlpha = i / 9 * 0.2; c.fillStyle = '#D76159'; c.beginPath(); c.arc(p[0], p[1], r * (0.45 + 0.5 * i / 9), 0, 7); c.fill(); }); c.globalAlpha = 1;
      c.fillStyle = '#D76159'; c.beginPath(); c.arc(ball[0], ball[1], r, 0, 7); c.fill();
      c.save(); c.translate(ball[0], ball[1]); c.rotate(ball[2]); c.strokeStyle = '#F6DDD2'; c.lineWidth = r * 0.2; c.beginPath(); c.moveTo(-r * 0.92, 0); c.quadraticCurveTo(0, r * 0.35, r * 0.92, 0); c.stroke(); c.restore();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.arc(ball[0] + r * (this.lefty ? -0.3 : 0.3), ball[1] + r * 0.4, r * 0.24, 0, 7); c.fill();
    } else this.trail.length = 0;
    if (o.over) o.over(c, this);
    this.screen(c); if (o.stick) this.stick(c, o.stick);
  }
  wicket(c, w, L) {
    const W = PHYSICS.wicket; c.lineCap = 'round';
    [-1, 0, 1].forEach((i, k) => { const x = W.x + i * W.spacing, a = w[k]; c.strokeStyle = k === 1 ? '#F0DBAF' : '#E0C590'; c.lineWidth = W.stumpRadius * 2; c.beginPath(); c.moveTo(x, 0.01); c.lineTo(x + Math.sin(a) * (W.height - W.stumpRadius), Math.cos(a) * (W.height - W.stumpRadius)); c.stroke(); });
    [0, 1].forEach(k => { const [x, y, a] = w.slice(3 + k * 3, 6 + k * 3), h = W.spacing / 2 - 0.004; c.strokeStyle = '#EAC781'; c.lineWidth = W.bailRadius * 2; c.beginPath(); c.moveTo(x - Math.cos(a) * h, y - Math.sin(a) * h); c.lineTo(x + Math.cos(a) * h, y + Math.sin(a) * h); c.stroke(); });
  }
  stick(c, s) {
    const L = this.L; c.lineWidth = 1.5; c.globalAlpha = s.active ? 1 : 0.8;
    if (s.pad) { c.fillStyle = L.stick; c.beginPath(); c.arc(s.x, s.y, s.r * 0.55, 0, 7); c.fill(); c.fillStyle = L.knob; c.beginPath(); c.arc(s.x + s.kx * s.r * 0.5, s.y - s.ky * s.r * 0.5, 5, 0, 7); c.fill(); }
    else {
      c.fillStyle = L.stick; c.beginPath(); c.arc(s.x, s.y, s.r, 0, 7); c.fill(); c.strokeStyle = L.stickLine; c.stroke();
      c.fillStyle = L.knob; c.beginPath(); c.arc(s.x + s.kx * s.r, s.y - s.ky * s.r, s.r * 0.4, 0, 7); c.fill();
      c.strokeStyle = 'rgba(16,27,32,.35)'; c.beginPath(); c.arc(s.x + s.kx * s.r, s.y - s.ky * s.r, s.r * 0.25, 0, 7); c.stroke();
    }
    c.globalAlpha = 1;
  }
}
// Blend two simulation frames for display. Angles take the short way round.
export function blend(a, b, k) {
  if (!a) return b; const m = (p, q) => p + (q - p) * k, ang = (p, q) => { let d = q - p; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return p + d * k; };
  return { bat: [m(a.bat[0], b.bat[0]), m(a.bat[1], b.bat[1]), ang(a.bat[2], b.bat[2])], ball: b.ball && a.ball ? [m(a.ball[0], b.ball[0]), m(a.ball[1], b.ball[1]), m(a.ball[2], b.ball[2]), b.ball[3]] : b.ball, wicket: b.wicket.map((v, i) => m(a.wicket[i] ?? v, v)), stick: b.stick };
}
