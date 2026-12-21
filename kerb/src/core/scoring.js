// Scoring, momentum multiplier and near-miss streaks. Distance is tracked separately from score.
export const TIERS = [
  { at: 0,  mult: 1,   name: 'Normal' },
  { at: 8,  mult: 1.5, name: 'Flow' },
  { at: 20, mult: 2,   name: 'Momentum' },
  { at: 38, mult: 3,   name: 'On Fire' },
  { at: 62, mult: 4,   name: 'Unstoppable' },
];
export const POINTS = { row: 1, near: 3, crossing: 5, milestone: 10, streakStep: 1, streakMax: 5 };
export const MOMENTUM = { row: 1, near: 3, crossing: 2, cap: 80, idleGrace: 1.6, decayBase: 1.2, decayPer: 0.04, back: 3, backRepeat: 5, backWindow: 3 };

export class Scoring {
  constructor() {
    this.score = 0; this.dist = 0; this.maxRow = 0;
    this.m = 0; this.tier = 0; this.bestTier = 0;
    this.near = 0; this.nearStreak = 0; this.lastNear = -99; this.bestStreak = 0;
    this.crossings = 0; this.milestones = 0;
    this.lastBack = -99;
    this.events = [];
  }
  get mult() { return TIERS[this.tier].mult; }
  get bestMult() { return TIERS[this.bestTier].mult; }
  add(pts, multiplied = true) { const v = multiplied ? pts * this.mult : pts; this.score += v; return v; }
  setMomentum(v) {
    this.m = Math.max(0, Math.min(MOMENTUM.cap, v));
    let t = 0;
    for (let k = 0; k < TIERS.length; k++) if (this.m >= TIERS[k].at) t = k;
    if (t !== this.tier) {
      this.events.push({ type: t > this.tier ? 'tierUp' : 'tierDown', tier: t, mult: TIERS[t].mult, name: TIERS[t].name });
      this.tier = t;
      this.bestTier = Math.max(this.bestTier, t);
    }
  }
  // A new forward row reached. Returns true if it counted (it was beyond every row reached before).
  reachRow(row) {
    if (row <= this.maxRow) return false;
    const gained = row - this.maxRow;
    this.maxRow = row; this.dist = row;
    this.setMomentum(this.m + MOMENTUM.row * gained);
    this.add(POINTS.row * gained);
    return true;
  }
  back(t) {
    const repeat = t - this.lastBack < MOMENTUM.backWindow;
    this.lastBack = t;
    this.setMomentum(this.m - (repeat ? MOMENTUM.backRepeat : MOMENTUM.back));
  }
  nearMiss(t, kind) {
    this.near++;
    this.nearStreak = t - this.lastNear < 4 ? this.nearStreak + 1 : 1;
    this.lastNear = t;
    this.bestStreak = Math.max(this.bestStreak, this.nearStreak);
    const bonus = Math.min(POINTS.streakMax, (this.nearStreak - 1) * POINTS.streakStep);
    this.setMomentum(this.m + MOMENTUM.near);
    const pts = this.add(POINTS.near + bonus);
    this.events.push({ type: 'near', pts, streak: this.nearStreak, kind });
    return pts;
  }
  crossing(group) {
    this.crossings++;
    this.setMomentum(this.m + MOMENTUM.crossing);
    const pts = this.add(POINTS.crossing);
    this.events.push({ type: 'crossing', pts, group });
    return pts;
  }
  milestone(name) {
    this.milestones++;
    const pts = this.add(POINTS.milestone, false);
    this.events.push({ type: 'milestone', pts, name });
    return pts;
  }
  update(dt, idle) {
    if (idle > MOMENTUM.idleGrace && this.m > 0) this.setMomentum(this.m - (MOMENTUM.decayBase + MOMENTUM.decayPer * this.m) * dt);
  }
}
