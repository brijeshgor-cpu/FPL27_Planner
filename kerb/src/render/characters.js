// Original geometric characters, drawn with Canvas 2D primitives. All share one hitbox and identical
// movement; only the look differs.
export const CHARACTERS = [
  { id: 'fox',        name: 'Fox',        unlock: null },
  { id: 'pedestrian', name: 'Tiny Pedestrian', unlock: null },
  { id: 'cat',        name: 'Cat',        unlock: { k: 'runs', v: 5, text: 'Complete 5 runs' } },
  { id: 'frog',       name: 'Frog',       unlock: { k: 'dist', v: 50, text: 'Reach 50 rows' } },
  { id: 'rabbit',     name: 'Rabbit',     unlock: { k: 'dist', v: 100, text: 'Reach 100 rows' } },
  { id: 'duck',       name: 'Duck',       unlock: { k: 'nearTotal', v: 25, text: '25 near misses in total' } },
  { id: 'penguin',    name: 'Penguin',    unlock: { k: 'biome', v: 'winter', text: 'Reach Winter' } },
  { id: 'raccoon',    name: 'Raccoon',    unlock: { k: 'mult', v: 3, text: 'Reach a ×3 multiplier' } },
  { id: 'panda',      name: 'Panda',      unlock: { k: 'daily', v: 7, text: 'Complete 7 Daily Crossings' } },
  { id: 'robot',      name: 'Robot',      unlock: { k: 'mult', v: 4, text: 'Reach a ×4 multiplier' } },
  { id: 'astronaut',  name: 'Astronaut',  unlock: { k: 'dist', v: 250, text: 'Reach 250 rows' } },
  { id: 'alien',      name: 'Alien',      unlock: { k: 'biomesAll', v: 6, text: 'Discover every environment' } },
];

const rr = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const circ = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); };
const tri = (c, a, b, d) => { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.closePath(); };

// Draw a character standing on (cx, cy) — cy is the ground point. s ≈ tile size × 0.62.
// face: 1 up, 2 down, 3 left, 4 right. sq: squash (1 = none, <1 squashed, >1 stretched).
export function drawCharacter(c, id, cx, cy, s, face = 1, sq = 1, o = {}) {
  const fx = face === 3 ? -1 : face === 4 ? 1 : 0, fy = face === 1 ? -1 : face === 2 ? 1 : 0;
  c.save();
  c.translate(cx, cy);
  c.scale(1 / Math.sqrt(sq), sq);
  if (o.alpha != null) c.globalAlpha = o.alpha;
  const w = s, h = s * 1.05, top = -h;
  const eye = (ex, ey, r, col = '#1C2229') => { circ(c, ex + fx * r * 0.6, ey + fy * r * 0.5, r); c.fillStyle = col; c.fill(); };
  // Cartoon eyes: white, a big pupil looking where you're going, a shine, and rosy cheeks.
  const ceye = (ex, ey, r, pc) => {
    circ(c, ex, ey, r * 1.8); c.fillStyle = '#FFFFFF'; c.fill();
    c.lineWidth = Math.max(1, s * 0.035); c.strokeStyle = '#1E2A33'; c.stroke();
    const px = ex + fx * r * 0.6, py = ey + fy * r * 0.5 + (fy === 0 ? r * 0.15 : 0);
    circ(c, px, py, r * 1.05); c.fillStyle = pc; c.fill();
    circ(c, px - r * 0.4, py - r * 0.45, r * 0.38); c.fillStyle = '#FFFFFF'; c.fill();
  };
  const eyes = (y, gap, r, col) => {
    if (fy === -1) return;
    const pc = !col || /^#F/i.test(col) ? '#1C2229' : col, g = Math.max(gap, r * 2.2);
    ceye(-g, y, r, pc); ceye(g, y, r, pc);
    c.fillStyle = 'rgba(240,110,110,0.38)';
    for (const sx of [-1, 1]) { c.beginPath(); c.ellipse(sx * (g + r * 1.6) + fx * r, y + r * 2.4, r * 1.1, r * 0.6, 0, 0, Math.PI * 2); c.fill(); }
  };
  const body = (col, r = 0.32) => {
    rr(c, -w / 2, top, w, h, w * r); c.fillStyle = col; c.fill();
    c.fillStyle = 'rgba(255,255,255,0.28)'; c.beginPath(); c.ellipse(-w * 0.2, top + h * 0.16, w * 0.16, h * 0.08, -0.5, 0, Math.PI * 2); c.fill();
  };
  const shade = () => { rr(c, -w / 2, top + h * 0.72, w, h * 0.28, [0, 0, w * 0.3, w * 0.3]); c.fillStyle = 'rgba(0,0,0,0.13)'; c.fill(); };
  switch (id) {
    case 'fox': {
      c.fillStyle = '#E58A3A';
      tri(c, [-w * 0.48, top + h * 0.15], [-w * 0.2, top - h * 0.28], [-w * 0.02, top + h * 0.1]); c.fill();
      tri(c, [w * 0.48, top + h * 0.15], [w * 0.2, top - h * 0.28], [w * 0.02, top + h * 0.1]); c.fill();
      c.fillStyle = '#3A2A22';
      tri(c, [-w * 0.3, top - h * 0.12], [-w * 0.2, top - h * 0.28], [-w * 0.12, top - h * 0.08]); c.fill();
      tri(c, [w * 0.3, top - h * 0.12], [w * 0.2, top - h * 0.28], [w * 0.12, top - h * 0.08]); c.fill();
      // tail
      c.fillStyle = '#E58A3A'; c.beginPath(); c.ellipse(-fx * w * 0.55 + w * 0.42 * (fx ? 0 : 1), -h * 0.2, w * 0.22, h * 0.16, -0.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#F6EBDD'; circ(c, -fx * w * 0.6 + w * 0.56 * (fx ? 0 : 1), -h * 0.28, w * 0.08); c.fill();
      body('#E58A3A');
      if (fy !== -1) { rr(c, -w * 0.3, top + h * 0.45, w * 0.6, h * 0.5, w * 0.25); c.fillStyle = '#F6EBDD'; c.fill(); }
      eyes(top + h * 0.33, w * 0.2, w * 0.075);
      if (fy !== -1) { circ(c, fx * w * 0.12, top + h * 0.5, w * 0.07); c.fillStyle = '#2A2220'; c.fill(); }
      shade(); break;
    }
    case 'penguin': {
      body('#2B3138', 0.45);
      if (fy !== -1) { c.beginPath(); c.ellipse(fx * w * 0.05, top + h * 0.6, w * 0.34, h * 0.37, 0, 0, Math.PI * 2); c.fillStyle = '#F2F2EE'; c.fill(); }
      if (fy !== -1) { eyes(top + h * 0.3, w * 0.17, w * 0.065); tri(c, [fx * w * 0.1 - w * 0.1, top + h * 0.4], [fx * w * 0.1 + w * 0.1, top + h * 0.4], [fx * w * 0.2, top + h * 0.52]); c.fillStyle = '#E9A23B'; c.fill(); }
      c.fillStyle = '#E9A23B'; rr(c, -w * 0.35, -h * 0.06, w * 0.25, h * 0.08, 3); c.fill(); rr(c, w * 0.1, -h * 0.06, w * 0.25, h * 0.08, 3); c.fill();
      break;
    }
    case 'cat': {
      c.fillStyle = '#9AA0A6';
      tri(c, [-w * 0.48, top + h * 0.2], [-w * 0.36, top - h * 0.2], [-w * 0.1, top + h * 0.05]); c.fill();
      tri(c, [w * 0.48, top + h * 0.2], [w * 0.36, top - h * 0.2], [w * 0.1, top + h * 0.05]); c.fill();
      body('#9AA0A6');
      c.fillStyle = '#80868C'; for (let k = 0; k < 3; k++) { rr(c, -w * 0.06, top + h * (0.05 + k * 0.12), w * 0.12, h * 0.05, 2); c.fill(); }
      eyes(top + h * 0.38, w * 0.2, w * 0.075, '#3E5E3A');
      if (fy !== -1) { c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = Math.max(1, s * 0.03); c.beginPath(); c.moveTo(-w * 0.45, top + h * 0.56); c.lineTo(-w * 0.18, top + h * 0.54); c.moveTo(w * 0.45, top + h * 0.56); c.lineTo(w * 0.18, top + h * 0.54); c.stroke(); }
      shade(); break;
    }
    case 'frog': {
      c.fillStyle = '#79B65B'; circ(c, -w * 0.25, top + h * 0.12, w * 0.2); c.fill(); circ(c, w * 0.25, top + h * 0.12, w * 0.2); c.fill();
      rr(c, -w * 0.55, top + h * 0.2, w * 1.1, h * 0.8, w * 0.4); c.fill();
      c.fillStyle = '#F4F4EC'; circ(c, -w * 0.25, top + h * 0.12, w * 0.12); c.fill(); circ(c, w * 0.25, top + h * 0.12, w * 0.12); c.fill();
      if (fy !== -1) { eye(-w * 0.25, top + h * 0.12, w * 0.06); eye(w * 0.25, top + h * 0.12, w * 0.06); c.strokeStyle = '#3F6A2F'; c.lineWidth = Math.max(1, s * 0.04); c.beginPath(); c.arc(fx * w * 0.08, top + h * 0.5, w * 0.22, 0.2, Math.PI - 0.2); c.stroke(); }
      c.fillStyle = '#A9D58C'; if (fy !== -1) { c.beginPath(); c.ellipse(0, top + h * 0.8, w * 0.32, h * 0.14, 0, 0, Math.PI * 2); c.fill(); }
      break;
    }
    case 'rabbit': {
      c.fillStyle = '#EDE9E3'; rr(c, -w * 0.32, top - h * 0.55, w * 0.22, h * 0.7, w * 0.12); c.fill(); rr(c, w * 0.1, top - h * 0.55, w * 0.22, h * 0.7, w * 0.12); c.fill();
      c.fillStyle = '#E7B3B5'; rr(c, -w * 0.26, top - h * 0.45, w * 0.1, h * 0.5, w * 0.06); c.fill(); rr(c, w * 0.16, top - h * 0.45, w * 0.1, h * 0.5, w * 0.06); c.fill();
      body('#EDE9E3', 0.42);
      eyes(top + h * 0.35, w * 0.19, w * 0.07);
      if (fy !== -1) { circ(c, fx * w * 0.1, top + h * 0.5, w * 0.055); c.fillStyle = '#D98C92'; c.fill(); }
      if (fy === -1) { circ(c, 0, -h * 0.25, w * 0.14); c.fillStyle = '#FFFFFF'; c.fill(); }
      shade(); break;
    }
    case 'robot': {
      c.strokeStyle = '#6B737C'; c.lineWidth = Math.max(1.5, s * 0.05); c.beginPath(); c.moveTo(0, top); c.lineTo(0, top - h * 0.25); c.stroke();
      circ(c, 0, top - h * 0.28, w * 0.09); c.fillStyle = '#E9B86D'; c.fill();
      rr(c, -w / 2, top, w, h, w * 0.14); c.fillStyle = '#AEB6BF'; c.fill();
      if (fy !== -1) { rr(c, -w * 0.38, top + h * 0.18, w * 0.76, h * 0.3, w * 0.1); c.fillStyle = '#2B3138'; c.fill(); eye(-w * 0.16, top + h * 0.33, w * 0.065, '#7FE0E6'); eye(w * 0.16, top + h * 0.33, w * 0.065, '#7FE0E6'); }
      c.fillStyle = '#8F98A2'; rr(c, -w * 0.3, top + h * 0.62, w * 0.6, h * 0.12, 2); c.fill();
      break;
    }
    case 'duck': {
      body('#F5D25C', 0.45);
      c.fillStyle = '#F5D25C'; circ(c, -fx * w * 0.0, top + h * 0.05, w * 0.2); c.fill();
      eyes(top + h * 0.3, w * 0.18, w * 0.065);
      if (fy !== -1) { rr(c, fx * w * 0.15 - w * 0.17, top + h * 0.42, w * 0.34, h * 0.13, w * 0.08); c.fillStyle = '#E8873A'; c.fill(); }
      c.fillStyle = '#E7C24A'; c.beginPath(); c.ellipse(-w * 0.42, -h * 0.4, w * 0.14, h * 0.22, 0.3, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(w * 0.42, -h * 0.4, w * 0.14, h * 0.22, -0.3, 0, Math.PI * 2); c.fill();
      shade(); break;
    }
    case 'panda': {
      c.fillStyle = '#23272C'; circ(c, -w * 0.32, top + h * 0.06, w * 0.15); c.fill(); circ(c, w * 0.32, top + h * 0.06, w * 0.15); c.fill();
      body('#F4F4F0', 0.42);
      c.fillStyle = '#23272C'; rr(c, -w / 2, top + h * 0.62, w, h * 0.38, [0, 0, w * 0.4, w * 0.4]); c.fill();
      if (fy !== -1) { c.beginPath(); c.ellipse(-w * 0.18 + fx * w * 0.05, top + h * 0.36, w * 0.12, h * 0.1, 0.4, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(w * 0.18 + fx * w * 0.05, top + h * 0.36, w * 0.12, h * 0.1, -0.4, 0, Math.PI * 2); c.fill(); }
      eyes(top + h * 0.35, w * 0.18, w * 0.04, '#F4F4F0');
      if (fy !== -1) { circ(c, fx * w * 0.1, top + h * 0.5, w * 0.05); c.fillStyle = '#23272C'; c.fill(); }
      break;
    }
    case 'raccoon': {
      c.fillStyle = '#8B8F94'; circ(c, -w * 0.32, top + h * 0.06, w * 0.14); c.fill(); circ(c, w * 0.32, top + h * 0.06, w * 0.14); c.fill();
      c.fillStyle = '#8B8F94'; rr(c, w * 0.35, -h * 0.55, w * 0.22, h * 0.5, w * 0.1); c.fill();
      c.fillStyle = '#3A3E44'; for (let k = 0; k < 2; k++) { rr(c, w * 0.35, -h * (0.48 - k * 0.2), w * 0.22, h * 0.08, 2); c.fill(); }
      body('#8B8F94');
      if (fy !== -1) { rr(c, -w * 0.44, top + h * 0.26, w * 0.88, h * 0.2, w * 0.1); c.fillStyle = '#2E3237'; c.fill(); }
      eyes(top + h * 0.36, w * 0.18, w * 0.06, '#F4F4F0');
      if (fy !== -1) { rr(c, -w * 0.25, top + h * 0.5, w * 0.5, h * 0.4, w * 0.2); c.fillStyle = '#C9CCCF'; c.fill(); circ(c, fx * w * 0.08, top + h * 0.55, w * 0.06); c.fillStyle = '#23272C'; c.fill(); }
      break;
    }
    case 'astronaut': {
      body('#F1F1EE', 0.4);
      if (fy !== -1) { rr(c, -w * 0.36 + fx * w * 0.05, top + h * 0.14, w * 0.72, h * 0.4, w * 0.2); c.fillStyle = '#344B63'; c.fill(); rr(c, -w * 0.24 + fx * w * 0.05, top + h * 0.2, w * 0.18, h * 0.1, 3); c.fillStyle = 'rgba(255,255,255,0.65)'; c.fill(); }
      else { rr(c, -w * 0.3, top + h * 0.3, w * 0.6, h * 0.45, 4); c.fillStyle = '#C9CDD1'; c.fill(); }
      c.fillStyle = '#E9B86D'; rr(c, -w * 0.1, top + h * 0.64, w * 0.2, h * 0.1, 2); c.fill();
      shade(); break;
    }
    case 'alien': {
      c.strokeStyle = '#7DB860'; c.lineWidth = Math.max(1.5, s * 0.045); c.beginPath(); c.moveTo(-w * 0.18, top + h * 0.05); c.lineTo(-w * 0.3, top - h * 0.25); c.moveTo(w * 0.18, top + h * 0.05); c.lineTo(w * 0.3, top - h * 0.25); c.stroke();
      c.fillStyle = '#E9B86D'; circ(c, -w * 0.3, top - h * 0.27, w * 0.07); c.fill(); circ(c, w * 0.3, top - h * 0.27, w * 0.07); c.fill();
      body('#9AD17A', 0.5);
      if (fy !== -1) { c.fillStyle = '#1C2229'; c.beginPath(); c.ellipse(-w * 0.18 + fx * w * 0.06, top + h * 0.38, w * 0.13, h * 0.17, 0.5, 0, Math.PI * 2); c.fill(); c.beginPath(); c.ellipse(w * 0.18 + fx * w * 0.06, top + h * 0.38, w * 0.13, h * 0.17, -0.5, 0, Math.PI * 2); c.fill(); }
      shade(); break;
    }
    case 'pedestrian': default: {
      const ww = w * 0.72;
      c.fillStyle = '#2E3640'; rr(c, -ww * 0.36, -h * 0.32, ww * 0.3, h * 0.32, 3); c.fill(); rr(c, ww * 0.06, -h * 0.32, ww * 0.3, h * 0.32, 3); c.fill();
      rr(c, -ww / 2, top + h * 0.38, ww, h * 0.4, ww * 0.25); c.fillStyle = '#E9B86D'; c.fill();
      circ(c, 0, top + h * 0.22, w * 0.27); c.fillStyle = '#E7C3A0'; c.fill();
      c.fillStyle = '#3B2E28'; c.beginPath(); c.arc(0, top + h * 0.2, w * 0.28, Math.PI, 0); c.fill();
      if (fy === -1) { circ(c, 0, top + h * 0.22, w * 0.25); c.fillStyle = '#3B2E28'; c.fill(); }
      else eyes(top + h * 0.26, w * 0.1, w * 0.04);
      break;
    }
  }
  c.restore();
}
