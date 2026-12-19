// Shared helpers for the simulation. No DOM access anywhere in js/engine.
import { StateRng } from './rng.js';

export const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
export const round1 = v => Math.round(v * 10) / 10;
export const sigmoid = x => 1 / (1 + Math.exp(-x));
export const rng = s => (s._r && s._r.h === s ? s._r : (Object.defineProperty(s, '_r', { value: new StateRng(s), enumerable: false, configurable: true, writable: true }), s._r));

// Soft limits: a push towards an extreme loses force as the value approaches it,
// so indicators rarely pin at 0 or 100 and recovery is always possible.
export function nudge(v, d) {
  if (d > 0) d *= Math.min(1, (100 - v) / 40 + 0.1);
  else d *= Math.min(1, v / 40 + 0.1);
  return clamp(v + d);
}

// Every change worth explaining goes into the log, which the diagnostics view and
// the outcome screen read. key, delta and a plain-words cause.
export function note(s, key, d, cause) {
  if (!d || Math.abs(d) < 0.05) return;
  s.log.push({ t: s.turn, k: key, d: Math.round(d * 100) / 100, c: cause });
  if (s.log.length > 600) s.log.splice(0, s.log.length - 600);
}

export const IND_KEYS = ['approval', 'economy', 'loyalty', 'services', 'stability', 'influence'];
export const SVC_KEYS = ['health', 'education', 'transport', 'housing', 'safety', 'environment'];
export const IND_LABEL = { approval: 'Public approval', economy: 'Economy', loyalty: 'Party loyalty', services: 'Public services', stability: 'Social stability', influence: 'Global influence' };
export const SVC_LABEL = { health: 'Healthcare', education: 'Education', transport: 'Transport', housing: 'Housing', safety: 'Public safety', environment: 'Environment' };

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dateOf = s => ({ month: (s.startMonth + s.turn) % 12, year: s.startYear + Math.floor((s.startMonth + s.turn) / 12) });
export const dateLabel = s => { const d = dateOf(s); return `${MONTHS[d.month]} ${d.year}`; };

// Money: scenario costs are written for a 2,000bn economy and scaled to this country's GDP.
export const scaleBn = (s, bn) => bn * s.econ.gdp / 2000;
export const fmtBn = v => (Math.abs(v) >= 100 ? Math.round(v) : round1(v)) + 'bn';
