// Local search over decrypted records. Runs only while unlocked; builds no saved index.
import { show, isEmpty } from './fields.js';

const norm = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function search(records, query) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = [];
  for (const r of records) {
    const lines = [
      { w: 6, text: r.title }, { w: 4, text: r.category },
      ...r.fields.filter(f => !isEmpty(f.value)).map(f => ({ w: 3, field: f, text: `${f.label} ${show(f)}` })),
      { w: 2, text: r.notes, label: 'Notes' },
      ...r.history.flatMap(h => h.changes.map(c => ({ w: 1, text: `${c.label} ${show(c, c.from)}`, label: 'History' }))),
    ].map(l => ({ ...l, n: norm(l.text || '') }));
    if (!words.every(w => lines.some(l => l.n.includes(w)))) continue;
    const score = lines.reduce((s, l) => s + l.w * words.filter(w => l.n.includes(w)).length, 0);
    const best = lines.slice(2).find(l => words.some(w => l.n.includes(w)));
    hits.push({ record: r, score, field: best?.field, label: best?.label });
  }
  return hits.sort((a, b) => b.score - a.score || a.record.title.localeCompare(b.record.title));
}
