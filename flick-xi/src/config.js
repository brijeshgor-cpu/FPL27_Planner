// Flick XI: match and format configuration. Pure data, no DOM.
// Physics version: bump when anything here changes outcomes (Daily Finish puzzles pin it).
export const PHYSICS_VERSION = 2;   // v2: smoother glide (more drag, less constant braking)

// Each format is balanced on its own: pitch, disc size, goal width and box size differ.
// Units are pitch units (about 1 unit = 1 CSS px on a 600px-wide pitch).
export const FORMATS = {
  3: {
    size: 3, W: 560, H: 860,
    discR: 36, ballR: 13, postR: 6,
    goalW: 196, goalD: 46,          // goal ~2.7 disc diameters
    boxW: 300, boxH: 96,            // goal area (box limit rule)
    circleR: 74, penW: 380, penH: 190,
    maxV: 1500,                     // max disc launch speed (units/s)
    pullMax: 150,                   // pull distance for full power
    boxLimit: 1,                    // outfield pieces allowed to rest in own goal area
    kickD: [70, 130],               // kick-off: min distance from the ball [kicking team, receiving team]
    penSpot: 1.0,                   // penalty spot distance as a share of the penalty area depth
  },
  5: {
    size: 5, W: 620, H: 980,
    discR: 31, ballR: 12, postR: 6,
    goalW: 206, goalD: 44,          // goal ~3.3 disc diameters (more defenders)
    boxW: 310, boxH: 92,
    circleR: 80, penW: 420, penH: 200,
    maxV: 1550,
    pullMax: 150,
    boxLimit: 1,
    kickD: [130, 74],
    penSpot: 0.75,
  },
};

// Material and friction. Ball is much lighter than discs.
export const MAT = {
  // Deceleration = k*speed + mu. More of it from k (proportional) and less from mu (constant) gives a smooth
  // ease-out glide instead of an even brake and a sudden halt. Tuned so reach stays close to v1.
  disc: { m: 1.0, k: 1.6, mu: 110 },    // full-power disc: ~800 units in ~1.9 s (v1: 850 in 1.7 s)
  ball: { m: 0.26, k: 1.2, mu: 85 },
  eDiscDisc: 0.78, eDiscBall: 0.86, eWallDisc: 0.55, eWallBall: 0.72, eNet: 0.15, ePost: 0.6,
  maxBallV: 2700,
  stopV: 3,
};

// Formation positions for the home team (bottom half, attacking up), as fractions of W and H.
// Away is mirrored. Notation excludes the goalkeeper.
const GK = { role: 'GK', x: 0.5, y: 0.935, n: 1 };
export const FORMATIONS = {
  3: {
    '1-1': { name: 'Balanced', p: [GK, { role: 'DEF', x: 0.5, y: 0.78, n: 4 }, { role: 'STR', x: 0.42, y: 0.585, n: 9 }] },
    '2-0': { name: 'Defensive', p: [GK, { role: 'DEF', x: 0.3, y: 0.77, n: 4 }, { role: 'DEF', x: 0.7, y: 0.77, n: 5 }] },
    '0-2': { name: 'Attacking', p: [GK, { role: 'STR', x: 0.32, y: 0.6, n: 9 }, { role: 'STR', x: 0.68, y: 0.6, n: 10 }] },
  },
  5: {
    '2-1-1': { name: 'Balanced', p: [GK, { role: 'DEF', x: 0.27, y: 0.8, n: 4 }, { role: 'DEF', x: 0.73, y: 0.8, n: 5 }, { role: 'MID', x: 0.5, y: 0.69, n: 8 }, { role: 'STR', x: 0.44, y: 0.585, n: 9 }] },
    '1-2-1': { name: 'Possession', p: [GK, { role: 'DEF', x: 0.5, y: 0.81, n: 4 }, { role: 'MID', x: 0.27, y: 0.68, n: 6 }, { role: 'MID', x: 0.73, y: 0.68, n: 8 }, { role: 'STR', x: 0.44, y: 0.585, n: 9 }] },
    '1-1-2': { name: 'Attacking', p: [GK, { role: 'DEF', x: 0.5, y: 0.8, n: 4 }, { role: 'MID', x: 0.5, y: 0.69, n: 8 }, { role: 'STR', x: 0.3, y: 0.6, n: 9 }, { role: 'STR', x: 0.7, y: 0.6, n: 10 }] },
    '3-0-1': { name: 'Defensive', p: [GK, { role: 'DEF', x: 0.22, y: 0.79, n: 2 }, { role: 'DEF', x: 0.5, y: 0.81, n: 4 }, { role: 'DEF', x: 0.78, y: 0.79, n: 5 }, { role: 'STR', x: 0.44, y: 0.6, n: 9 }] },
    '2-0-2': { name: 'Wide play', p: [GK, { role: 'DEF', x: 0.3, y: 0.8, n: 4 }, { role: 'DEF', x: 0.7, y: 0.8, n: 5 }, { role: 'WNG', x: 0.16, y: 0.61, n: 7 }, { role: 'WNG', x: 0.84, y: 0.61, n: 11 }] },
    '0-3-1': { name: 'High press', p: [GK, { role: 'MID', x: 0.2, y: 0.68, n: 6 }, { role: 'MID', x: 0.5, y: 0.7, n: 8 }, { role: 'MID', x: 0.8, y: 0.68, n: 10 }, { role: 'STR', x: 0.44, y: 0.585, n: 9 }] },
  },
};
export const DEFAULT_FORMATION = { 3: '1-1', 5: '2-1-1' };

// Tactical/Career attributes: small, physical, visible. Arcade uses NEUTRAL for every piece.
// r: radius x, m: mass x, mu/k: friction x, v: max launch speed x, curve: pull-to-power exponent.
export const NEUTRAL = { r: 1, m: 1, mu: 1, k: 1, v: 1, curve: 1 };
export const ATTR = {
  GK: { r: 1.08, m: 1.15, mu: 1, k: 1, v: 0.95, curve: 1, label: 'Slightly larger' },
  DEF: { r: 1, m: 1.28, mu: 1, k: 1, v: 0.97, curve: 1, label: 'Heavier, harder to move' },
  MID: { r: 1, m: 1, mu: 1, k: 1, v: 1, curve: 1.45, label: 'Finer control at low power' },
  WNG: { r: 0.96, m: 0.86, mu: 0.85, k: 0.92, v: 1, curve: 1, label: 'Lighter, travels further' },
  STR: { r: 1, m: 1, mu: 1, k: 1, v: 1.08, curve: 1, label: '+8% max shot power' },
  ALL: { ...NEUTRAL, label: 'Balanced' },
};

export const MATCH_LENGTHS = {
  ft1: { label: 'First to 1', goals: 1, flicks: 16 },
  ft3: { label: 'First to 3', goals: 3, flicks: 30 },
  ft5: { label: 'First to 5', goals: 5, flicks: 44 },
  f20: { label: '20 flicks', goals: 0, flicks: 20 },
  t3: { label: '3 minutes', goals: 0, flicks: 0, seconds: 180 },
};

export const DIFFICULTIES = ['Beginner', 'Amateur', 'Professional', 'World Class', 'Legendary'];
export const AI_CLUBS = ['Riverside Rovers', 'Northgate Athletic', 'Harbour City', 'Real Meridian', 'Inter Aurora'];

export const COLOURS = [
  ['Red', '#D65B54'], ['Sky', '#6EA6DB'], ['Gold', '#EAC781'], ['White', '#E8ECEE'],
  ['Charcoal', '#3A4049'], ['Violet', '#A48AD6'], ['Orange', '#E88A45'], ['Teal', '#3FB6A8'],
];

export const TURN_SECONDS = 20;
