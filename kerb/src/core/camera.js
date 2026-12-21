// Camera controller: follows forward progress smoothly and applies gentle forward pressure. The
// camera never moves backwards in competitive modes; a player who falls behind its edge is caught.
export class Camera {
  constructor(lead = 3) { this.y = -lead; this.lead = lead; this.speed = 0; }
  update(dt, playerRow, p, idle, zen, started) {
    const target = playerRow - this.lead;
    if (target > this.y) this.y += (target - this.y) * Math.min(1, dt * 5);
    else if (zen) this.y += (target - this.y) * Math.min(1, dt * 3);
    let creep = 0;
    if (started && !zen) {
      creep = p.pressure;
      if (idle > 2.5) creep += Math.min(0.9, (idle - 2.5) * 0.22) * (p.pressure > 0 ? 1 : 0);
      // Never push harder than a brisk walk, and ease in rather than jumping.
      creep = Math.min(creep, 1.2);
    }
    this.speed += (creep - this.speed) * Math.min(1, dt * 2);
    this.y += this.speed * dt;
  }
  // Rows between the player and the back edge of the screen.
  room(playerRow) { return playerRow + 0.5 - this.y; }
}
