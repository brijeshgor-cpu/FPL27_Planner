// Procedural environment generator. Builds the world one segment at a time (a hazard group followed
// by safe ground), then proves the segment can be crossed at human tempo with a time-aware search
// from several start columns and arrival times. Failing segments are regenerated with softer
// settings; nothing unavoidable reaches the player.
import { COLS, MARGIN } from './config.js';
import { makeRng, mix } from './rng.js';
import { params } from './difficulty.js';
import { BIOMES, biomeAt, VEH, LANE_CLASS, BIOME_SPAN } from './biomes.js';
import { search } from './pathfind.js';

const EMPTY = new Uint8Array(COLS);
export const WALL_ROW = Object.freeze({ i: -1, kind: 'safe', type: 'wall', wall: true, block: new Uint8Array(COLS).fill(1), obst: [], biome: 'suburbia' });

const URBAN = { bollard: 4, bench: 2, bin: 2 };

function safeRow(i, biome, type, rng, p, o = {}) {
  const block = new Uint8Array(COLS), obst = [];
  let n = o.noObst ? 0 : rng.int(0, p.obstMax);
  if (o.edgesOnly) n = rng.int(0, 2);
  const kinds = type === 'island' ? { bollard: 1 } : type === 'platform' ? { bench: 2, bin: 1 } :
    (type === 'pave' && biome.id !== 'london' && biome.id !== 'downtown') ? URBAN : biome.obst;
  for (let k = 0; k < n * 3 && obst.length < n; k++) {
    const c = o.edgesOnly ? rng.pick([0, 1, COLS - 2, COLS - 1]) : rng.int(0, COLS - 1);
    if (block[c]) continue;
    block[c] = 1; obst.push({ c, kind: rng.weighted(kinds), v: rng() });
  }
  let ice = null;
  if (biome.ice && type === 'snow' && rng.chance(0.55)) {
    ice = new Uint8Array(COLS);
    const m = rng.int(1, 3);
    for (let k = 0; k < m; k++) { const c = rng.int(0, COLS - 1); if (!block[c]) ice[c] = 1; }
  }
  return { i, kind: 'safe', type, biome: biome.id, block, obst, ice, deco: rng() };
}

function fill(rng, L, gMin, gMax, pickType, lenOf) {
  const objs = [];
  let x = rng.range(0, 2), id = 0;
  for (;;) {
    const type = pickType(), len = lenOf(type);
    if (x + len + gMin > L) break;
    objs.push({ x0: x, len, type, id: id++, hue: rng() });
    x += len + rng.range(gMin, gMax);
  }
  return objs;
}

function roadLane(rng, p, biome, dir, cls, sm = 1) {
  const c = LANE_CLASS[cls] || LANE_CLASS.traffic;
  const speed = rng.range(p.speedLo, p.speedHi) * c.speed * sm;
  if (c.single) {
    const L = rng.int(34, 46);
    return { kind: 'road', cls, dir, speed, L, objs: [{ x0: rng.range(0, L), len: VEH.amb.len, type: 'amb', id: 0, hue: 0 }], light: null };
  }
  const types = c.types || biome.traffic;
  const gMin = p.gapMin * c.gap + speed * 0.16, gMax = Math.max(gMin + 0.8, p.gapMax * c.gap + speed * 0.22);
  let L = rng.int(20, 26);
  let objs = fill(rng, L, gMin, gMax, () => rng.weighted(types), (t) => VEH[t].len);
  if (!objs.length) objs = [{ x0: 0, len: VEH.car.len, type: 'car', id: 0, hue: rng() }];
  const last = objs[objs.length - 1];
  L = Math.max(L, last.x0 + last.len + gMin);
  return { kind: 'road', cls, dir, speed, L, objs, light: null };
}

function railLane(rng, p, dir, sub) {
  let speed, len, warn = p.trainWarn, freight = false;
  if (sub === 'tram') { speed = rng.range(4.6, 6.2); len = 4.4; warn = 1.5; }
  else if (sub === 'plane') { speed = rng.range(6.5, 8.5); len = 5.6; warn = 2.6; }
  else if (sub === 'tube') { speed = rng.range(22, 30); len = rng.int(9, 11); }
  else { freight = rng.chance(0.25); speed = freight ? rng.range(8, 10.5) : rng.range(22, 30); len = freight ? rng.int(15, 20) : rng.int(10, 13); }
  const travel = (COLS + 2 * MARGIN + len) / speed;
  const P = rng.range(p.trainPeriod[0], p.trainPeriod[1]) + travel + warn;
  return { kind: 'rail', sub, freight, dir, speed, len, P, off: rng.range(0, P), warn };
}

function riverLane(rng, p, dir, style) {
  if (style === 'lily') {
    const objs = [];
    let c = rng.int(0, 1);
    while (c < COLS) { objs.push({ x0: c, len: 1, type: 'lily', id: objs.length, hue: rng() }); c += rng.chance(0.55) ? 1 : 2; }
    return { kind: 'river', style, dir: 0, speed: 0, L: COLS, objs };
  }
  const boat = style === 'boat';
  const speed = boat ? rng.range(1.5, 2.3) * (1 + 0.3 * Math.min(1, p.d)) : rng.range(0.8, 1.5) * (1 + 0.45 * Math.min(1, p.d));
  const gMin = boat ? 2.2 : 1.3, gMax = boat ? 4 : 2.2 + 1.4 * Math.min(1, p.d);
  let L = rng.int(20, 25);
  const objs = fill(rng, L, gMin, gMax, () => (boat ? 'boat' : 'log'), (t) => (t === 'boat' ? 2 : rng.int(p.logLen[0], p.logLen[1])));
  const last = objs[objs.length - 1];
  L = Math.max(L, last.x0 + last.len + gMin);
  return { kind: 'river', style, dir, speed, L, objs };
}

// ---- hazard groups (arrays of row specs: {kind, type, lane} or {safe:'island'}) ----
function roadGroup(rng, p, biome) {
  let n = rng.int(1, p.maxLanes);
  if (biome.narrow) n = Math.min(n, rng.chance(0.7) ? 2 : 3);
  const d0 = rng.chance(0.5) ? 1 : -1;
  let style = 'twoway';
  if (n >= 4 && p.e >= 151 && rng.chance(0.4)) style = 'motorway';
  else if (n >= 2 && n <= 4 && rng.chance(Math.max(0, p.lightChance + biome.lightBoost))) style = rng.chance(0.5) ? 'junction' : 'crossing';
  else if (n >= 2 && rng.chance(0.35)) style = 'oneway';
  const specs = [];
  const half = Math.ceil(n / 2);
  for (let k = 0; k < n; k++) {
    const dir = style === 'oneway' ? d0 : (n === 2 ? (k === 0 ? d0 : -d0) : (k < half ? d0 : -d0));
    let cls = 'traffic';
    if (style !== 'motorway' && (n === 1 || k === 0 || k === n - 1) && rng.chance(0.45)) cls = rng.weighted(biome.lanes);
    const lane = roadLane(rng, p, biome, dir, cls, style === 'motorway' ? 1.3 : 1);
    specs.push({ kind: 'road', type: 'road', lane, style });
  }
  if (style === 'crossing' || style === 'junction') {
    const g = rng.range(3.2, 4.8), s = 0.7, r = rng.range(2.4, 3.4), off = rng.range(0, 12), C = g + 2 * s + r;
    specs.forEach((sp, k) => {
      const opp = style === 'junction' && sp.lane.dir !== d0;
      sp.lane.light = { g, s, r, off: opp ? off + C / 2 : off };
      sp.lane.speed = Math.min(sp.lane.speed, p.speedHi * 0.9);
    });
  }
  if (biome.trams && rng.chance(0.35)) specs.splice(rng.int(0, specs.length), 0, { kind: 'rail', type: 'tram', lane: railLane(rng, p, rng.chance(0.5) ? 1 : -1, 'tram') });
  if ((style === 'motorway' && n >= 5) || (biome.islands && specs.length >= 4)) specs.splice(Math.floor(specs.length / 2), 0, { safe: 'island' });
  return { specs, style };
}
function railGroup(rng, p, biome) {
  const n = p.e < 76 ? 1 : rng.int(1, p.e < 251 ? 2 : 3);
  const sub = biome.tube ? 'tube' : 'train';
  const specs = [];
  for (let k = 0; k < n; k++) specs.push({ kind: 'rail', type: 'rail', lane: railLane(rng, p, rng.chance(0.5) ? 1 : -1, sub) });
  return { specs, style: 'rail' };
}
function riverGroup(rng, p) {
  const n = rng.int(1, p.riverRows);
  const specs = [];
  let dir = rng.chance(0.5) ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const style = rng.weighted(p.e < 151 ? { log: 6, lily: 2, boat: 1 } : { log: 5, lily: 2, boat: 2 });
    specs.push({ kind: 'river', type: 'river', lane: riverLane(rng, p, dir, style) });
    dir = -dir;
  }
  return { specs, style: 'river' };
}
function runwayGroup(rng, p) {
  const lane = railLane(rng, p, rng.chance(0.5) ? 1 : -1, 'plane');
  return { specs: [{ kind: 'rail', type: 'runway', lane, part: 0 }, { kind: 'rail', type: 'runway', lane, part: 1 }], style: 'runway' };
}

function soften(p, k) {
  if (!k) return p;
  const f = Math.pow(0.85, k);
  return { ...p, speedLo: p.speedLo * f, speedHi: p.speedHi * f, gapMin: p.gapMin / f, gapMax: p.gapMax / f,
    maxLanes: Math.max(1, p.maxLanes - k), riverRows: Math.max(1, p.riverRows - k), logLen: [3, 4],
    trainWarn: p.trainWarn + 0.2 * k, allowMixed: false, lightChance: p.lightChance };
}

export class Generator {
  constructor(seed, mode) {
    this.seed = seed >>> 0;
    this.mode = mode;
    this.seg = 0;
    this.gid = 0;
    this.stats = { segments: 0, retries: 0, fallbacks: 0 };
  }
  weatherFor(row) {
    const block = Math.floor(Math.max(0, row) / BIOME_SPAN);
    const biome = BIOMES[block % BIOMES.length];
    if (row < 100) return 'clear';
    return makeRng(mix(this.seed, 777, block)).weighted(biome.weather);
  }
  startRows() {
    const rng = makeRng(mix(this.seed, 1));
    const b = BIOMES[0], p = params(0, this.mode);
    const rows = [];
    for (let i = 0; i < 4; i++) rows.push(safeRow(i, b, i === 0 ? 'grass' : rng.weighted(b.safe), rng, p, { edgesOnly: i > 0, noObst: i === 0 }));
    return rows;
  }
  // Build the next segment above `prev` (a safe row).
  segment(prev) {
    const segIndex = this.seg++;
    this.stats.segments++;
    for (let attempt = 0; attempt < 6; attempt++) {
      const rng = makeRng(mix(this.seed, 1000 + segIndex, attempt));
      const rows = this.build(rng, prev, soften(params(prev.i + 1, this.mode), attempt));
      if (validate(prev, rows.rows, rng)) { if (attempt) this.stats.retries += attempt; return rows; }
    }
    this.stats.fallbacks++;
    const rng = makeRng(mix(this.seed, 1000 + segIndex, 99));
    return this.build(rng, prev, soften(params(prev.i + 1, this.mode), 4), true);
  }
  build(rng, prev, p, simple = false) {
    const start = prev.i + 1, biome = biomeAt(start);
    let groups = [];
    const w = {};
    for (const k in biome.groups) w[k] = biome.groups[k];
    if (!p.allowRail) { delete w.rail; delete w.runway; }
    if (!p.allowRiver) delete w.river;
    if (w.road) w.road *= 1 + p.roadBias * 3;
    const pickKind = () => (Object.keys(w).length ? rng.weighted(w) : 'road');
    const make = (k) => k === 'rail' ? railGroup(rng, p, biome) : k === 'river' ? riverGroup(rng, p) : k === 'runway' ? runwayGroup(rng, p) : roadGroup(rng, p, biome);
    if (simple) {
      groups.push({ specs: [{ kind: 'road', type: 'road', lane: roadLane(rng, { ...p, speedLo: 1.2, speedHi: 1.6, gapMin: 4.5, gapMax: 7 }, biome, 1, 'traffic') }], style: 'twoway' });
    } else {
      groups.push(make(pickKind()));
      if (p.allowMixed && rng.chance(p.advanced ? 0.5 : 0.3)) {
        const firstIsRoad = !['rail', 'river', 'runway'].includes(groups[0].style);
        const k2 = firstIsRoad ? (w.river && rng.chance(0.5) ? 'river' : w.rail ? 'rail' : 'river') : 'road';
        if (k2 === 'road' || w[k2]) groups.push(make(k2));
      }
    }
    const gid = ++this.gid;
    const rows = [];
    let i = start;
    const kinds = new Set();
    let hazards = 0, motorway = false;
    for (const g of groups) {
      if (g.style === 'motorway') motorway = true;
      for (const sp of g.specs) {
        if (sp.safe) { rows.push(safeRow(i++, biome, sp.safe, rng, p, { noObst: rng.chance(0.5) })); continue; }
        kinds.add(sp.kind);
        hazards++;
        rows.push({ i: i++, kind: sp.kind, type: sp.type, lane: sp.lane, part: sp.part || 0, style: g.style, biome: biome.id, block: EMPTY, g: gid });
      }
    }
    const nSafe = rng.int(p.safeMin, Math.max(p.safeMin, p.safeMax));
    const after = groups[groups.length - 1].style;
    for (let k = 0; k < nSafe; k++) {
      let type = rng.weighted(biome.safe);
      if (k === 0 && after === 'rail' && biome.id !== 'countryside' && rng.chance(0.5)) type = 'platform';
      if (type === 'platform' && after !== 'rail') type = 'pave';
      rows.push(safeRow(i++, biome, type, rng, p));
    }
    const group = { id: gid, start, end: start + rows.length - nSafe - 1, hazards, kinds: [...kinds], style: groups.map((g) => g.style).join('+'),
      difficult: hazards >= 4 || kinds.size >= 2 || motorway || (kinds.has('river') && hazards >= 3), biome: biome.id };
    return { rows, group };
  }
}

// Prove the segment is crossable from several start columns and arrival times.
export function validate(prev, rows, rng) {
  const base = prev.i;
  const get = (i) => (i === base ? prev : i > base && i <= base + rows.length ? rows[i - base - 1] : null);
  const goal = rows[rows.length - 1].i;
  const free = [];
  for (let c = 0; c < COLS; c++) if (!prev.block[c]) free.push(c);
  if (!free.length) return false;
  const starts = [...new Set([free[0], free[free.length >> 1], free[free.length - 1]])];
  const maxT = 7 + rows.length * 2.4;
  for (let k = 0; k < 3; k++) {
    const t0 = rng.range(0, 240);
    for (const c of starts) {
      if (!search(get, base, c + 0.5, t0, goal, { dt: 0.24, maxT, margin: 0.1, minRow: base }).ok) return false;
    }
  }
  return true;
}
