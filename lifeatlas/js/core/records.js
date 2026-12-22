// Record management and history.
import { isEmpty } from './fields.js';
import { annual } from './money.js';

const uid = () => globalThis.crypto.randomUUID();
const stamp = () => new Date().toISOString();
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function newRecord(template, now = stamp()) {
  return {
    id: uid(), kind: 'record', schema: 1, template: template.id, category: template.category, icon: template.icon,
    title: template.name, fields: structuredClone(template.fields).map(f => ({ value: null, ...f })),
    term: template.term || null, notes: '', pinned: false, archived: false, history: [], createdAt: now, updatedAt: now,
  };
}
export const newField = (label, type, extra = {}) => ({ key: 'c-' + uid().slice(0, 8), label, type, value: null, custom: true, ...extra });

// Compares by field key, so renaming or reordering a field is not a change of value.
export function changesBetween(before, after) {
  const next = new Map(after.fields.map(f => [f.key, f]));
  const out = [];
  for (const f of before.fields) {
    const to = next.get(f.key)?.value ?? null;
    // Filling in a blank isn't history: there was no earlier value to keep.
    if (isEmpty(f.value) || same(f.value, to)) continue;
    out.push({ key: f.key, label: f.label, type: f.type, unit: f.unit, dp: f.dp, from: f.value, to });
  }
  return out;
}

// `correction` fixes a typing mistake: the wrong value isn't kept as if it had been true.
export function saveEdit(before, after, { reason = '', correction = false, now = stamp() } = {}) {
  const rec = structuredClone(after);
  rec.history = structuredClone(before.history);
  rec.updatedAt = now;
  const changes = changesBetween(before, after);
  if (changes.length && !correction) rec.history.unshift({ id: uid(), at: now, reason: reason.trim().slice(0, 300), changes });
  return rec;
}

export function duplicate(rec, now = stamp()) {
  return { ...structuredClone(rec), id: uid(), title: `${rec.title} (copy)`, history: [], pinned: false, archived: false, createdAt: now, updatedAt: now };
}

// The size of a change, where a number makes sense. Payments compare per year.
export function delta(c) {
  if (c.to === null) return null;
  let a = c.from, b = c.to;
  if (c.type === 'payment') { a = annual(a); b = annual(b); if (c.from.unit === c.to.unit && c.from.every === c.to.every) { a = c.from.amount; b = c.to.amount; } }
  else if (!['currency', 'percent', 'number'].includes(c.type)) return null;
  return { diff: Math.round((b - a) * 1e6) / 1e6, pct: a ? (b - a) / Math.abs(a) * 100 : null };
}
