// Traffic, railway and river engines. Every moving object's position is an analytic function of
// world time, so the simulation is deterministic, frame-rate independent and can be searched ahead
// by the generator's validator and by test bots.
import { COLS, MARGIN } from './config.js';

const wrap = (v, L) => { v %= L; return v < 0 ? v + L : v; };

// Traffic lights: the lane's "flow clock" runs at speed 1 on green, eases to 0 on amber,
// stops on red and eases back up. Positions use the integrated clock, so vehicles decelerate
// and accelerate smoothly instead of teleporting.
export function flow(light, t) {
  if (!light) return t;
  const { g, s, r, off } = light;
  const C = g + 2 * s + r, tt = t + off;
  const n = Math.floor(tt / C);
  let p = tt - n * C, F = n * (g + s);
  if (p < g) return F + p;
  F += g; p -= g;
  if (p < s) return F + p - (p * p) / (2 * s);
  F += s / 2; p -= s;
  if (p < r) return F;
  p -= r;
  return F + (p * p) / (2 * s);
}
// 'go' | 'amber' | 'stop' | 'start', plus seconds until the phase changes.
export function lightPhase(light, t) {
  const { g, s, r, off } = light;
  const C = g + 2 * s + r;
  let p = wrap(t + off, C);
  if (p < g) return { ph: 'go', left: g - p };
  p -= g; if (p < s) return { ph: 'amber', left: s - p };
  p -= s; if (p < r) return { ph: 'stop', left: r - p };
  p -= r; return { ph: 'start', left: s - p };
}

// Road vehicles and river platforms on a looping lane.
export function objX(lane, o, t) {
  if (!lane.speed) return o.x0;
  return wrap(o.x0 + lane.dir * lane.speed * flow(lane.light, t), lane.L) - MARGIN;
}

// Trains, trams and aircraft: one vehicle crossing on a timetable with a warning beforehand.
export function trainState(lane, t) {
  const c = wrap(t + lane.off, lane.P);
  const travel = COLS + 2 * MARGIN + lane.len;
  if (c < lane.warn) return { active: false, warning: true, eta: lane.warn - c };
  const dist = (c - lane.warn) * lane.speed;
  if (dist < travel) {
    const x = lane.dir > 0 ? -MARGIN + dist - lane.len : COLS + MARGIN - dist;
    return { active: true, warning: true, x, len: lane.len, eta: 0 };
  }
  return { active: false, warning: false, eta: lane.P - c + lane.warn };
}

// Everything solid in a lane at time t: [{x, len, o}]
export function occupants(lane, t) {
  if (!lane) return [];
  if (lane.kind === 'rail') {
    const s = trainState(lane, t);
    return s.active ? [{ x: s.x, len: s.len, o: lane }] : [];
  }
  return lane.objs.map((o) => ({ x: objX(lane, o, t), len: o.len, o }));
}
