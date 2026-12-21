// Every physical and tuning constant lives here. Units are SI (m, kg, s, rad) unless the name says otherwise.
// Change a value, bump VERSION, re-run `npm test` and `npm run balance`, and log it in CHANGELOG.md.
export const VERSION = '0.1.0';

export const PHYSICS = {
  hz: 240,               // fixed simulation rate; rendering interpolates between ticks
  maxImpactsPerStep: 12, // time-of-impact events handled inside one tick before the jam rule applies
  slop: 1e-4,            // distance at which two surfaces count as touching
  gravity: 9.81,
  ball: {
    mass: 0.16,
    radius: 0.065,       // drawn at exactly this size; larger than a real ball (0.036) so it reads on a phone
    drag: 0.012,         // a = -drag * |v| * v
    magnus: 0.0045,      // a = magnus * spin x v
    spinDecay: 0.15,     // fraction of spin lost per second in the air
    restSpeed: 0.3,      // rolling slower than this is "at rest"
  },
  pitch: {
    restitution: 0.75, restitutionSpeedLoss: 0.009, // e falls slightly with impact speed
    friction: 0.22, rollingDecel: 2, settleSpeed: 0.35, // below settleSpeed a bounce dies into a roll
  },
  bat: {
    mass: 1.2,
    inertia: 0.085,      // about the centre of mass
    com: 0.5,            // distance from the grip towards the toe
    handleTop: -0.13, handleEnd: 0.25, handleRadius: 0.02,
    bladeStart: 0.29, bladeEnd: 0.81, bladeRadius: 0.05, // capsule: toe tip is bladeEnd + bladeRadius
    friction: 0.28,
    // restitution along the blade: a smooth bump centred on the sweet spot
    sweetSpot: 0.58, sweetWidth: 0.17, restitutionPeak: 0.56, restitutionEdge: 0.2, handleRestitution: 0.16,
    restitutionSpeedLoss: 0.004,
  },
  // The hands. A damped spring asks for an acceleration; the force and torque it takes are capped, so the bat lags
  // and carries momentum. Torque fades as the bat nears maxAngSpeed, as muscle power does.
  hands: {
    angleFreq: 34, angleDamp: 1.0, maxTorque: 95, maxAngSpeed: 19,
    gripFreq: 30, gripDamp: 1.0, maxForce: 330,
  },
  stance: {
    x: 1.22, y: 0.94,           // grip at guard
    reachX: 0.34, reachBack: 0.26, reachY: 0.3, // how far a full stick deflection moves the hands
    pivot: 0.62, stickGain: 1.5,  // see Bat.setStick: height of the pivot above centre, sideways gain
    toeClearance: 0.012,
  },
  wicket: {
    x: 0, height: 0.711, spacing: 0.085, stumpRadius: 0.018, stumpMass: 0.5,
    groundStiffness: 26, groundDamping: 0.35, looseAngle: 0.22, // past looseAngle the ground lets go
    restitution: 0.35, friction: 0.3,
    bailLift: 0.016, bailRadius: 0.014, bailMass: 0.03, bailDislodge: 0.45, // stump-top or ball speed that lifts a bail
  },
};

// Pitch conditions only change the numbers above. Endless always uses "standard".
export const PITCHES = {
  standard: { name: 'Standard', note: 'True and consistent' },
  green: { name: 'Green', note: 'More seam movement', seam: 2.2 },
  hard: { name: 'Hard', note: 'Faster, higher bounce', restitution: 0.82, friction: 0.17 },
  dry: { name: 'Dry', note: 'Grips and turns', friction: 0.36, spin: 1.5 },
  damp: { name: 'Damp', note: 'Slower off the surface', restitution: 0.64, friction: 0.4 },
  worn: { name: 'Worn', note: 'Uneven bounce', bounceVar: 3 },
};

// The playing area. Zones line its left, top and right edges; the ground is y = 0.
export const FIELD = { left: -1.7, right: 9.6, top: 4.35, strip: 0.24, releaseX: 9.1, creaseX: 1.22 };

// Zones run along each edge from a to b (metres along that edge).
export const ZONES = [
  { edge: 'left', a: 0, b: 0.75, type: 'one' },
  { edge: 'left', a: 0.75, b: 4.35, type: 'out' },
  { edge: 'top', a: -1.7, b: 4.6, type: 'out' },
  { edge: 'top', a: 4.6, b: 6.3, type: 'six' },
  { edge: 'top', a: 6.3, b: 8.1, type: 'out' },
  { edge: 'top', a: 8.1, b: 9.6, type: 'six' },
  { edge: 'right', a: 3.3, b: 4.35, type: 'six' },
  { edge: 'right', a: 2.3, b: 3.3, type: 'out' },
  { edge: 'right', a: 0.5, b: 2.3, type: 'four' },
  { edge: 'right', a: 0, b: 0.5, type: 'one' },
];
export const ZONE_TYPES = {
  out: { label: 'OUT', runs: 0, color: '#EAC741' },
  six: { label: '6', runs: 6, color: '#D8453B' },
  four: { label: '4', runs: 4, color: '#E88A35' },
  one: { label: '1', runs: 1, color: '#58A55C' },
};

export const BOWLING = {
  // Cricket-equivalent mph to simulation m/s. The pitch on screen is about 8 m, not 20, so pace is scaled by
  // distance: the time a batter has stays close to the real thing.
  mphToSim: 0.447 * 0.335,
  minMph: 45, maxMph: 95,
  minReaction: 0.5,       // seconds from release to the crease
  maxCreaseHeight: 1.95,  // above this no batter could reach it
  attempts: 60,
};

export const RULES = {
  maxStruckTime: 7, maxBallTime: 9, // seconds before a ball is called dead
  replaySeconds: 2.6,
};

export function clone(o) { return JSON.parse(JSON.stringify(o)); }
