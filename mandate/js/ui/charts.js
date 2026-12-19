// Small SVG charts drawn as strings. Values in, markup out.
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function spark(values, color = 'var(--gold)', min = null, max = null) {
  if (!values.length) return '';
  const lo = min ?? Math.min(...values), hi = max ?? Math.max(...values), span = hi - lo || 1;
  const W = 120, H = 34;
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1) * W).toFixed(1)},${(H - 3 - (v - lo) / span * (H - 6)).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.8" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}

// series: [{ label, color, values }]; xs: labels for the x axis (sparse).
export function lineChart(series, { min = 0, max = 100, h = 200, xLabel = i => i, ticks = [0, 25, 50, 75, 100], refs = [], w = 640 } = {}) {
  const n = Math.max(...series.map(s => s.values.length), 2);
  const W = w, H = h, L = 30, R = 8, T = 8, B = 22;
  const x = i => L + (i / (n - 1)) * (W - L - R);
  const y = v => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);
  const grid = ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('');
  const step = Math.max(1, Math.ceil(n / 6));
  const xl = Array.from({ length: n }, (_, i) => i).filter(i => i % step === 0).map(i => `<text x="${x(i)}" y="${H - 4}" text-anchor="middle">${esc(xLabel(i))}</text>`).join('');
  const rl = refs.map(r => `<line x1="${x(r.i)}" x2="${x(r.i)}" y1="${T}" y2="${H - B}" stroke="var(--gold)" stroke-dasharray="3 3" opacity=".7"/><text x="${x(r.i) + 4}" y="${T + 10}" style="fill:var(--gold)">${esc(r.label)}</text>`).join('');
  const lines = series.map(s => `<polyline points="${s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ' stroke-dasharray="4 4"' : ''}/>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map(s => s.label).join(', '))} over time"><g class="grid">${grid}</g>${rl}${lines}${xl}</svg>
  <div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;
}

// Parliament as a hemicycle of dots. seats: array of colours in order, left to right.
let HEMI = null;
function hemiLayout(total = 450) {
  if (HEMI) return HEMI;
  const rows = 12, r0 = 0.38, step = (1 - r0) / (rows - 1);
  const radii = Array.from({ length: rows }, (_, i) => r0 + i * step);
  const sum = radii.reduce((a, b) => a + b, 0);
  let counts = radii.map(r => Math.round(total * r / sum));
  counts[rows - 1] += total - counts.reduce((a, b) => a + b, 0);
  const pts = [];
  radii.forEach((r, i) => { for (let j = 0; j < counts[i]; j++) { const a = Math.PI * (1 - j / (counts[i] - 1)); pts.push({ a, x: r * Math.cos(a), y: r * Math.sin(a) }); } });
  pts.sort((p, q) => q.a - p.a);
  return (HEMI = pts);
}
export function hemicycle(colors, { blank = 'var(--surface-2)' } = {}) {
  const pts = hemiLayout(450);
  const W = 400, H = 214, cx = 200, cy = 206, R = 192;
  const dots = pts.map((p, i) => `<circle cx="${(cx + p.x * R).toFixed(1)}" cy="${(cy - p.y * R).toFixed(1)}" r="5.2" fill="${colors[i] || blank}"/>`).join('');
  return `<svg class="hemi" viewBox="0 0 ${W} ${H}" role="img" aria-label="Parliament seats">${dots}</svg>`;
}

export function ring(score, color = 'var(--gold)') {
  const r = 64, c = 2 * Math.PI * r, off = c * (1 - score / 100);
  return `<svg class="ring" viewBox="0 0 150 150" aria-label="Legacy score ${score} out of 100"><circle cx="75" cy="75" r="${r}" stroke="var(--surface-2)"/><circle cx="75" cy="75" r="${r}" stroke="${color}" stroke-dasharray="${c}" stroke-dashoffset="${off}" stroke-linecap="round" transform="rotate(-90 75 75)" style="transition:stroke-dashoffset 1s ease"/><text x="75" y="84" text-anchor="middle" style="font:650 36px var(--sans);fill:var(--ink)">${score}</text></svg>`;
}
