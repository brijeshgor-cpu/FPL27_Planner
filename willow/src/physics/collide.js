// Swept collision and impulse response.

// Nearest point on segment a-b to p.
export function closest(ax, ay, bx, by, px, py) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  let u = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0; u = u < 0 ? 0 : u > 1 ? 1 : u;
  const x = ax + dx * u, y = ay + dy * u, nx = px - x, ny = py - y;
  return { u, x, y, nx, ny, d: Math.hypot(nx, ny) };
}

// First time in [0, dt] at which the moving ball touches a moving, rotating bat capsule and is closing on it.
// Conservative advancement: each jump is the gap divided by the fastest the gap could possibly close, so the ball
// cannot be carried through the blade however fast either one moves.
export function sweepBat(ball, bat, s0, s1, r, dt, slop) {
  const c = bat.P.bat.com, reach = Math.max(Math.abs(s0 - c), Math.abs(s1 - c));
  const bound = Math.hypot(ball.vx - bat.vx, ball.vy - bat.vy) + Math.abs(bat.w) * reach + 1e-9;
  let t = 0;
  for (let i = 0; i < 200; i++) {
    const A = bat.at(s0, t), B = bat.at(s1, t), px = ball.x + ball.vx * t, py = ball.y + ball.vy * t;
    const q = closest(A.x, A.y, B.x, B.y, px, py), gap = q.d - r - ball.r;
    if (gap <= slop) {
      const nx = q.nx / (q.d || 1), ny = q.ny / (q.d || 1);
      const cx = bat.x + bat.vx * t, cy = bat.y + bat.vy * t, hx = q.x + nx * r, hy = q.y + ny * r;
      const vn = (ball.vx - bat.vx + bat.w * (hy - cy)) * nx + (ball.vy - bat.vy - bat.w * (hx - cx)) * ny;
      if (vn < -1e-6) return { t, nx, ny, x: hx, y: hy, s: s0 + (s1 - s0) * q.u };
      t += Math.max(slop, Math.abs(gap)) / bound; // touching but parting: step past the contact
    } else t += Math.max(gap / bound, 1e-7);
    if (t > dt) return null;
  }
  return null;
}

// First time the ball touches a fixed segment capsule and is closing on it.
export function sweepSegment(ball, ax, ay, bx, by, r, dt, slop) {
  const sp = Math.hypot(ball.vx, ball.vy) + 1e-9; let t = 0;
  for (let i = 0; i < 100; i++) {
    const q = closest(ax, ay, bx, by, ball.x + ball.vx * t, ball.y + ball.vy * t), gap = q.d - r - ball.r;
    if (gap <= slop) {
      const nx = q.nx / (q.d || 1), ny = q.ny / (q.d || 1);
      if (ball.vx * nx + ball.vy * ny < -1e-6) return { t, nx, ny, x: q.x + nx * r, y: q.y + ny * r, u: q.u };
      t += Math.max(slop, Math.abs(gap)) / sp;
    } else t += Math.max(gap / sp, 1e-7);
    if (t > dt) return null;
  }
  return null;
}

// Impulse on the ball (equal and opposite on the other body) along normal n and tangent t = (-ny, nx).
// body: { m, I, x, y } or null for an immovable surface. vrel: ball surface velocity minus body surface velocity.
// Sticks if friction allows it, otherwise slides on the friction cone.
export function solveImpulse(ball, body, hit, vrel, e, mu) {
  const { nx, ny } = hit, tx = -ny, ty = nx, vn = vrel.x * nx + vrel.y * ny, vt = vrel.x * tx + vrel.y * ty;
  let knn = 1 / ball.m, ktt = 1 / ball.m + ball.r * ball.r / ball.I, knt = 0;
  if (body) {
    const rx = hit.x - body.x, ry = hit.y - body.y, rn = rx * ny - ry * nx, rt = rx * ty - ry * tx;
    knn += 1 / body.m + rn * rn / body.I; ktt += 1 / body.m + rt * rt / body.I; knt = rn * rt / body.I;
  }
  const bn = -(1 + e) * vn, bt = -vt, det = knn * ktt - knt * knt;
  let jn = (ktt * bn - knt * bt) / det, jt = (knn * bt - knt * bn) / det;
  if (jn < 0 || Math.abs(jt) > mu * jn) {
    const s = jt < 0 ? -mu : mu;
    jn = bn / Math.max(knn + s * knt, knn * 0.25); jt = s * jn;
  }
  // never hand back more energy than arrived (the change must be <= 0)
  const dE = jn * vn + jt * vt + 0.5 * (knn * jn * jn + 2 * knt * jn * jt + ktt * jt * jt);
  if (dE > 0) jt = 0, jn = bn / knn;
  return { jn, jt, jx: jn * nx + jt * tx, jy: jn * ny + jt * ty, vn, vt };
}
