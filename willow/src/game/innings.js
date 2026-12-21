// One innings, headless. The game, the tests and the automated batters all run this same class.
import { World } from '../physics/world.js';
import { Bowler } from './bowling.js';
import { RNG } from '../rng.js';
import { PHYSICS, FIELD, ZONES, PITCHES } from '../config.js';

export const TIMING = { ready: 0.7, first: 1.1, after: 0.75, afterOut: 1.3 };

export class Innings {
  // rules: a mode, with a chase scenario or nets options merged in
  constructor(rules = {}, seed = 1, opts = {}) {
    this.rules = rules; this.seed = seed; this.P = opts.physics || PHYSICS;
    this.onEvent = opts.onEvent || (() => {});
    this.bowler = new Bowler(this.P, new RNG(seed), { level: rules.level, types: rules.types, mph: rules.mph, pitch: PITCHES[rules.pitch || 'standard'] });
    this.world = new World(this.P, { field: FIELD, zones: ZONES, onEvent: e => this.onEvent(e) });
    this.runs = 0; this.balls = 0; this.log = []; this.out = null; this.phase = 'ready'; this.timer = TIMING.first; this.playTime = 0; this.milestones = [];
    this.delivery = this.pick();
  }
  pick() { return this.rules.repeat && this.delivery ? this.delivery : this.rules.custom || this.bowler.next(this.runs); }
  setStick(x, y) { this.world.setStick(x, y); }
  get over() { return this.phase === 'over'; }

  step() {
    const w = this.world; w.step(); this.playTime += w.dt;
    if (this.phase === 'ready') {
      if ((this.timer -= w.dt) <= 0) { w.release(this.delivery); this.phase = 'live'; this.onEvent({ type: 'release', delivery: this.delivery }); }
    } else if (this.phase === 'live') { if (w.done) this.record(w.done); }
    else if (this.phase === 'after' && (this.timer -= w.dt) <= 0) {
      if (this.result) { this.phase = 'over'; this.onEvent({ type: 'over', innings: this }); return; }
      this.delivery = this.pick(); w.ball = null; w.wicket.reset(); this.phase = 'ready'; this.timer = TIMING.ready; this.onEvent({ type: 'ready' });
    }
  }

  record(done) {
    const R = this.rules, runs = done.zone?.runs ?? (done.result === 'runs' ? { one: 1, four: 4, six: 6 }[done.zone.type] : 0);
    const out = done.result === 'bowled' || done.result === 'caught', before = this.runs;
    this.balls++; this.runs += runs;
    const c = done.contact, ball = { type: this.delivery.type, mph: this.delivery.mph, runs, how: done.result, out, struck: done.struck, middle: c ? c.middle : null };
    this.log.push(ball);
    for (const m of [50, 100, 150, 200, 300, 400, 500]) if (before < m && this.runs >= m) { this.milestones.push(m); this.onEvent({ type: 'milestone', value: m }); }
    if (out && !R.nets) { this.out = done.result; this.result = R.target || R.survive ? 'lost' : 'out'; }
    else if (R.target && this.runs >= R.target) this.result = 'won';
    else if (R.balls && this.balls >= R.balls) this.result = R.survive ? 'won' : R.target ? 'lost' : 'done';
    this.phase = 'after'; this.timer = out ? TIMING.afterOut : TIMING.after;
    this.onEvent({ type: 'ball', ball, done, innings: this });
  }
}
