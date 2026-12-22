// Important dates and when they start to need attention.
// A date field joins the timeline when it has `lead`: [n, unit] before the date.
import { daysBetween, nextAnnual, shift, addDays } from './dates.js';
import { annual } from './money.js';

export function eventsOf(records, today) {
  const out = [];
  for (const r of records) {
    if (r.archived) continue;
    for (const f of r.fields) {
      if (f.type !== 'date' || !f.lead || !f.value) continue;
      const date = f.annual ? nextAnnual(f.value, today) : f.value;
      const days = daysBetween(today, date);
      const reviewed = f.reviewed === date;
      const due = today >= shift(date, -f.lead[0], f.lead[1]);
      const status = reviewed ? 'reviewed' : days < 0 ? 'overdue' : due && f.lead[0] ? 'soon' : 'ok';
      if (days < 0 && reviewed) continue;
      const pay = r.fields.find(x => x.key === f.cost)?.value;
      out.push({
        id: r.id, key: f.key, title: r.title, category: r.category, icon: r.icon, label: f.event || f.label, date, days, status,
        // A contract that renews yearly costs its yearly amount; a monthly one has no lump sum.
        cost: pay && typeof pay === 'object' && pay.unit === 'year' ? Math.round(annual(pay)) : typeof pay === 'number' ? pay : null,
        renewal: !!f.cost,
      });
    }
  }
  return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title));
}
export const attention = events => events.filter(e => e.status === 'overdue' || e.status === 'soon');
export const within = (events, today, days) => events.filter(e => e.days >= 0 && e.date <= addDays(today, days));
export const renewalCost = (events, today, days) => within(events, today, days).reduce((s, e) => s + (e.renewal && e.cost || 0), 0);

export function markReviewed(record, key, date) {
  const r = structuredClone(record);
  r.fields.find(f => f.key === key).reviewed = date; // a new date clears this by not matching
  return r;
}
