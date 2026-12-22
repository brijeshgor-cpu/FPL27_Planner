// Fictional records only. Dates are placed around today so the demo always looks current.
import { templateById } from './templates.js';
import { newRecord, newField } from './records.js';
import { addDays, addMonths, parts } from './dates.js';

export const DEMO_PASSWORD = 'fictional demo vault';

export function demoRecords(today) {
  const [, m, d] = parts(today);
  const monthEnd = n => { const first = addDays(addMonths(today, n), -parts(addMonths(today, n))[2] + 1); return addDays(addMonths(first, 1), -1); };
  const iso = s => s + 'T09:00:00.000Z';
  const pay = (pounds, unit = 'month', every = 1) => ({ amount: Math.round(pounds * 100), every, unit });
  const rec = (template, title, values, opts = {}) => {
    const { ago = 460, ...rest } = opts;
    const r = newRecord(templateById(template), iso(addDays(today, -ago)));
    r.title = title;
    for (const f of r.fields) if (f.key in values) f.value = values[f.key];
    return Object.assign(r, rest);
  };
  const change = (r, date, reason, from) => {
    r.history.push({ id: crypto.randomUUID(), at: iso(date), reason, changes: Object.entries(from).map(([k, v]) => {
      const f = r.fields.find(x => x.key === k); return { key: k, label: f.label, type: f.type, unit: f.unit, dp: f.dp, from: v, to: f.value };
    }) });
    r.updatedAt = iso(date);
    return r;
  };
  const extra = (r, label, type, value) => { r.fields.push({ ...newField(label, type), value, s: true }); return r; };

  const mortgage = change(rec('mortgage', 'Mortgage', {
    pay: pay(1425), rate: 3.29, provider: 'Northgate Building Society', kind: 'Fixed rate', start: addDays(monthEnd(-39), 1), end: monthEnd(21),
    balance: 21845000, loan: 27000000, final: monthEnd(237), over: '10% of the balance each year',
  }, { pinned: true, notes: 'Ask about product transfer rates before going to a broker.' }), addDays(today, -80), 'Annual statement', { balance: 22710000 });

  const energy = change(rec('energy', 'Home energy', {
    pay: pay(145), elec: 24.5, elecday: 53.8, gas: 6.24, gasday: 31.41, provider: 'Brightwell Energy', tariff: 'Fix 12', kind: 'Fixed', start: monthEnd(-9), end: monthEnd(3),
  }, { pinned: true }), monthEnd(-9), 'New fixed tariff', { pay: pay(162), elec: 27.03, provider: 'Old Mill Power' });

  const car = change(rec('insurance', 'Car insurance', {
    pay: pay(728, 'year'), excess: 40000, end: addDays(today, 24), start: addDays(addMonths(today, -12), 25), provider: 'Halden Insurance', kind: 'Car', policy: 'HLD-000-DEMO', cover: 'Comprehensive. Two named drivers.',
  }, { pinned: true }), addDays(addMonths(today, -12), 25), 'Renewed with the same insurer', { pay: pay(702, 'year') });

  const passport = rec('passport', 'Passport', { end: monthEnd(7), who: 'Alex Example', number: '000000000', start: monthEnd(-113) });
  const vehicle = rec('vehicle', 'Family car', { model: 'Electric hatchback', reg: 'DE70 EMO', mot: addDays(today, 71), tyres: 'Front 2.9 bar, rear 2.9 bar', vtax: pay(195, 'year'), taxdue: monthEnd(4), breakdown: 'Included with the bank account' }, { pinned: true });

  return [
    mortgage, energy, car, vehicle, passport,
    rec('property', '14 Sample Street', { tax: pay(186), band: 'D', boiler: 'Condensing combi, 30 kW', service: addDays(today, 96), serviced: addDays(today, -269), value: 38500000 }),
    rec('insurance', 'Home insurance', { pay: pay(284, 'year'), excess: 25000, end: addDays(today, 165), start: addDays(today, -199), provider: 'Halden Insurance', kind: 'Home' }),
    rec('broadband', 'Broadband', { pay: pay(34), package: 'Full fibre 500', end: monthEnd(8), start: monthEnd(-16), provider: 'Lark Broadband', notice: '30 days' }),
    rec('broadband', 'Mobile', { pay: pay(12), package: 'SIM only, 30 GB', provider: 'Lark Mobile', notice: '30 days' }),
    rec('subscription', 'Gym', { pay: pay(39), notice: '1 month' }),
    rec('subscription', 'Film streaming', { pay: pay(10.99) }),
    rec('subscription', 'Football membership', { pay: pay(44, 'year'), end: addDays(today, 190) }),
    rec('savings', 'Rainy day savings', { balance: 2450000, rate: 4.1, provider: 'Northgate Building Society', kind: 'Fixed for one year', end: addDays(today, 131) }),
    rec('pension', 'Workplace pension', { value: 18600000, provider: 'Fernhill Pensions', mine: 6, theirs: 9, age: 60 }),
    rec('person', 'Sam', { date: addDays(addMonths(today, -12 * 38), 12), sizes: 'Shoes 7, medium tops', gifts: 'Walking boots, cookbook' }),
    rec('tax', 'Self-assessment tax return', { due: `${parts(today)[0] + (m === 1 ? 0 : 1)}-01-31`, status: 'In progress', ref: '0000000000' }),
    rec('trip', 'Lisbon', { go: addDays(today, 86), back: addDays(today, 93), ref: 'DEMO01' }),
    extra(rec('info', 'Paint colours', { a: 'Living room: Soft Chalk' }), 'Hall', 'text', 'Pale Sage'),
  ];
}
