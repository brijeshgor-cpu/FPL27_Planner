// Flick XI renderer: Canvas 2D, top-down, flat with subtle shadows. Draws a world; owns no game state.
export const PITCH = { grass: '#275B49', stripe: '#2D6452', edge: '#1F4D3D', line: '#B9D3C1', net: '#0E161C', accent: '#EAC781' };

export function makeView(canvas) {
  return { canvas, ctx: canvas.getContext('2d'), s: 1, ox: 0, oy: 0, dpr: 1, cw: 0, ch: 0 };
}

// Fit the pitch (plus goals) into the canvas's CSS box.
export function fit(view, fmt) {
  const c = view.canvas, r = c.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);   // 2x is sharp enough and keeps phones at a steady frame rate
  const cw = Math.max(50, r.width), ch = Math.max(50, r.height);
  if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
  const m = 12, tw = fmt.W + 2 * m, th = fmt.H + 2 * fmt.goalD + 2 * m;
  const s = Math.min(cw / tw, ch / th);
  Object.assign(view, { dpr, cw, ch, s, ox: (cw - fmt.W * s) / 2, oy: (ch - fmt.H * s) / 2 });
}

export const toPitch = (v, px, py) => [(px - v.ox) / v.s, (py - v.oy) / v.s];

function mix(hex, to, t) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16);
  const ch = (x, sh) => (x >> sh) & 255;
  const r = Math.round(ch(a, 16) + (ch(b, 16) - ch(a, 16)) * t), g = Math.round(ch(a, 8) + (ch(b, 8) - ch(a, 8)) * t), bl = Math.round(ch(a, 0) + (ch(b, 0) - ch(a, 0)) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

export function draw(view, w, o) {
  const { ctx, dpr, s, ox, oy } = view, f = w.fmt;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, view.canvas.width, view.canvas.height);
  ctx.drawImage(pitchLayer(view, w, o.pitch || PITCH), 0, 0);              // static pitch, drawn once per resize
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy);
  drawGoals(ctx, w, o);
  if (o.trail) drawTrail(ctx, o.trail, w.ball.r);
  // turn glow under the pieces that may move
  if (o.turnTeam != null && o.showTurn) {
    for (const b of w.bodies) if (b.team === o.turnTeam) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 5, 0, 7); ctx.fillStyle = 'rgba(234,199,129,0.10)'; ctx.fill();
    }
  }
  if (o.preview) drawPreview(ctx, o.preview);
  for (const b of w.bodies) shadow(ctx, b);
  for (const b of w.bodies) if (b.team !== -1) piece(ctx, b, o.colours[b.team], o);
  ball(ctx, w.ball);
  if (o.sel != null) selection(ctx, w.bodies[o.sel], o);
  if (o.aim) aim(ctx, w, o.aim, o);
}

function drawPitch(ctx, w, P = PITCH) {
  const f = w.fmt, W = f.W, H = f.H, m = 12, L = P.line;
  // surround and grass
  round(ctx, -m, -m, W + 2 * m, H + 2 * m, 18); ctx.fillStyle = P.edge; ctx.fill();
  ctx.save(); round(ctx, -m, -m, W + 2 * m, H + 2 * m, 18); ctx.clip();
  ctx.fillStyle = P.grass; ctx.fillRect(-m, -m, W + 2 * m, H + 2 * m);
  const bands = 10; ctx.fillStyle = P.stripe;
  for (let i = 0; i < bands; i += 2) ctx.fillRect(-m, (H / bands) * i, W + 2 * m, H / bands);
  ctx.restore();
  ctx.strokeStyle = L; ctx.lineWidth = 3; ctx.globalAlpha = 0.85;
  round(ctx, 0, 0, W, H, 8); ctx.stroke();
  line(ctx, 0, H / 2, W, H / 2);
  ctx.beginPath(); ctx.arc(W / 2, H / 2, f.circleR, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 4.5, 0, 7); ctx.fillStyle = L; ctx.fill();
  for (const top of [true, false]) {
    const y0 = top ? 0 : H, d = top ? 1 : -1;
    ctx.strokeRect((W - f.penW) / 2, top ? 0 : H - f.penH, f.penW, f.penH);
    ctx.strokeRect((W - f.boxW) / 2, top ? 0 : H - f.boxH, f.boxW, f.boxH);
    ctx.beginPath(); ctx.arc(W / 2, y0 + d * f.penH * f.penSpot, 3.5, 0, 7); ctx.fillStyle = L; ctx.fill();
    ctx.beginPath(); ctx.arc(W / 2, y0 + d * (f.penH - 40), 70, top ? 0.25 * Math.PI : 1.25 * Math.PI, top ? 0.75 * Math.PI : 1.75 * Math.PI); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// The grass and markings never change during a match: cache them on an offscreen canvas.
function pitchLayer(view, w, P) {
  const c = view.canvas, f = w.fmt;
  const key = `${c.width}x${c.height}|${view.s}|${view.ox}|${view.oy}|${f.size}|${P.id || 'classic'}|${f.penSpot}|${w.markSpot || ''}`;
  if (view.pitchKey !== key) {
    const off = view.pitch || (view.pitch = document.createElement('canvas'));
    off.width = c.width; off.height = c.height;
    const x = off.getContext('2d');
    x.setTransform(view.dpr * view.s, 0, 0, view.dpr * view.s, view.dpr * view.ox, view.dpr * view.oy);
    drawPitch(x, w, P);
    view.pitchKey = key;
  }
  return view.pitch;
}

function drawTrail(ctx, tr, r) {
  for (let i = 0; i < tr.length; i++) {
    const k = (i + 1) / (tr.length + 1);
    ctx.beginPath(); ctx.arc(tr[i][0], tr[i][1], r * (0.55 + 0.4 * k), 0, 7);
    ctx.fillStyle = `rgba(244,245,242,${0.16 * k})`; ctx.fill();
  }
}

function drawGoals(ctx, w, o) {
  const f = w.fmt, H = f.H;
  for (const top of [true, false]) {
    const jig = o.netJiggle && o.netJiggle.top === top ? Math.sin(o.netJiggle.t * 40) * 3 * Math.max(0, 1 - o.netJiggle.t / 0.6) : 0;
    const y = top ? -f.goalD : H, gx = w.gx0;
    ctx.fillStyle = (o.pitch || PITCH).net; round(ctx, gx, y + (top ? jig : 0), f.goalW, f.goalD + (top ? -jig : jig), 4); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(gx, y, f.goalW, f.goalD); ctx.clip();
    ctx.strokeStyle = 'rgba(185,211,193,0.22)'; ctx.lineWidth = 1;
    for (let x = gx; x <= gx + f.goalW; x += 11) line(ctx, x, y, x, y + f.goalD);
    for (let yy = y; yy <= y + f.goalD; yy += 11) line(ctx, gx, yy + jig * 0.5, gx + f.goalW, yy + jig * 0.5);
    ctx.restore();
    ctx.strokeStyle = '#DDE7E0'; ctx.lineWidth = 4;
    round(ctx, gx, y, f.goalW, f.goalD, 4); ctx.stroke();
  }
  for (const p of w.posts) { ctx.beginPath(); ctx.arc(p[0], p[1], f.postR, 0, 7); ctx.fillStyle = '#F4F5F6'; ctx.fill(); }
}

function shadow(ctx, b) {
  ctx.beginPath(); ctx.ellipse(b.x + 1.5, b.y + b.r * 0.16, b.r * 0.98, b.r * 0.96, 0, 0, 7);
  ctx.fillStyle = 'rgba(8,20,16,0.35)'; ctx.fill();
}

function piece(ctx, b, col, o) {
  const gk = b.role === 'GK', design = o.disc || 'rings';
  const fill = gk ? mix(col, '#101418', 0.28) : col, light = mix(col, '#FFFFFF', 0.45);
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fillStyle = fill; ctx.fill();
  if (design === 'split') {
    ctx.save(); ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.clip();
    ctx.fillStyle = mix(fill, '#FFFFFF', 0.18); ctx.fillRect(b.x, b.y - b.r, b.r, b.r * 2); ctx.restore();
  }
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7);
  ctx.lineWidth = b.r * (design === 'solid' ? 0.06 : 0.12); ctx.strokeStyle = light; ctx.stroke();
  if (design === 'rings' || gk) {
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.68, 0, 7);
    ctx.lineWidth = gk ? b.r * 0.1 : 1.6; ctx.strokeStyle = gk ? mix(col, '#FFFFFF', 0.35) : 'rgba(255,255,255,0.32)'; ctx.stroke();
  }
  if (design === 'halo') { ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.84, 0, 7); ctx.lineWidth = b.r * 0.16; ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.stroke(); }
  if (design === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? b.r * 0.36 : b.r * 0.82; ctx[i ? 'lineTo' : 'moveTo'](b.x + Math.cos(a) * rr, b.y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill();
  }
  ctx.fillStyle = lum(fill) > 0.62 ? '#1B242B' : '#F7F8F8';
  ctx.font = `700 ${Math.round(b.r * 0.78)}px Inter, system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(b.n), b.x, b.y + b.r * 0.04);
  if (o.dim && b.team !== o.turnTeam) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fillStyle = 'rgba(17,26,33,0.12)'; ctx.fill(); }
}

function ball(ctx, b) {
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fillStyle = '#F4F5F2'; ctx.fill();
  ctx.lineWidth = 1.2; ctx.strokeStyle = '#C9CFCB'; ctx.stroke();
  ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot || 0);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 2 * Math.PI / 5, rr = b.r * 0.46; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
  ctx.closePath(); ctx.fillStyle = '#1C252C'; ctx.fill();
  ctx.restore();
}

function selection(ctx, b, o) {
  ctx.save(); ctx.setLineDash([7, 6]); ctx.lineDashOffset = o.reduce ? 0 : -(o.time || 0) * 18;
  ctx.strokeStyle = PITCH.accent; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 9, 0, 7); ctx.stroke(); ctx.restore();
}

function aim(ctx, w, a, o) {
  const b = w.bodies[a.id];
  // pull band
  ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(234,199,129,0.75)'; ctx.lineWidth = 9;
  line(ctx, b.x, b.y, a.px, a.py); ctx.restore();
  if (a.power <= 0) return;
  // limited trajectory preview: straight path to the first contact
  const dx = Math.cos(a.angle), dy = Math.sin(a.angle);
  const sx = b.x + dx * (b.r + 6), sy = b.y + dy * (b.r + 6);
  const ex = a.ex, ey = a.ey;
  ctx.save(); ctx.setLineDash([10, 9]); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(244,245,246,0.85)'; ctx.lineCap = 'round';
  line(ctx, sx, sy, ex, ey); ctx.restore();
  if (a.ghost) { ctx.beginPath(); ctx.arc(a.ghost[0], a.ghost[1], b.r, 0, 7); ctx.strokeStyle = 'rgba(244,245,246,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([4, 5]); ctx.stroke(); ctx.setLineDash([]); }
  // arrow head
  const ah = 16; ctx.save(); ctx.strokeStyle = '#F4F5F6'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(ex - dx * ah - dy * ah * 0.7, ey - dy * ah + dx * ah * 0.7); ctx.lineTo(ex, ey); ctx.lineTo(ex - dx * ah + dy * ah * 0.7, ey - dy * ah - dx * ah * 0.7); ctx.stroke(); ctx.restore();
}

function drawPreview(ctx, p) {
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const tr of p) {
    if (tr.pts.length < 2) continue;
    ctx.beginPath(); tr.pts.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](q[0], q[1]));
    ctx.strokeStyle = tr.ball ? 'rgba(244,245,246,0.55)' : 'rgba(234,199,129,0.35)'; ctx.lineWidth = tr.ball ? 3 : 2; ctx.setLineDash(tr.ball ? [2, 7] : [6, 6]); ctx.stroke();
  }
  ctx.restore();
}

function line(ctx, a, b, c, d) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); }
function round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
