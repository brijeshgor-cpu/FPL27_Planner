// Flick XI referee: the authoritative half of online play (Phase 6). It runs the same match engine and physics
// as the client, accepts only inputs (piece, angle, power, spin) from the player whose turn it is, simulates the
// flick to rest itself and publishes the result. Clients animate the result; they never decide it.
// No network code here: a Cloudflare Durable Object (see docs/online-architecture.md) or a Node WebSocket
// server wraps it. Pure functions plus a plain-object room, so it can be stored, replayed and tested.
import { createMatch, doFlick, simStep, resolve, forfeit, serialize } from '../src/match.js';
import { snapshot } from '../src/physics.js';
import { PHYSICS_VERSION } from '../src/config.js';

const MAX_SIM_STEPS = 120 * 4 * 12;   // 12 s of simulated time: far beyond any real flick
export const PROTOCOL = 1;

export function createRoom({ size = 5, rules = 'arcade', length = 'ft3', names = ['Home', 'Away'], formations, first = 0 } = {}) {
  const opts = { size, rules, length, mode: 'online', controllers: ['human', 'human'], names, colours: ['#D65B54', '#6EA6DB'], formations, first };
  return { protocol: PROTOCOL, physics: PHYSICS_VERSION, opts, s: createMatch(opts), log: [], seq: 0 };
}

// A move from a client. seq must be the room's current seq (stops replays and double sends).
export function submit(room, team, move) {
  const s = room.s;
  const bad = why => ({ ok: false, why, seq: room.seq });
  if (s.over) return bad('match over');
  if (team !== s.turn) return bad('not your turn');
  if (s.phase !== 'aim') return bad('not ready');
  if (!move || move.seq !== room.seq) return bad('stale move');
  const { id, angle, power } = move, spin = move.spin || 0;
  if (!Number.isInteger(id) || !s.w.bodies[id] || s.w.bodies[id].team !== team) return bad('not your piece');
  for (const v of [angle, power, spin]) if (typeof v !== 'number' || !Number.isFinite(v)) return bad('bad number');
  if (power < 0.035 || power > 1) return bad('power out of range');
  if (Math.abs(spin) > 0.8) return bad('spin out of range');
  if (!doFlick(s, id, angle, power, spin)) return bad('rejected');
  let n = 0;
  while (!simStep(s)) if (++n > MAX_SIM_STEPS) return bad('simulation overrun');
  const out = resolve(s);
  room.log.push({ t: team, id, angle, power, spin });
  room.seq++;
  return { ok: true, seq: room.seq, result: publish(room, out) };
}

// The turn clock ran out on the server: the turn is lost, as in local play.
export function timeout(room, team) {
  const s = room.s;
  if (s.over || team !== s.turn || s.phase !== 'aim') return { ok: false, why: 'not their turn' };
  forfeit(s);
  room.log.push({ t: team, timeout: true });
  room.seq++;
  return { ok: true, seq: room.seq, result: publish(room, null) };
}

export function publish(room, out) {
  const s = room.s;
  return { seq: room.seq, pos: snapshot(s.w), score: s.score.slice(), turn: s.turn, turnFlicks: s.turnFlicks, over: s.over, result: s.result,
    msg: s.msg, goal: out ? out.goal : -1, hash: stateHash(room) };
}

// Hash of the rounded positions and match state: a client compares it with its own to detect a desync.
export function stateHash(room) {
  const s = room.s; let h = 2166136261;
  const mix = v => { h ^= v & 0xffff; h = Math.imul(h, 16777619); h ^= v >>> 16; h = Math.imul(h, 16777619); };
  for (const b of s.w.bodies) { mix(Math.round(b.x * 10)); mix(Math.round(b.y * 10)); }
  mix(s.score[0]); mix(s.score[1]); mix(s.turn); mix(s.flicksUsed);
  return (h >>> 0).toString(16);
}

// Rebuild a match from its move log (replays, disputes, reconnection).
export function replay(opts, log) {
  const room = { protocol: PROTOCOL, physics: PHYSICS_VERSION, opts, s: createMatch(opts), log: [], seq: 0 };
  for (const m of log) {
    const r = m.timeout ? timeout(room, m.t) : submit(room, m.t, { ...m, seq: room.seq });
    if (!r.ok) throw new Error(`replay failed at ${room.seq}: ${r.why}`);
  }
  return room;
}

export const save = room => ({ protocol: room.protocol, physics: room.physics, opts: room.opts, log: room.log, state: serialize(room.s) });
