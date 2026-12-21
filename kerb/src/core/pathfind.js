// Time-aware path search over the analytic world. Used by the generator to prove every section can
// be crossed at human tempo, and by the "advanced pathfinding" test bot.
import { COLS, HOP_TIME, DIR } from './config.js';
import { dangerAt, supportAt, drift, snap, colOf } from './collision.js';

const ORDER = [DIR.UP, DIR.STAY, DIR.LEFT, DIR.RIGHT, DIR.DOWN];

// Apply ice: landing on an ice cell slides one more cell the same way if it's free safe ground.
export function iceSlide(getRow, r, x, a) {
  const R = getRow(r);
  if (!R || !R.ice || !R.ice[colOf(x)] || a === DIR.STAY) return null;
  let nr = r, nx = x;
  if (a === DIR.UP) nr++; else if (a === DIR.DOWN) nr--; else if (a === DIR.LEFT) nx--; else if (a === DIR.RIGHT) nx++;
  if (nx < 0.5 || nx > COLS - 0.5) return null;
  const N = getRow(nr);
  if (!N || N.kind !== 'safe' || N.block[colOf(nx)]) return null;
  return { r: nr, x: nx };
}

// One action of length dt starting at time t. Returns the new {r, x} or null if it dies / is illegal.
export function transition(getRow, r, x, t, a, dt, m) {
  const R = getRow(r);
  if (!R) return null;
  const onRiver = R.kind === 'river';
  let cur = null;
  if (onRiver) { cur = supportAt(R, x, t); if (!cur) return null; }
  if (a === DIR.STAY) {
    if (onRiver) {
      const nx = x + drift(R, cur, t, t + dt);
      if (nx < 0.05 || nx > COLS - 0.05) return null;
      if (!supportAt(R, nx, t + dt)) return null;
      return { r, x: nx };
    }
    for (const s of [t, t + dt * 0.5, t + dt]) if (dangerAt(R, x, s, m)) return null;
    return { r, x };
  }
  const xh = onRiver ? x + drift(R, cur, t, t + HOP_TIME) : x;
  let tr = r, tx = xh;
  if (a === DIR.UP) tr++; else if (a === DIR.DOWN) tr--; else if (a === DIR.LEFT) tx--; else tx++;
  const T = getRow(tr);
  if (!T || T.wall) return null;
  if (T.kind !== 'river') {
    if (tx < 0 || tx > COLS) return null;
    tx = snap(tx);
    if (a === DIR.LEFT || a === DIR.RIGHT) { if (Math.abs(tx - (xh + (a === DIR.LEFT ? -1 : 1))) > 0.51) return null; }
    if (T.block[colOf(tx)]) return null;
  } else if (tx < 0.1 || tx > COLS - 0.1) return null;
  // Still in the departure row for the first half of the hop.
  if (!onRiver && (dangerAt(R, x, t, m) || dangerAt(R, x, t + HOP_TIME * 0.5, m))) return null;
  const tl = t + HOP_TIME;
  if (T.kind === 'river') {
    const ob = supportAt(T, tx, tl);
    if (!ob) return null;
    const nx = tx + drift(T, ob, tl, t + dt);
    if (nx < 0.05 || nx > COLS - 0.05) return null;
    return { r: tr, x: nx };
  }
  for (const s of [t + HOP_TIME * 0.5, tl, t + dt * 0.7, t + dt]) if (dangerAt(T, tx, s, m)) return null;
  const sl = iceSlide(getRow, tr, tx, a);
  if (sl) return sl;
  return { r: tr, x: tx };
}

// Breadth-first search over (row, x, time). Returns {ok, steps, path:[actions]}.
export function search(getRow, r0, x0, t0, goalRow, o = {}) {
  const dt = o.dt ?? 0.22, maxSteps = Math.ceil((o.maxT ?? 16) / dt), m = o.margin ?? 0.1;
  const minRow = o.minRow ?? -1e9, maxRow = o.maxRow ?? goalRow;
  const minRowAt = o.minRowAt; // optional function(time) -> lowest legal row (camera)
  let layer = [{ r: r0, x: x0, prev: null, a: -1 }];
  if (r0 >= goalRow) return { ok: true, steps: 0, path: [] };
  for (let k = 0; k < maxSteps; k++) {
    const t = t0 + k * dt, next = new Map();
    const lowAt = minRowAt ? Math.max(minRow, minRowAt(t + dt)) : minRow;
    for (const s of layer) {
      for (const a of ORDER) {
        const res = transition(getRow, s.r, s.x, t, a, dt, m);
        if (!res || res.r < lowAt || res.r > maxRow) continue;
        const key = res.r * 4096 + Math.round(res.x * 4);
        if (next.has(key)) continue;
        const ns = { r: res.r, x: res.x, prev: s, a };
        if (res.r >= goalRow) {
          const path = [];
          for (let p = ns; p.prev; p = p.prev) path.push(p.a);
          return { ok: true, steps: k + 1, path: path.reverse() };
        }
        next.set(key, ns);
      }
    }
    if (!next.size) return { ok: false, steps: k + 1 };
    layer = [...next.values()];
    if (layer.length > 4000) layer.length = 4000;
  }
  return { ok: false, steps: maxSteps };
}
