// Collision detection shared by the game, the generator's validator and the bots.
import { COLS, PLAYER_HALF, VEH_INSET } from './config.js';
import { occupants, objX } from './lanes.js';

const inset = (lane) => (lane.kind === 'rail' ? 0.02 : VEH_INSET);

// Is a stationary player at centre x hit by anything in this row at time t? margin widens the hitbox.
export function dangerAt(row, x, t, margin = 0) {
  if (!row || (row.kind !== 'road' && row.kind !== 'rail')) return false;
  const lo = x - PLAYER_HALF - margin, hi = x + PLAYER_HALF + margin, ins = inset(row.lane);
  for (const oc of occupants(row.lane, t)) {
    if (oc.x + oc.len - ins > lo && oc.x + ins < hi) return oc;
  }
  return false;
}

// Swept test between t0 and t1 so fast vehicles cannot pass through the player between substeps.
export function sweptHit(row, x, t0, t1) {
  if (!row || (row.kind !== 'road' && row.kind !== 'rail')) return false;
  const lo = x - PLAYER_HALF, hi = x + PLAYER_HALF, lane = row.lane, ins = inset(lane);
  const a = occupants(lane, t0), b = occupants(lane, t1);
  if (lane.kind === 'rail') {
    const s = a[0] || b[0];
    if (!s) return false;
    const xa = a[0] ? a[0].x : b[0].x, xb = b[0] ? b[0].x : a[0].x;
    const l = Math.min(xa, xb) + ins, h = Math.max(xa, xb) + s.len - ins;
    return l < hi && h > lo ? s : false;
  }
  for (let i = 0; i < a.length; i++) {
    const xa = a[i].x, xb = b[i].x;
    if (Math.abs(xa - xb) > 4) { // wrapped off-screen this step
      if (xb + b[i].len - ins > lo && xb + ins < hi) return b[i];
      continue;
    }
    const l = Math.min(xa, xb) + ins, h = Math.max(xa, xb) + a[i].len - ins;
    if (l < hi && h > lo) return a[i];
  }
  return false;
}

// River support: the platform under centre x at time t, or null.
export function supportAt(row, x, t) {
  if (!row || row.kind !== 'river') return null;
  const lane = row.lane;
  for (const o of lane.objs) {
    const ox = objX(lane, o, t);
    if (x >= ox + 0.08 && x <= ox + o.len - 0.08) return o;
  }
  return null;
}
export function drift(row, o, t0, t1) {
  if (!o || !row.lane.speed) return 0;
  let d = objX(row.lane, o, t1) - objX(row.lane, o, t0);
  const L = row.lane.L;
  if (d > L / 2) d -= L; else if (d < -L / 2) d += L;
  return d;
}

export const snap = (x) => Math.min(COLS - 1, Math.max(0, Math.floor(x))) + 0.5;
export const colOf = (x) => Math.min(COLS - 1, Math.max(0, Math.floor(x)));
export const isLand = (row) => row && row.kind !== 'river';
