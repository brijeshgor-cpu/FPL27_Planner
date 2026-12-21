// Cartoon ink outlines. Shapes are drawn once into an offscreen canvas, then a dark silhouette is
// stamped around them at 12 offsets to give an even outline of any shape. Results are cached, so the
// cost is paid once per sprite and size, not every frame.
import { drawCharacter } from './characters.js';

export const INK = '#1E2A33';
const mk = (w, h) => { const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }); return c; };

export function outlined(w, h, pad, lw, dpr, draw) {
  const W = Math.max(1, Math.ceil((w + pad * 2) * dpr)), H = Math.max(1, Math.ceil((h + pad * 2) * dpr));
  const base = mk(W, H), b = base.getContext('2d');
  b.scale(dpr, dpr); b.translate(pad, pad); draw(b);
  const out = mk(W, H), o = out.getContext('2d'), r = lw * dpr;
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; o.drawImage(base, Math.cos(a) * r, Math.sin(a) * r); }
  o.globalCompositeOperation = 'source-in'; o.fillStyle = INK; o.fillRect(0, 0, W, H);
  o.globalCompositeOperation = 'source-over'; o.drawImage(base, 0, 0);
  return { cv: out, pad, w, h };
}
export class Sprites {
  constructor() { this.m = new Map(); }
  get(key, w, h, pad, lw, dpr, draw) {
    let s = this.m.get(key);
    if (!s) { s = outlined(w, h, pad, lw, dpr, draw); this.m.set(key, s); if (this.m.size > 600) this.m.delete(this.m.keys().next().value); }
    return s;
  }
  clear() { this.m.clear(); }
}
// Draw a sprite with its local origin at (x, y), optionally scaled.
export function blit(c, s, x, y, sx = 1, sy = 1) {
  c.drawImage(s.cv, x - s.pad * sx, y - s.pad * sy, (s.w + 2 * s.pad) * sx, (s.h + 2 * s.pad) * sy);
}

const CHAR = new Sprites();
// Character sprite: origin is the top-left of a 1.6s × 1.9s box whose feet point is (0.8s, 1.75s).
export function characterSprite(id, face, s, dpr) {
  const S = Math.round(s);
  return CHAR.get(`${id}|${face}|${S}|${dpr}`, 1.6 * S, 1.9 * S, 4, Math.max(1.4, S * 0.06), dpr, (b) => drawCharacter(b, id, 0.8 * S, 1.75 * S, S, face, 1));
}
export function drawCharacterInk(c, id, cx, feetY, s, face, sq = 1, alpha = 1, dpr = 2) {
  const sp = characterSprite(id, face, s, dpr), S = Math.round(s);
  const kx = 1 / Math.sqrt(sq), ky = sq;
  const a = c.globalAlpha; c.globalAlpha = alpha;
  blit(c, sp, cx - 0.8 * S * kx, feetY - 1.75 * S * ky, kx, ky);
  c.globalAlpha = a;
}
