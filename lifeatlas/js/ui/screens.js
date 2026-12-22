// Overview, My Life, Timeline, Insights and Search.
import { h, icon, iconBtn, logo } from './dom.js';
import { link, amount, cash, when, recordRow, summary, horizon } from './parts.js';
import { commitments, money, moneyRound, cadence } from '../core/money.js';
import { eventsOf, attention, renewalCost, within } from '../core/events.js';
import { fullToday, monthYear, weekday, parts, daysBetween, addDays } from '../core/dates.js';
import { search } from '../core/search.js';
import { fieldText, mask } from './parts.js';

const section = (title, more, ...kids) => part('', title, more, ...kids);
const part = (cls, title, more, ...kids) => h('section', { class: cls }, h('div', { class: 'sh' }, h('h2', {}, title), more), ...kids);
const active = app => app.records.filter(r => !r.archived);

export function overview(app) {
  const recs = active(app), ev = eventsOf(recs, app.today), need = attention(ev), c = commitments(recs), due = renewalCost(ev, app.today, 90);
  const pinned = recs.filter(r => r.pinned), coming = ev.filter(e => e.days >= 0 && !need.includes(e)).slice(0, 5);
  const top = h('header', { class: 'top' }, h('div', { class: 'brand' }, logo(), h('span', {}, 'LifeAtlas')), h('div', { class: 'tools' },
    iconBtn(app.settings.privacy ? 'eyeoff' : 'eye', app.settings.privacy ? 'Show amounts' : 'Hide amounts', () => app.togglePrivacy(), { 'aria-pressed': String(!!app.settings.privacy) }),
    iconBtn('search', 'Search', () => { location.hash = 'search'; }), iconBtn('gear', 'Settings', () => { location.hash = 'preferences'; })));
  const date = h('h1', { class: 'date' }, fullToday(app.today));
  if (!recs.length) return h('div', { class: 'overview' }, top, date, h('div', { class: 'empty' }, h('p', { class: 'big' }, 'Your vault is ready.'), h('p', {}, 'Start with whatever you look up most often: a mortgage, an energy tariff or a car. One or two details are enough.'), link('add', 'btn main', 'Add your first record')));

  return h('div', { class: 'overview' }, top, date, app.draftNotice(),
    h('div', { class: 'cols' }, h('div', {},
      c.rows.length ? h('section', { class: 'money' }, amount(app, moneyRound(c.monthly), 'figure'), h('p', { class: 'under' }, 'committed each month'),
        h('dl', { class: 'pair' }, h('div', {}, h('dt', {}, 'Over a year'), h('dd', {}, amount(app, moneyRound(c.annual)))),
          due ? h('div', {}, h('dt', {}, 'Renewing within 90 days'), h('dd', {}, amount(app, money(due)))) : null)) : null,
      h('section', { class: 'hz' }, h('h2', { class: 'sr' }, 'The next 12 months'), horizon(app, ev)),
      pinned.length ? part('s-pin', 'Pinned', link('life', 'more', 'All records'), h('div', { class: 'pins' }, pinned.map(r => pin(app, r)))) : part('s-pin', 'Your records', link('life', 'more', 'All records'), h('div', { class: 'list' }, recs.slice(0, 5).map(r => recordRow(app, r))))),
    h('div', {},
      need.length || app.backupDue() ? section('Needs attention', null, h('div', { class: 'list' }, need.map(e => eventRow(app, e)),
        app.backupDue() ? link('preferences', 'row', icon('lock'), h('span', { class: 'main' }, h('b', {}, 'Back up your vault'), h('small', {}, app.settings.lastBackupAt ? 'Your last backup is over 30 days old' : 'There is no copy if you lose this device')), icon('next', 'i go')) : null)) : null,
      coming.length ? part('s-next', 'Coming up', link('timeline', 'more', 'Timeline'), h('div', { class: 'list' }, coming.map(e => eventRow(app, e)))) : null)));
}

function pin(app, r) {
  const { lead, rest } = summary(app, r);
  return link('record-' + r.id, 'pin', h('b', {}, r.title), h('span', { class: 'lead num' }, lead), h('dl', {}, rest.map(x => h('div', {}, h('dt', {}, x.label), h('dd', { class: 'num' }, x.text)))));
}
function eventRow(app, e) {
  const [, , d] = parts(e.date);
  return link('record-' + e.id, 'row ev', h('span', { class: 'day' }, h('b', { class: 'num' }, d), h('small', {}, monthYear(e.date).slice(0, 3))),
    h('span', { class: 'main' }, h('b', {}, e.label), h('small', {}, e.title === e.label ? e.category : e.title, e.cost ? ` · ${cash(app, e.cost)} last time` : '')), when(app, e));
}

export function life(app) {
  const f = app.ui.cat || 'All', recs = app.records.filter(r => f === 'Archived' ? r.archived : !r.archived && (f === 'All' || r.category === f));
  const cats = [...new Set(active(app).map(r => r.category))].sort(), groups = [...new Set(recs.map(r => r.category))].sort();
  return h('div', {}, h('header', { class: 'top' }, h('h1', {}, 'My Life'), h('div', { class: 'tools' }, iconBtn('search', 'Search', () => { location.hash = 'search'; }))),
    chips(['All', ...cats, ...(app.records.some(r => r.archived) ? ['Archived'] : [])], f, v => { app.ui.cat = v; app.render(); }),
    recs.length ? h('div', { class: 'groups' }, groups.map(g => section(g, null, h('div', { class: 'list' }, recs.filter(r => r.category === g).sort((a, b) => a.title.localeCompare(b.title)).map(r => recordRow(app, r)))))) : h('div', { class: 'empty' }, h('p', {}, 'Nothing here yet.'), link('add', 'btn main', 'Add a record')));
}
const chips = (opts, on, pick) => h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter' }, opts.map(o => h('button', { type: 'button', 'aria-pressed': String(o === on), onclick: () => pick(o) }, o)));

export function timeline(app) {
  const all = eventsOf(active(app), app.today), span = app.ui.span || 'All dates', cat = app.ui.tcat || '';
  const lim = { 'Next 7 days': 7, 'Next 30 days': 30, 'Next 90 days': 90, 'This year': daysBetween(app.today, app.today.slice(0, 4) + '-12-31') }[span];
  let list = span === 'Overdue' ? all.filter(e => e.status === 'overdue') : lim === undefined ? all : within(all, app.today, lim);
  if (cat) list = list.filter(e => e.category === cat);
  const months = [...new Set(list.map(e => e.date.slice(0, 7)))];
  return h('div', {}, h('header', { class: 'top' }, h('h1', {}, 'Timeline'),
    h('select', { class: 'pick', 'aria-label': 'Category', onchange: e => { app.ui.tcat = e.target.value; app.render(); } }, h('option', { value: '' }, 'All categories'), [...new Set(all.map(e => e.category))].sort().map(c => h('option', { value: c, selected: c === cat }, c)))),
  chips(['All dates', 'Next 7 days', 'Next 30 days', 'Next 90 days', 'This year', 'Overdue'], span, v => { app.ui.span = v; app.render(); }),
  months.length ? h('div', { class: 'tl' }, months.map(m => section(monthYear(m + '-01'), null, h('ol', {}, list.filter(e => e.date.startsWith(m)).map(e =>
    h('li', { class: e.status }, link('record-' + e.id, 'row ev', h('span', { class: 'day' }, h('b', { class: 'num' }, parts(e.date)[2]), h('small', {}, weekday(e.date))),
      h('span', { class: 'main' }, h('b', {}, e.label), h('small', {}, e.title === e.label ? e.category : e.title, e.cost ? ` · ${cash(app, e.cost)} last time` : '', e.status === 'reviewed' ? ' · Reviewed' : '')), when(app, e)))))))) :
    h('div', { class: 'empty' }, h('p', {}, all.length ? `No dates match. The next one is ${all.find(e => e.days >= 0)?.label || 'not set'}.` : 'Dates you add to your records appear here.')));
}

export function insights(app) {
  const c = commitments(active(app)), most = c.categories[0]?.monthly || 1;
  return h('div', {}, h('header', { class: 'top' }, h('h1', {}, 'Insights')),
    c.rows.length ? h('div', { class: 'cols' }, h('div', {}, h('section', { class: 'money' }, amount(app, moneyRound(c.monthly), 'figure'), h('p', { class: 'under' }, 'committed each month, from ', String(c.rows.length), ' regular payments')),
      section('By category', null, h('ul', { class: 'bars' }, c.categories.map(x => h('li', {}, h('span', {}, x.name), h('span', { class: 'num' }, cash(app, x.monthly)), h('i', { class: 'bar', 'aria-hidden': 'true' }, h('i', { width: Math.max(1, x.monthly / most * 100) + '%' }))))))),
    h('div', {}, section('Every payment counted', null, h('div', { class: 'list' }, c.rows.map(x => link('record-' + x.id, 'row', h('span', { class: 'main' }, h('b', {}, x.title), h('small', {}, `${x.label} · ${mask(app, money(x.payment.amount))} ${cadence(x.payment)}`)), h('span', { class: 'end num' }, cash(app, Math.round(x.annual / 12)), h('small', {}, ' a month'))))),
      h('p', { class: 'hint' }, 'These are monthly equivalents, so a yearly bill is spread over 12 months. A year has 52 weekly payments. Balances, valuations and savings are never counted. The total only covers payments you have recorded.')))) :
      h('div', { class: 'empty' }, h('p', {}, 'Add a regular payment to any record to see your commitments here.'), link('add', 'btn main', 'Add a record')));
}

export function searchScreen(app) {
  const out = h('div', { class: 'list', 'aria-live': 'polite' });
  const run = () => {
    const q = app.ui.q || '', hits = search(app.records, q);
    out.replaceChildren(...(hits.length ? hits.slice(0, 50).map(x => link('record-' + x.record.id, 'row', icon(x.record.icon), h('span', { class: 'main' }, h('b', {}, x.record.title), h('small', {}, x.field ? `${x.field.label}: ${fieldText(app, x.field)}` : x.label ? `Found in ${x.label.toLowerCase()}` : x.record.category)), icon('next', 'i go'))) :
      [h('p', { class: 'hint' }, q.trim() ? 'No matches. Try a provider, a field name or a word from your notes.' : 'Search names, details, notes, references and past values. Nothing you type leaves this device.')]));
  };
  run();
  return h('div', {}, h('header', { class: 'top' }, h('h1', {}, 'Search')), h('div', { class: 'sbox' }, icon('search'), h('input', { id: 'q', type: 'search', 'aria-label': 'Search your records', placeholder: 'Try “tyre pressure”', autocomplete: 'off', spellcheck: 'false', autofocus: true, value: app.ui.q || '', oninput: e => { app.ui.q = e.target.value; run(); } })), out);
}
