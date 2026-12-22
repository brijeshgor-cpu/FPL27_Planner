// Money is held in whole pence. Payments are { amount, every, unit, skip, est }.
export const UNITS = { week: 52, month: 12, year: 1 }; // payments a year at every = 1

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const gbp0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
export const money = p => (p % 100 === 0 ? gbp0 : gbp).format(p / 100);
export const moneyRound = p => gbp0.format(Math.round(p / 100));
export const signed = p => (p > 0 ? '+' : p < 0 ? '−' : '') + money(Math.abs(p));

// Works on the digits, so 0.1 + 0.2 style errors never reach the stored value.
export function parseMoney(text) {
  const t = String(text).trim().replace(/^£/, '').replace(/\s/g, '');
  const m = /^(\d{1,3}(?:,\d{3})+|\d{1,11})(?:\.(\d{1,2}))?$/.exec(t);
  return m ? Number(m[1].replaceAll(',', '')) * 100 + Number((m[2] || '').padEnd(2, '0')) : null;
}

export const annual = p => p.amount * UNITS[p.unit] / p.every;
export function cadence(p, long = false) {
  if (p.every === 1) return `${long ? 'every' : 'a'} ${p.unit}`;
  if (p.unit === 'month' && p.every === 3) return long ? 'every quarter' : 'a quarter';
  return `every ${p.every} ${p.unit}s`;
}

// Only payment fields count. Balances and valuations are plain currency fields,
// so they can't get in. `skip` marks a payment already counted in another record.
export function commitments(records) {
  const rows = [];
  for (const r of records) {
    if (r.archived) continue;
    for (const f of r.fields) {
      if (f.type === 'payment' && f.value && !f.value.skip) rows.push({ id: r.id, title: r.title, category: r.category, label: f.label, payment: f.value, annual: annual(f.value) });
    }
  }
  const byCategory = new Map();
  for (const x of rows) byCategory.set(x.category, (byCategory.get(x.category) || 0) + x.annual);
  const total = rows.reduce((s, x) => s + x.annual, 0);
  return {
    rows: rows.sort((a, b) => b.annual - a.annual),
    annual: Math.round(total), monthly: Math.round(total / 12), // round once, at the end
    categories: [...byCategory].map(([name, a]) => ({ name, monthly: Math.round(a / 12), share: total ? a / total : 0 })).sort((a, b) => b.monthly - a.monthly),
  };
}
