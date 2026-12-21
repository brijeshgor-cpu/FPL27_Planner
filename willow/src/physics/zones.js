// Swept boundary detection: the exact crossing point decides the zone, however fast the ball is.
export function crossZone(b, f, zones, dt) {
  let best = null;
  const test = (edge, t, along) => {
    if (t >= 0 && t <= dt && (!best || t < best.t)) best = { t, edge, along };
  };
  if (b.vx < 0) { const t = Math.max(0, (f.left + b.r - b.x) / b.vx); test('left', t, b.y + b.vy * t); }
  if (b.vx > 0) { const t = Math.max(0, (f.right - b.r - b.x) / b.vx); test('right', t, b.y + b.vy * t); }
  if (b.vy > 0) { const t = Math.max(0, (f.top - b.r - b.y) / b.vy); test('top', t, b.x + b.vx * t); }
  if (!best) return null;
  best.x = b.x + b.vx * best.t; best.y = b.y + b.vy * best.t; best.nx = 0; best.ny = 0;
  best.extraZone = zones.find(z => z.edge === best.edge && best.along >= z.a && best.along <= z.b) || zones.filter(z => z.edge === best.edge).sort((p, q) => dist(p, best.along) - dist(q, best.along))[0];
  return best;
}
const dist = (z, s) => Math.max(z.a - s, s - z.b, 0);
