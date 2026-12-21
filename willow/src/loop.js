// Turns uneven display frames into even physics ticks. alpha() is how far the display is between two ticks.
export class FixedStep {
  constructor(dt, tick, maxFrame = 0.1) { this.dt = dt; this.tick = tick; this.max = maxFrame; this.acc = 0; }
  advance(seconds, rate = 1) { this.acc += Math.min(seconds, this.max) * rate; while (this.acc >= this.dt) { this.acc -= this.dt; this.tick(); } }
  alpha() { return this.acc / this.dt; }
}
