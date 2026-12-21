// Environments. Each one changes the generator's choices (what crosses, how often, what blocks the
// way), not just the colours. Rows 0–69 Suburbia, then a new environment every 70 rows.
export const BIOME_SPAN = 70;

export const VEH = {
  car:     { len: 1.25, h: 0.56, name: 'car' },
  taxi:    { len: 1.3,  h: 0.56, name: 'taxi' },
  cab:     { len: 1.3,  h: 0.6,  name: 'black cab' },
  van:     { len: 1.7,  h: 0.62, name: 'van' },
  bus:     { len: 2.6,  h: 0.66, name: 'bus' },
  dd:      { len: 2.7,  h: 0.7,  name: 'double-decker' },
  lorry:   { len: 3.0,  h: 0.68, name: 'lorry' },
  moto:    { len: 0.85, h: 0.36, name: 'motorcycle' },
  bike:    { len: 0.8,  h: 0.32, name: 'bicycle' },
  amb:     { len: 1.6,  h: 0.62, name: 'ambulance' },
  tractor: { len: 1.6,  h: 0.62, name: 'tractor' },
  plough:  { len: 2.1,  h: 0.7,  name: 'snowplough' },
  cart:    { len: 3.4,  h: 0.5,  name: 'baggage train' },
  gsv:     { len: 1.4,  h: 0.56, name: 'service vehicle' },
  abus:    { len: 2.5,  h: 0.64, name: 'airport bus' },
  deliv:   { len: 1.6,  h: 0.62, name: 'delivery van' },
};

// Lane classes: speed and gap multipliers, and whether a lane carries one vehicle only.
export const LANE_CLASS = {
  traffic:   { speed: 1.0,  gap: 1.0 },
  bikes:     { speed: 0.6,  gap: 0.75, types: { bike: 1 } },
  moto:      { speed: 1.45, gap: 1.35, types: { moto: 1 } },
  emergency: { speed: 2.0,  gap: 1,    single: true, types: { amb: 1 } },
  tractor:   { speed: 0.5,  gap: 1.2,  types: { tractor: 1 } },
  plough:    { speed: 0.6,  gap: 1.3,  types: { plough: 1 } },
  carts:     { speed: 0.6,  gap: 1.15, types: { cart: 1 } },
};

const P = (o) => o;
export const BIOMES = [
  P({ id: 'suburbia', name: 'Suburbia',
    pal: { grass: '#8FC58A', grass2: '#86BC81', road: '#353D46', pave: '#C5C9C5', water: '#5FB6DA', park: '#9ACF8F', edge: '#A9B0AA' },
    safe: { grass: 4, park: 2, pave: 1 }, obst: { tree: 4, bush: 4, bench: 1, fence: 1, rock: 1 },
    traffic: { car: 6, taxi: 1, van: 2, bus: 1 }, lanes: { traffic: 8, bikes: 2, emergency: 0.4 },
    groups: { road: 6, rail: 1.4, river: 1.6 }, lightBoost: 0.15, weather: { clear: 8, rain: 2 } }),
  P({ id: 'countryside', name: 'Countryside',
    pal: { grass: '#A6CB84', grass2: '#9DC27C', road: '#4A4D48', pave: '#C9BFA4', water: '#5DB2D6', park: '#B1C792', edge: '#B8AE90' },
    safe: { grass: 5, field: 3 }, obst: { tree: 3, hedge: 3, fence: 3, rock: 2, sheep: 2 },
    traffic: { car: 5, van: 2, lorry: 1 }, lanes: { traffic: 6, tractor: 3, moto: 1 },
    groups: { road: 4, rail: 1, river: 4 }, lightBoost: -1, narrow: true, weather: { clear: 6, fog: 3, rain: 2 } }),
  P({ id: 'london', name: 'London',
    pal: { grass: '#8CC08A', grass2: '#84B782', road: '#30363E', pave: '#BABEBB', water: '#58A8CF', park: '#97B79F', edge: '#9DA39F' },
    safe: { pave: 5, park: 2, platform: 1 }, obst: { bollard: 4, bench: 2, tree: 2, bin: 2 },
    traffic: { cab: 5, dd: 3, car: 2, van: 1 }, lanes: { traffic: 8, bikes: 3, emergency: 0.5 },
    groups: { road: 6, rail: 2.6, river: 1 }, lightBoost: 0.35, tube: true, weather: { clear: 5, rain: 4, fog: 1 } }),
  P({ id: 'downtown', name: 'Downtown',
    pal: { grass: '#90C28C', grass2: '#88B985', road: '#2D333B', pave: '#C0C3C1', water: '#5BAED4', park: '#9BB8A2', edge: '#A6AAA8' },
    safe: { pave: 5, island: 2, park: 1 }, obst: { bollard: 3, bin: 2, planter: 3, bench: 1 },
    traffic: { car: 4, taxi: 3, deliv: 3, bus: 2, lorry: 1 }, lanes: { traffic: 9, moto: 2, emergency: 0.6 },
    groups: { road: 8, rail: 1.6, river: 0.6 }, lightBoost: 0.3, trams: true, islands: true, weather: { clear: 7, rain: 3 } }),
  P({ id: 'winter', name: 'Winter',
    pal: { grass: '#E4EBEE', grass2: '#DCE4E8', road: '#4A545E', pave: '#D3DADD', water: '#86BCD0', park: '#EAF0F2', edge: '#C3CCD1' },
    safe: { snow: 6, pave: 1 }, obst: { pine: 4, snowman: 2, rock: 2, fence: 1 },
    traffic: { car: 5, van: 2, lorry: 1 }, lanes: { traffic: 7, plough: 3 },
    groups: { road: 5, rail: 1.5, river: 2.5 }, lightBoost: 0, ice: true, weather: { snow: 8, fog: 2 } }),
  P({ id: 'airport', name: 'Airport',
    pal: { grass: '#9CC98E', grass2: '#94C087', road: '#555C64', pave: '#8D949B', water: '#5DB0D4', park: '#A5BFA2', edge: '#7F868D' },
    safe: { apron: 4, grass: 3 }, obst: { cone: 4, crate: 2, light: 2 },
    traffic: { gsv: 4, abus: 2, van: 1 }, lanes: { traffic: 6, carts: 4 },
    groups: { road: 5, runway: 2.4, rail: 0.6 }, lightBoost: 0.1, weather: { clear: 7, fog: 2, rain: 1 } }),
];
export const biomeAt = (row) => BIOMES[Math.floor(Math.max(0, row) / BIOME_SPAN) % BIOMES.length];
export const biomeById = (id) => BIOMES.find((b) => b.id === id) || BIOMES[0];
