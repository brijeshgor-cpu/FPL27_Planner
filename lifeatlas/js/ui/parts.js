// Pieces shared by several screens.
import { h, icon } from './dom.js';
import { show, isMoney, isEmpty, parse, toRaw } from '../core/fields.js';
import { money, moneyRound } from '../core/money.js';
import { until, addMonths, daysBetween, monthLetter, monthYear, shortDate } from '../core/dates.js';

export const go = hash => { location.hash = hash; };
export const link = (hash, cls, ...kids) => h('a', { href: '#' + hash, class: cls }, ...kids);

// Privacy mode. Plain text versions are used inside links; the button version can be revealed.
export const mask = (app, text) => app.settings.privacy ? '£••••' : text;
export function amount(app, text, cls = '') {
  if (!app.settings.privacy) return h('span', { class: cls }, text);
  const b = h('button', { type: 'button', class: `reveal ${cls}`, 'aria-label': 'Hidden amount. Show for 5 seconds', onclick: e => {
    e.stopPropagation(); b.textContent = text; b.removeAttribute('aria-label'); app.later(() => { b.textContent = '£••••'; b.setAttribute('aria-label', 'Hidden amount. Show for 5 seconds'); }, 5000);
  } }, '£••••');
  return b;
}
export const fieldText = (app, f, v = f.value) => isMoney(f) && !isEmpty(v) ? mask(app, show(f, v)) : show(f, v);
export const cash = (app, pence, round) => mask(app, (round ? moneyRound : money)(pence));

// Status is always an icon and words as well as a colour.
export function when(app, e) {
  const t = until(app.today, e.date);
  if (e.status === 'overdue') return h('span', { class: 'when bad' }, icon('alert'), `Passed ${t}`);
  if (e.status === 'soon') return h('span', { class: 'when warn' }, icon('clock'), t === 'Today' ? t : `In ${t}`);
  return h('span', { class: 'when' }, t === 'Today' ? t : `In ${t}`);
}

export function summary(app, r) {
  const [lead, ...rest] = r.fields.filter(f => f.s && !isEmpty(f.value));
  return { lead: lead ? fieldText(app, lead) : '', rest: rest.slice(0, 3).map(f => ({ label: f.type === 'date' ? (f.event && !f.cost ? f.event : f.label) : f.label, text: fieldText(app, f) })) };
}
export function recordRow(app, r) {
  const { lead, rest } = summary(app, r);
  return link('record-' + r.id, 'row', icon(r.icon), h('span', { class: 'main' }, h('b', {}, r.title), rest.length ? h('small', {}, rest.slice(0, 2).map(x => x.text).join(' · ')) : null), h('span', { class: 'end num' }, lead), icon('next', 'i go'));
}

// The horizon: the next 12 months as one line, with a marker for each important date.
export function horizon(app, events) {
  const end = addMonths(app.today, 12), span = daysBetween(app.today, end);
  const pos = d => daysBetween(app.today, d) / span * 100;
  const seen = events.filter(e => e.days >= 0 && e.date < end);
  const months = [];
  for (let i = 1; i <= 12; i++) { const m = addMonths(app.today.slice(0, 8) + '01', i); if (pos(m) < 98) months.push(m); }
  const levels = []; let top = 0;
  const marks = seen.map(e => {
    const x = pos(e.date); let l = 0;
    while (levels[l] !== undefined && x - levels[l] < 3.6) l++;
    levels[l] = x; l = Math.min(l, 4); top = Math.max(top, l);
    return h('i', { class: `mark ${e.status}`, left: x + '%', bottom: 28 + l * 13 + 'px' });
  });
  const next = seen[0];
  return link('timeline', 'horizon',
    h('span', { class: 'sr' }, `The next 12 months: ${seen.length} important dates. Open the timeline.`),
    h('span', { class: 'track', 'aria-hidden': 'true', height: 44 + top * 13 + 'px' }, h('i', { class: 'line' }), h('i', { class: 'now' }), marks,
      months.map(m => h('span', { class: 'tick', left: pos(m) + '%' }, monthLetter(m)))),
    h('span', { class: 'cap', 'aria-hidden': 'true' }, h('span', {}, next ? `Next: ${next.label}, ${shortDate(next.date)}` : 'Nothing dated in the next 12 months'), h('span', {}, monthYear(end))));
}

// ---- form inputs ----
let n = 0;
export function fieldInput(f, raw, onchange) {
  const id = 'f' + ++n, err = h('p', { class: 'err', id: id + 'e', hidden: true });
  const base = { id, 'aria-describedby': id + 'e', autocomplete: 'off' };
  let state = raw, el;
  const set = v => { state = v; onchange?.(v); if (!err.hidden) check(); };
  if (f.type === 'payment') {
    const upd = k => e => set({ ...state, [k]: k === 'skip' ? e.target.checked : e.target.value });
    el = h('div', { class: 'pay' },
      h('span', { class: 'pre' }, '£'), h('input', { ...base, inputmode: 'decimal', value: raw.amount, oninput: upd('amount') }),
      h('span', {}, 'every'), h('input', { class: 'tiny', inputmode: 'numeric', 'aria-label': `${f.label}: number of weeks, months or years`, value: raw.every, oninput: upd('every') }),
      h('select', { 'aria-label': `${f.label}: weeks, months or years`, onchange: upd('unit') }, [['week', 'week(s)'], ['month', 'month(s)'], ['year', 'year(s)']].map(([v, t]) => h('option', { value: v, selected: raw.unit === v }, t))),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: raw.skip, onchange: upd('skip') }), 'Already counted in another record'));
  } else if (f.type === 'long') el = h('textarea', { ...base, rows: 3, oninput: e => set(e.target.value), value: raw });
  else if (f.type === 'select' || f.type === 'bool') {
    const o = f.type === 'bool' ? [['yes', 'Yes'], ['no', 'No']] : f.options.map(x => [x, x]);
    el = h('select', { ...base, onchange: e => set(e.target.value) }, h('option', { value: '' }, 'Not set'), o.map(([v, t]) => h('option', { value: v, selected: raw === v }, t)));
  } else {
    const kind = { date: 'date', email: 'email', tel: 'tel' }[f.type] || 'text', mode = { currency: 'decimal', number: 'decimal', percent: 'decimal', url: 'url' }[f.type];
    const input = h('input', { ...base, type: kind, inputmode: mode, value: raw, oninput: e => set(e.target.value) });
    const pre = f.type === 'currency' ? '£' : '', post = f.type === 'percent' ? '%' : f.unit || '';
    el = pre || post ? h('div', { class: 'affix' }, pre && h('span', { class: 'pre' }, pre), input, post && h('span', { class: 'post' }, post)) : input;
  }
  const check = () => {
    const r = parse(f, state), first = el.matches('input,select,textarea') ? el : el.querySelector('input');
    err.textContent = r.error || ''; err.hidden = !r.error;
    r.error ? first.setAttribute('aria-invalid', 'true') : first.removeAttribute('aria-invalid');
    return r;
  };
  return { id, el, err, check, focus: () => (el.matches('input,select,textarea') ? el : el.querySelector('input')).focus() };
}

export function dialog(title, ...body) {
  const d = h('dialog', { 'aria-label': title, onclose: () => d.remove(), onclick: e => { if (e.target === d) d.close(); } }, h('div', { class: 'sheet' }, h('h2', {}, title), body));
  document.body.append(d); d.showModal();
  return d;
}
export function confirmBox(title, text, action, onyes, danger = true) {
  const d = dialog(title, h('p', {}, text), h('div', { class: 'acts' },
    h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'),
    h('button', { type: 'button', class: danger ? 'btn danger' : 'btn main', onclick: () => { d.close(); onyes(); } }, action)));
}

// Change one value without opening the whole form.
export function quickEdit(app, rec, f) {
  let raw = toRaw(f), why = '', fix = false;
  const input = fieldInput(f, raw, v => { raw = v; });
  const had = !isEmpty(f.value);
  const d = dialog(f.label, h('form', { novalidate: true, onsubmit: async e => {
    e.preventDefault();
    const r = input.check();
    if (r.error) return input.focus();
    d.close();
    const next = structuredClone(rec); next.fields.find(x => x.key === f.key).value = r.value;
    await app.saveRecord(rec, next, { reason: why, correction: fix });
  } },
  h('label', { class: 'sr', for: input.id }, f.label), input.el, input.err,
  had && [h('p', { class: 'hint' }, `Now: ${show(f)}. This is kept in the record’s history.`),
    h('label', {}, h('span', {}, 'Reason (optional)'), h('input', { maxlength: 300, autocomplete: 'off', oninput: e => { why = e.target.value; } })),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: e => { fix = e.target.checked; } }), 'I’m correcting a mistake, so don’t keep the old value')],
  h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'btn main' }, 'Save'))));
  input.focus();
}
