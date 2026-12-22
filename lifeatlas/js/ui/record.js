// Record detail, Add, and the full edit form.
import { h, icon, iconBtn } from './dom.js';
import { link, go, amount, when, fieldText, fieldInput, quickEdit, confirmBox, dialog, mask } from './parts.js';
import { show, isMoney, isEmpty, toRaw, parse, FIELD_TYPES } from '../core/fields.js';
import { signed } from '../core/money.js';
import { delta, duplicate, newField, newRecord, changesBetween } from '../core/records.js';
import { eventsOf, markReviewed } from '../core/events.js';
import { daysBetween, longDate, shortDate, today as dayOf } from '../core/dates.js';
import { TEMPLATES, QUICK, CATEGORIES, templateById } from '../core/templates.js';

const day = iso => dayOf(new Date(iso));

export function detail(app, id) {
  const r = app.records.find(x => x.id === id);
  if (!r) return missing();
  const filled = r.fields.filter(f => !isEmpty(f.value)), blank = r.fields.length - filled.length;
  const hero = filled.find(f => f.s && f.type !== 'long') || null;
  const ev = eventsOf([{ ...r, archived: false }], app.today).filter(e => e.status !== 'ok');
  const menu = () => {
    const act = (label, fn, cls = '') => h('button', { type: 'button', class: 'mi ' + cls, onclick: () => { d.close(); fn(); } }, label);
    const d = dialog(r.title,
      act('Duplicate', async () => { const c = duplicate(r); await app.vault.put(c); await app.refresh(); go('record-' + c.id); }),
      act(r.archived ? 'Move out of archive' : 'Archive', () => app.replaceRecord(r, { ...r, archived: !r.archived }, r.archived ? 'Moved out of archive' : 'Archived')),
      act('Delete permanently', () => confirmBox(`Delete ${r.title}?`, 'This removes the record and its history from this device. Archive it instead if you might need it again.', 'Delete', () => app.deleteRecord(r)), 'bad'),
      act('Cancel', () => {}));
  };
  const term = r.term?.map(k => r.fields.find(f => f.key === k)), showTerm = term?.every(f => f?.value) && term[1].value > term[0].value;

  return h('div', { class: 'detail' },
    h('header', { class: 'top' }, iconBtn('back', 'Back', () => app.back()), h('div', { class: 'tools' },
      iconBtn('pin', r.pinned ? 'Unpin from Overview' : 'Pin to Overview', () => app.replaceRecord(r, { ...r, pinned: !r.pinned }, r.pinned ? 'Unpinned' : 'Pinned to Overview'), { 'aria-pressed': String(r.pinned) }),
      h('button', { type: 'button', class: 'btn', onclick: menu }, 'More'), link('edit-' + r.id, 'btn main', 'Edit'))),
    h('div', { class: 'title' }, h('p', { class: 'cat' }, icon(r.icon), r.category, r.archived ? ' · Archived' : ''), h('h1', {}, r.title)),
    ev.map(e => h('div', { class: 'note ' + e.status }, h('div', {}, h('b', {}, e.label), h('p', {}, longDate(e.date))), e.status === 'reviewed' ? h('span', { class: 'when' }, icon('check'), 'Reviewed') : [when(app, e),
      h('button', { type: 'button', class: 'btn', onclick: () => app.replaceRecord(r, markReviewed(r, e.key, e.date), 'Marked as reviewed') }, 'Mark reviewed')])),
    hero ? h('section', { class: 'money' }, isMoney(hero) ? amount(app, show(hero), 'figure') : h('span', { class: 'figure' + (show(hero).length > 14 ? ' long' : '') }, show(hero, hero.value, true)), h('p', { class: 'under' }, hero.label)) : null,
    showTerm ? termLine(app, term[0], term[1]) : null,
    h('div', { class: 'cols' }, h('div', {},
      h('section', {}, h('div', { class: 'sh' }, h('h2', {}, 'Details'), h('span', { class: 'hint' }, filled.length ? 'Tap a value to change it' : '')),
        filled.length ? h('dl', { class: 'facts' }, filled.map(f => h('div', {}, h('dt', {}, f.label), h('dd', {}, h('button', { type: 'button', class: 'val num', 'aria-label': `${f.label}: ${fieldText(app, f)}. Change`, onclick: () => quickEdit(app, r, f) }, fieldText(app, f)),
          f.type === 'url' ? h('a', { class: 'more', href: f.value, target: '_blank', rel: 'noopener noreferrer' }, 'Open') : null)))) : h('p', { class: 'hint' }, 'No details yet.'),
        blank ? link('edit-' + r.id, 'more', `Fill in ${blank} more ${blank === 1 ? 'detail' : 'details'}`) : null)),
    h('div', {}, r.notes ? h('section', {}, h('h2', {}, 'Notes'), h('p', { class: 'notes' }, r.notes)) : null,
      r.history.length ? h('section', {}, h('h2', {}, 'History'), h('ol', { class: 'hist' }, r.history.map(x => h('li', {}, h('p', { class: 'hd' }, longDate(day(x.at)), x.reason ? ` · ${x.reason}` : ''), x.changes.map(c => change(app, c)))))) : null,
      h('p', { class: 'hint' }, `Last updated ${longDate(day(r.updatedAt))}. Added ${longDate(day(r.createdAt))}.`))));
}

function change(app, c) {
  const d = delta(c), cashy = isMoney(c), t = v => v === null ? 'removed' : fieldText(app, c, v);
  let diff = '';
  if (d && d.diff) {
    const sgn = d.diff > 0 ? '+' : '−', perYear = c.type === 'payment' && (c.from.unit !== c.to.unit || c.from.every !== c.to.every) ? ' a year' : '';
    diff = c.type === 'currency' || c.type === 'payment' ? mask(app, signed(Math.round(d.diff))) + perYear : `${sgn}${Math.abs(d.diff)}${c.type === 'percent' ? ' points' : ''}`;
    if (d.pct !== null && c.type !== 'percent' && !(cashy && app.settings.privacy)) diff += ` (${sgn}${Math.abs(d.pct).toFixed(1)}%)`;
  }
  return h('div', { class: 'chg' }, h('span', {}, c.label), h('span', { class: 'num' }, h('s', {}, t(c.from)), h('span', { class: 'sr' }, ' changed to '), icon('next'), t(c.to)), diff ? h('small', { class: 'num' }, diff) : null);
}

// Same idea as the horizon: a line is time, a dot is a moment.
function termLine(app, a, b) {
  const p = Math.min(100, Math.max(0, daysBetween(a.value, app.today) / daysBetween(a.value, b.value) * 100));
  return h('div', { class: 'term', role: 'img', 'aria-label': `${Math.round(p)}% of the way from ${longDate(a.value)} to ${longDate(b.value)}` },
    h('span', { class: 'bar' }, h('i', { width: p + '%' }), h('b', { left: p + '%' })), h('span', { class: 'cap' }, h('span', {}, shortDate(a.value)), h('span', {}, shortDate(b.value))));
}
const missing = () => h('div', { class: 'empty' }, h('p', {}, 'This record isn’t in your vault. It may have been deleted.'), link('life', 'btn main', 'Go to My Life'));

export function add(app) {
  const recent = [...new Set([...app.records].sort((a, b) => a.createdAt < b.createdAt ? 1 : -1).map(r => r.template))].map(templateById).filter(t => t && TEMPLATES.includes(t)).slice(0, 3);
  const tile = t => link('new-' + t.id, 'row', icon(t.icon), h('span', { class: 'main' }, h('b', {}, t.name)), icon('next', 'i go'));
  const list = h('div', {}), group = (name, ts) => ts.length ? h('section', {}, h('h2', {}, name), h('div', { class: 'list two' }, ts.map(tile))) : null;
  const draw = q => {
    const w = q.trim().toLowerCase(), hit = [...QUICK, ...TEMPLATES].filter(t => [t.name, t.category, ...t.fields.map(f => f.label)].join(' ').toLowerCase().includes(w));
    list.replaceChildren(...(w ? [group('Matching templates', hit) || h('p', { class: 'hint' }, 'No template for that. Use a custom record and add your own fields.'), !hit.length && h('div', { class: 'list' }, tile(QUICK[2]))].filter(Boolean)
      : [group('Quick start', QUICK), group('Recently used', recent), group('Popular', TEMPLATES.filter(t => t.popular && !recent.includes(t))), group('More', TEMPLATES.filter(t => !t.popular && !recent.includes(t)))].filter(Boolean)));
  };
  draw('');
  return h('div', {}, h('header', { class: 'top' }, h('h1', {}, 'Add')), h('div', { class: 'sbox' }, icon('search'), h('input', { id: 'tq', type: 'search', 'aria-label': 'Search templates', placeholder: 'Search templates', autocomplete: 'off', oninput: e => draw(e.target.value) })), list);
}

const LEADS = [['', 'Not on the timeline'], ['0 day', 'On the timeline, no early notice'], ['1 week', '1 week before'], ['2 week', '2 weeks before'], ['28 day', '28 days before'], ['30 day', '30 days before'], ['45 day', '45 days before'], ['1 month', '1 month before'], ['2 month', '2 months before'], ['3 month', '3 months before'], ['6 month', '6 months before'], ['9 month', '9 months before'], ['12 month', '12 months before']];

export function edit(app, { id, template }) {
  const draft = app.draft && (id ? app.draft.recordId === id : app.draft.isNew && app.draft.record.template === template) && app.ui.useDraft ? app.draft : null;
  app.ui.useDraft = false;
  const before = id ? app.records.find(r => r.id === id) : null;
  if (id && !before) return missing();
  if (!id && !templateById(template)) return missing();
  const rec = structuredClone(draft?.record || before || newRecord(templateById(template)));
  const raw = draft?.raw || Object.fromEntries(rec.fields.map(f => [f.key, toRaw(f)]));
  let title = rec.title, reason = '', correction = false, inputs = [];
  if (!before && !draft && QUICK.some(q => q.id === template)) rec.title = title = '';
  const touch = () => app.keepDraft({ id: 'draft', kind: 'draft', recordId: rec.id, isNew: !before, record: { ...rec, title }, raw, at: new Date().toISOString() });

  const fieldsBox = h('div', { class: 'fields' }), titleErr = h('p', { class: 'err', id: 'te', hidden: true });
  const drawFields = focusKey => {
    inputs = rec.fields.map((f, i) => {
      const inp = fieldInput(f, raw[f.key], v => { raw[f.key] = v; touch(); }); inp.f = f;
      const move = d => { rec.fields.splice(i, 1); rec.fields.splice(i + d, 0, f); touch(); drawFields(f.key); };
      const name = f.renaming ? h('input', { class: 'ren', 'aria-label': 'Field name', value: f.label, maxlength: 80, oninput: e => { if (e.target.value.trim()) f.label = e.target.value.trim(); touch(); } }) : h('label', { for: inp.id }, f.label);
      inp.box = h('div', { class: 'fld' }, h('div', { class: 'fl' }, name, app.ui.arrange ? h('span', { class: 'fa' },
        iconBtn('up', `Move ${f.label} up`, () => move(-1), { disabled: i === 0 }), h('button', { type: 'button', class: 'more', onclick: () => { f.renaming = !f.renaming; drawFields(); } }, f.renaming ? 'Done' : 'Rename'),
        iconBtn('x', `Remove ${f.label}`, () => { rec.fields.splice(i, 1); touch(); drawFields(); })) : null), inp.el, inp.err,
      f.type === 'date' ? h('div', { class: 'rem' }, h('select', { 'aria-label': `${f.label}: when it needs attention`, onchange: e => { const [n, u] = e.target.value.split(' '); f.lead = u ? [Number(n), u] : null; touch(); } },
        LEADS.map(([v, t]) => h('option', { value: v, selected: v === (f.lead ? f.lead.join(' ') : '') }, t))),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!f.annual, onchange: e => { f.annual = e.target.checked; touch(); } }), 'Repeats every year')) : null);
      return inp;
    });
    fieldsBox.replaceChildren(...inputs.map(x => x.box));
    if (focusKey) inputs.find(x => x.f.key === focusKey)?.focus();
  };
  drawFields();

  const addField = () => {
    let label = '', type = 'text', opts = '';
    const oBox = h('label', { hidden: true }, h('span', {}, 'Choices, separated by commas'), h('input', { autocomplete: 'off', oninput: e => { opts = e.target.value; } })), err = h('p', { class: 'err', hidden: true });
    const d = dialog('Add a field', h('form', { novalidate: true, onsubmit: e => {
      e.preventDefault();
      const options = opts.split(',').map(x => x.trim()).filter(Boolean);
      const problem = !label.trim() ? 'Give the field a name.' : type === 'select' && options.length < 2 ? 'Add at least two choices.' : '';
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      const f = newField(label.trim().slice(0, 80), type, { ...(type === 'select' ? { options } : {}), ...(type === 'date' ? { lead: [1, 'month'] } : {}), s: rec.fields.length < 3 });
      rec.fields.push(f); raw[f.key] = toRaw(f); d.close(); touch(); drawFields(f.key);
    } }, h('label', {}, h('span', {}, 'Name'), h('input', { autocomplete: 'off', maxlength: 80, oninput: e => { label = e.target.value; } })),
    h('label', {}, h('span', {}, 'Type'), h('select', { onchange: e => { type = e.target.value; oBox.hidden = type !== 'select'; } }, Object.entries(FIELD_TYPES).map(([v, t]) => h('option', { value: v }, t)))), oBox, err,
    h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'btn main' }, 'Add field'))));
  };

  const keep = h('div', { class: 'keep' }), cats = [...new Set([...CATEGORIES, ...app.records.map(r => r.category)])];
  const titleIn = h('input', { id: 'title', value: title, maxlength: 120, autocomplete: 'off', placeholder: template === 'note' ? 'What is this about?' : 'Give it a name', 'aria-describedby': 'te', oninput: e => { title = e.target.value; touch(); } });
  const save = async e => {
    e.preventDefault();
    titleErr.hidden = !!title.trim(); titleErr.textContent = title.trim() ? '' : 'Give the record a name.';
    const res = inputs.map(i => i.check()), badAt = res.findIndex(r => r.error);
    if (!title.trim()) return titleIn.focus();
    if (badAt >= 0) return inputs[badAt].focus();
    rec.title = title.trim(); rec.category = rec.category.trim() || 'General';
    rec.fields.forEach((f, i) => { f.value = res[i].value; delete f.renaming; });
    // Ask about history only when something recorded is about to change.
    if (before && changesBetween(before, rec).length && !keep.firstChild) {
      const c = changesBetween(before, rec);
      keep.replaceChildren(h('h2', {}, 'Keep the old values in history?'), h('ul', {}, c.map(x => h('li', {}, `${x.label}: ${fieldText(app, x, x.from)} to ${x.to === null ? 'removed' : fieldText(app, x, x.to)}`))),
        h('label', {}, h('span', {}, 'Reason (optional)'), h('input', { maxlength: 300, autocomplete: 'off', oninput: ev => { reason = ev.target.value; } })),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: ev => { correction = ev.target.checked; } }), 'I’m correcting a mistake, so don’t keep the old values'));
      keep.scrollIntoView({ block: 'center' }); keep.querySelector('input').focus(); return;
    }
    await app.dropDraft();
    if (before) await app.saveRecord(before, rec, { reason, correction }); else await app.addRecord(rec);
    location.replace('#record-' + rec.id);
  };
  const cancel = async () => { await app.dropDraft(); app.back(); };
  const catIn = h('input', { id: 'cat', value: rec.category, list: 'cats', maxlength: 60, autocomplete: 'off', oninput: e => { rec.category = e.target.value; touch(); } });
  return h('form', { class: 'edit', novalidate: true, onsubmit: save },
    h('header', { class: 'top' }, h('button', { type: 'button', class: 'btn', onclick: cancel }, 'Cancel'), h('button', { class: 'btn main' }, 'Save')),
    h('h1', {}, before ? `Edit ${before.title}` : template === 'note' ? 'Quick note' : `New ${QUICK.some(q => q.id === template) ? (template === 'date' ? 'important date' : 'record') : templateById(template).name.toLowerCase()}`),
    before || template === 'note' ? null : h('p', { class: 'hint' }, 'Fill in what you know. Everything except the name is optional.'),
    h('div', { class: 'fields' }, h('div', { class: 'fld' }, h('label', { for: 'title' }, 'Name'), titleIn, titleErr), h('div', { class: 'fld' }, h('label', { for: 'cat' }, 'Category'), catIn, h('datalist', { id: 'cats' }, cats.map(c => h('option', { value: c }))))),
    fieldsBox,
    h('div', { class: 'fbar' }, h('button', { type: 'button', class: 'btn', onclick: addField }, icon('plus'), 'Add a field'), rec.fields.length ? h('button', { type: 'button', class: 'btn', 'aria-pressed': String(!!app.ui.arrange), onclick: e => { app.ui.arrange = !app.ui.arrange; e.currentTarget.setAttribute('aria-pressed', String(app.ui.arrange)); drawFields(); } }, 'Rename, move or remove fields') : null),
    h('div', { class: 'fld' }, h('label', { for: 'notes' }, 'Notes'), h('textarea', { id: 'notes', rows: template === 'note' ? 10 : 4, maxlength: 20000, value: rec.notes, oninput: e => { rec.notes = e.target.value; touch(); } })), keep);
}
