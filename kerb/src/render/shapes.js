// Cartoon shapes for obstacles and vehicles, drawn plain; sprites.js adds the ink outline.
export const CAR_COLS = ['#E8665A', '#4F94D4', '#F2B94B', '#6CC08A', '#B27FD0', '#F2F0E8', '#4F6275', '#E08A4A'];
export const VEH_COL = { taxi: '#F5C842', cab: '#2A3036', bus: '#3F86C8', dd: '#E0483D', van: '#F1F0EA', amb: '#F6F6F2', tractor: '#4FAE55',
  plough: '#F2902E', gsv: '#F2B94B', abus: '#DDE3E8', deliv: '#B07A50', lorry: '#E6E8E3' };
export const OB_SHADOW = { tree: 0.4, pine: 0.34, bush: 0.4, hedge: 0.44, rock: 0.33, bench: 0.38, fence: 0.3, bollard: 0.16, bin: 0.2, planter: 0.38, sheep: 0.32, snowman: 0.26, cone: 0.17, crate: 0.34, light: 0.14 };

export const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
const ball = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
const rr = (c, x, y, w, h, r, col) => { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const shine = (c, x, y, rx, ry, a = 0.35) => { c.fillStyle = `rgba(255,255,255,${a})`; c.beginPath(); c.ellipse(x, y, rx, ry, -0.5, 0, 7); c.fill(); };

// (X, y) is the cell's top-left; T is the tile size.
export function obstacleShape(c, kind, X, y, T) {
  const cx = X + T / 2, cy = y + T / 2;
  switch (kind) {
    case 'tree':
      rr(c, cx - T * 0.08, cy - T * 0.05, T * 0.16, T * 0.32, T * 0.05, '#8A5A3C');
      ball(c, cx, cy - T * 0.28, T * 0.36, '#4FA25E');
      ball(c, cx - T * 0.2, cy - T * 0.18, T * 0.2, '#4FA25E'); ball(c, cx + T * 0.2, cy - T * 0.16, T * 0.2, '#479854');
      ball(c, cx + T * 0.06, cy - T * 0.4, T * 0.22, '#63B871');
      shine(c, cx - T * 0.12, cy - T * 0.45, T * 0.1, T * 0.06, 0.45); break;
    case 'pine':
      rr(c, cx - T * 0.06, cy + T * 0.04, T * 0.12, T * 0.24, T * 0.04, '#8A5A3C');
      for (let k = 2; k >= 0; k--) { c.fillStyle = k % 2 ? '#3E8A5E' : '#4C9C6C'; c.beginPath(); const w = T * (0.18 + k * 0.1), ty = cy - T * (0.64 - k * 0.2); c.moveTo(cx, ty); c.quadraticCurveTo(cx + w * 0.4, ty + T * 0.2, cx + w, ty + T * 0.38); c.quadraticCurveTo(cx, ty + T * 0.46, cx - w, ty + T * 0.38); c.quadraticCurveTo(cx - w * 0.4, ty + T * 0.2, cx, ty); c.fill(); }
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.moveTo(cx, cy - T * 0.64); c.quadraticCurveTo(cx + T * 0.08, cy - T * 0.52, cx + T * 0.12, cy - T * 0.44); c.quadraticCurveTo(cx, cy - T * 0.4, cx - T * 0.12, cy - T * 0.44); c.quadraticCurveTo(cx - T * 0.08, cy - T * 0.52, cx, cy - T * 0.64); c.fill(); break;
    case 'bush':
      ball(c, cx - T * 0.17, cy + T * 0.02, T * 0.2, '#4C9A58'); ball(c, cx + T * 0.18, cy + T * 0.03, T * 0.19, '#4C9A58');
      ball(c, cx, cy - T * 0.1, T * 0.25, '#5DB069'); shine(c, cx - T * 0.06, cy - T * 0.2, T * 0.08, T * 0.05);
      ball(c, cx + T * 0.1, cy - T * 0.04, T * 0.04, '#F2D16B'); ball(c, cx - T * 0.16, cy + T * 0.06, T * 0.035, '#F08AA0'); break;
    case 'hedge':
      rr(c, X + T * 0.05, cy - T * 0.3, T * 0.9, T * 0.52, T * 0.22, '#4C9A58');
      for (let k = 0; k < 4; k++) ball(c, X + T * (0.18 + k * 0.21), cy - T * 0.28, T * 0.13, '#5DB069');
      shine(c, X + T * 0.25, cy - T * 0.3, T * 0.1, T * 0.04); break;
    case 'rock':
      c.fillStyle = '#9AA1A6'; c.beginPath(); c.moveTo(cx - T * 0.34, cy + T * 0.18); c.quadraticCurveTo(cx - T * 0.36, cy - T * 0.18, cx - T * 0.06, cy - T * 0.26); c.quadraticCurveTo(cx + T * 0.3, cy - T * 0.28, cx + T * 0.34, cy + T * 0.08); c.quadraticCurveTo(cx + T * 0.3, cy + T * 0.22, cx, cy + T * 0.22); c.closePath(); c.fill();
      c.fillStyle = '#B7BDC1'; c.beginPath(); c.ellipse(cx - T * 0.06, cy - T * 0.1, T * 0.18, T * 0.1, -0.2, 0, 7); c.fill(); shine(c, cx - T * 0.12, cy - T * 0.14, T * 0.06, T * 0.03, 0.5); break;
    case 'bench':
      rr(c, X + T * 0.14, cy - T * 0.02, T * 0.07, T * 0.26, 2, '#5E4535'); rr(c, X + T * 0.79, cy - T * 0.02, T * 0.07, T * 0.26, 2, '#5E4535');
      rr(c, X + T * 0.08, cy - T * 0.28, T * 0.84, T * 0.13, T * 0.05, '#C98E55'); rr(c, X + T * 0.08, cy - T * 0.1, T * 0.84, T * 0.13, T * 0.05, '#D99D62'); break;
    case 'fence':
      for (const fx of [0.14, 0.5, 0.86]) { rr(c, X + T * fx - T * 0.05, cy - T * 0.32, T * 0.1, T * 0.48, T * 0.04, '#E6D2AE'); c.fillStyle = '#E6D2AE'; c.beginPath(); c.moveTo(X + T * fx - T * 0.05, cy - T * 0.32); c.lineTo(X + T * fx, cy - T * 0.4); c.lineTo(X + T * fx + T * 0.05, cy - T * 0.32); c.fill(); }
      rr(c, X, cy - T * 0.22, T, T * 0.07, 2, '#D9C39C'); rr(c, X, cy - T * 0.04, T, T * 0.07, 2, '#D9C39C'); break;
    case 'bollard':
      rr(c, cx - T * 0.11, cy - T * 0.34, T * 0.22, T * 0.48, T * 0.1, '#39434D'); rr(c, cx - T * 0.11, cy - T * 0.22, T * 0.22, T * 0.07, 0, '#F2B94B'); shine(c, cx - T * 0.04, cy - T * 0.28, T * 0.03, T * 0.05); break;
    case 'bin':
      rr(c, cx - T * 0.17, cy - T * 0.28, T * 0.34, T * 0.44, T * 0.08, '#4C8C62'); rr(c, cx - T * 0.21, cy - T * 0.34, T * 0.42, T * 0.1, T * 0.05, '#3E7652'); shine(c, cx - T * 0.08, cy - T * 0.16, T * 0.03, T * 0.07); break;
    case 'planter':
      rr(c, X + T * 0.12, cy - T * 0.08, T * 0.76, T * 0.3, T * 0.08, '#C2A788');
      ball(c, cx - T * 0.17, cy - T * 0.16, T * 0.17, '#4C9A58'); ball(c, cx + T * 0.17, cy - T * 0.16, T * 0.17, '#4C9A58'); ball(c, cx, cy - T * 0.26, T * 0.18, '#5DB069');
      ball(c, cx - T * 0.05, cy - T * 0.3, T * 0.04, '#F08AA0'); ball(c, cx + T * 0.15, cy - T * 0.2, T * 0.035, '#F2D16B'); break;
    case 'sheep':
      for (const [dx, dy, r] of [[-0.14, 0, 0.17], [0.06, -0.08, 0.18], [0.1, 0.06, 0.16], [-0.06, 0.08, 0.15], [-0.02, -0.06, 0.18]]) ball(c, cx + T * dx, cy + T * dy, T * r, '#FBFAF5');
      c.fillStyle = '#39414A'; c.beginPath(); c.ellipse(cx + T * 0.28, cy - T * 0.06, T * 0.11, T * 0.13, 0, 0, 7); c.fill();
      ball(c, cx + T * 0.31, cy - T * 0.09, T * 0.03, '#FFFFFF'); break;
    case 'snowman':
      ball(c, cx, cy + T * 0.02, T * 0.22, '#FFFFFF'); ball(c, cx, cy - T * 0.28, T * 0.15, '#FFFFFF');
      ball(c, cx - T * 0.05, cy - T * 0.31, T * 0.025, '#1E2A33'); ball(c, cx + T * 0.05, cy - T * 0.31, T * 0.025, '#1E2A33');
      c.fillStyle = '#F2902E'; c.beginPath(); c.moveTo(cx, cy - T * 0.27); c.lineTo(cx + T * 0.16, cy - T * 0.24); c.lineTo(cx, cy - T * 0.22); c.fill();
      rr(c, cx - T * 0.16, cy - T * 0.17, T * 0.32, T * 0.06, 3, '#E0483D'); break;
    case 'cone':
      c.fillStyle = '#F2902E'; c.beginPath(); c.moveTo(cx - T * 0.03, cy - T * 0.36); c.quadraticCurveTo(cx, cy - T * 0.4, cx + T * 0.03, cy - T * 0.36); c.lineTo(cx + T * 0.17, cy + T * 0.1); c.lineTo(cx - T * 0.17, cy + T * 0.1); c.fill();
      rr(c, cx - T * 0.1, cy - T * 0.14, T * 0.2, T * 0.07, 2, '#FFFFFF'); rr(c, cx - T * 0.23, cy + T * 0.08, T * 0.46, T * 0.07, 3, '#D9721E'); break;
    case 'crate':
      rr(c, X + T * 0.16, cy - T * 0.3, T * 0.68, T * 0.5, T * 0.06, '#C9935C'); c.strokeStyle = '#9C6E42'; c.lineWidth = T * 0.04;
      c.beginPath(); c.moveTo(X + T * 0.2, cy - T * 0.26); c.lineTo(X + T * 0.8, cy + T * 0.16); c.moveTo(X + T * 0.8, cy - T * 0.26); c.lineTo(X + T * 0.2, cy + T * 0.16); c.stroke(); break;
    case 'light':
      rr(c, cx - T * 0.03, cy - T * 0.5, T * 0.06, T * 0.66, 2, '#6E7A84'); ball(c, cx, cy - T * 0.52, T * 0.1, '#FFE08A'); shine(c, cx - T * 0.03, cy - T * 0.55, T * 0.03, T * 0.02, 0.8); break;
    default: ball(c, cx, cy, T * 0.3, '#7A8A7E');
  }
}

// Vehicle body. (X, 0) is the vehicle's left end at the top of its row; w its length.
export function vehicleShape(c, type, X, w, dir, col, hue, T) {
  const small = type === 'bike' || type === 'moto';
  const h = T * (small ? 0.36 : 0.64), top = (T - h) / 2 - T * 0.04;
  const front = dir > 0 ? X + w : X;
  const f = (k) => (dir > 0 ? X + w - k : X + k); // distance k from the front
  if (small) {
    ball(c, X + w * 0.15, T * 0.5, T * 0.11, '#2A3138'); ball(c, X + w * 0.85, T * 0.5, T * 0.11, '#2A3138');
    rr(c, X + w * 0.12, T * 0.46, w * 0.76, T * 0.08, T * 0.04, type === 'moto' ? '#E0483D' : '#4F94D4');
    rr(c, X + w * 0.28, top + h * 0.05, w * 0.44, h * 0.8, h * 0.35, type === 'moto' ? '#39434D' : '#F2B94B');
    ball(c, X + w * 0.5, top + h * 0.02, h * 0.42, '#F1C9A5');
    c.fillStyle = type === 'moto' ? '#E0483D' : '#4FA25E'; c.beginPath(); c.arc(X + w * 0.5, top - h * 0.02, h * 0.44, Math.PI, 0); c.fill();
    shine(c, X + w * 0.42, top - h * 0.2, h * 0.12, h * 0.06, 0.6);
    return;
  }
  // wheels peek out above and below
  const wheel = (x) => { rr(c, x - T * 0.13, top - T * 0.05, T * 0.26, T * 0.14, T * 0.06, '#2A3138'); rr(c, x - T * 0.13, top + h - T * 0.07, T * 0.26, T * 0.14, T * 0.06, '#2A3138'); };
  wheel(X + Math.min(T * 0.32, w * 0.25)); wheel(X + w - Math.min(T * 0.32, w * 0.25));
  if (w > T * 2.2) wheel(X + w * 0.5);
  // body with a darker skirt and a bright top
  rr(c, X, top + T * 0.06, w, h, T * 0.22, shade(col, -0.25));
  rr(c, X, top, w, h, T * 0.22, col);
  const win = '#2B3A4A', glass = (x, y, ww, hh) => { rr(c, x, y, ww, hh, T * 0.08, win); c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.moveTo(x + ww * 0.2, y + hh * 0.15); c.lineTo(x + ww * 0.45, y + hh * 0.15); c.lineTo(x + ww * 0.25, y + hh * 0.85); c.lineTo(x + ww * 0.05, y + hh * 0.85); c.fill(); };
  switch (type) {
    case 'bus': case 'abus': case 'dd': {
      const n = Math.max(2, Math.floor((w - T * 0.5) / (T * 0.46)));
      for (let k = 0; k < n; k++) glass(X + T * 0.22 + k * ((w - T * 0.44) / n), top + h * 0.12, (w - T * 0.44) / n - T * 0.08, h * 0.3);
      if (type === 'dd') for (let k = 0; k < n; k++) rr(c, X + T * 0.22 + k * ((w - T * 0.44) / n), top + h * 0.56, (w - T * 0.44) / n - T * 0.08, h * 0.26, T * 0.06, win);
      else rr(c, X + T * 0.05, top + h * 0.6, w - T * 0.1, h * 0.12, 3, type === 'abus' ? '#4F94D4' : '#F2F0E8');
      break;
    }
    case 'lorry': {
      const cw = T * 0.8, cx2 = dir > 0 ? X + w - cw : X;
      rr(c, cx2, top, cw, h, T * 0.2, '#E0483D');
      glass(dir > 0 ? cx2 + cw * 0.5 : cx2 + cw * 0.12, top + h * 0.14, cw * 0.36, h * 0.72);
      c.fillStyle = 'rgba(0,0,0,0.08)'; for (let k = 1; k < 4; k++) c.fillRect((dir > 0 ? X : X + cw) + k * (w - cw) / 4, top + h * 0.1, 2, h * 0.8);
      break;
    }
    case 'van': case 'deliv': case 'gsv': glass(dir > 0 ? f(w * 0.34) : f(w * 0.06), top + h * 0.14, w * 0.28, h * 0.72); break;
    case 'amb': glass(dir > 0 ? f(w * 0.3) : f(w * 0.04), top + h * 0.14, w * 0.26, h * 0.72); rr(c, X, top + h * 0.4, w, h * 0.16, 0, '#E0483D'); break;
    case 'tractor': {
      const bx = dir > 0 ? X + w * 0.05 : X + w * 0.95 - T * 0.52;
      rr(c, bx, top - h * 0.14, T * 0.52, h * 1.28, T * 0.12, '#2A3138'); ball(c, bx + T * 0.26, T * 0.47, T * 0.1, '#F2B94B');
      glass(X + w * 0.35, top + h * 0.2, w * 0.3, h * 0.6); break;
    }
    case 'plough': rr(c, dir > 0 ? X + w - T * 0.22 : X, top - h * 0.18, T * 0.22, h * 1.36, T * 0.06, '#C7CDD2'); glass(X + w * 0.35, top + h * 0.18, w * 0.28, h * 0.64); break;
    case 'cart': {
      const n = 3, seg = (w - T * 0.6) / n, tug = dir > 0 ? X + w - T * 0.6 : X;
      rr(c, tug, top, T * 0.6, h, T * 0.16, '#F2B94B');
      const BAGS = ['#E8665A', '#4F94D4', '#6CC08A', '#B27FD0'];
      for (let k = 0; k < n; k++) { const sx = (dir > 0 ? X : X + T * 0.6) + k * seg; rr(c, sx + 3, top + h * 0.08, seg - 6, h * 0.84, T * 0.08, '#AEB6BD'); rr(c, sx + 6, top + h * 0.2, seg - 12, h * 0.46, T * 0.06, BAGS[(k + Math.floor(hue * 4)) % 4]); }
      break;
    }
    case 'taxi': case 'cab':
      glass(X + w * 0.24, top + h * 0.16, w * 0.52, h * 0.68);
      rr(c, X + w * 0.4, top + h * 0.38, w * 0.2, h * 0.24, 3, type === 'cab' ? '#F2B94B' : '#2A3138'); break;
    default:
      rr(c, X + w * 0.2, top + h * 0.12, w * 0.6, h * 0.76, T * 0.14, shade(col, 0.18));
      glass(dir > 0 ? X + w * 0.6 : X + w * 0.22, top + h * 0.18, w * 0.18, h * 0.64);
      glass(dir > 0 ? X + w * 0.24 : X + w * 0.62, top + h * 0.22, w * 0.12, h * 0.56);
  }
  shine(c, X + w * 0.3, top + h * 0.12, Math.min(w * 0.18, T * 0.3), h * 0.06, 0.35);
  // round headlights and tail lights
  ball(c, dir > 0 ? front - T * 0.07 : front + T * 0.07, top + h * 0.22, T * 0.06, '#FFF1B8');
  ball(c, dir > 0 ? front - T * 0.07 : front + T * 0.07, top + h * 0.78, T * 0.06, '#FFF1B8');
  const back = dir > 0 ? X + T * 0.06 : X + w - T * 0.06;
  ball(c, back, top + h * 0.22, T * 0.045, '#E0483D'); ball(c, back, top + h * 0.78, T * 0.045, '#E0483D');
}
