import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeader, unwrapDek, rewrapHeader, seal, open, checkHeader, WrongPassword, CorruptData } from '../js/core/crypto.js';
import { Vault, Throttled, Locked, delayAfter, passwordAdvice } from '../js/core/vault.js';
import { MemoryStore } from '../js/core/store.js';
import * as D from '../js/core/dates.js';
import { parseMoney, money, annual, commitments } from '../js/core/money.js';
import { parse, show, toRaw, safeUrl } from '../js/core/fields.js';
import { newRecord, newField, saveEdit, delta, duplicate } from '../js/core/records.js';
import { eventsOf, attention, renewalCost, markReviewed } from '../js/core/events.js';
import { search } from '../js/core/search.js';
import { TEMPLATES, QUICK, templateById } from '../js/core/templates.js';
import { demoRecords } from '../js/core/demo.js';

const PW = 'correct horse battery', PW2 = 'another long passphrase';
const make = (id, values = {}, title) => { const r = newRecord(templateById(id)); if (title) r.title = title; for (const f of r.fields) if (f.key in values) f.value = values[f.key]; return r; };
const latin = v => Buffer.from(v).toString('latin1');
const dump = async s => JSON.stringify([...s.meta]) + (await s.all()).map(i => i.id + latin(i.iv) + latin(i.ct)).join();

// ---------- security ----------
test('encrypts and decrypts, and binds each item to its id', async () => {
  const h = await createHeader(PW), k = await unwrapDek(h, PW);
  const box = await seal(k, 'a', { x: '£1,425 ✓' });
  assert.deepEqual(await open(k, 'a', box), { x: '£1,425 ✓' });
  await assert.rejects(open(k, 'b', box), CorruptData);
});
test('wrong password is refused', async () => { await assert.rejects(unwrapDek(await createHeader(PW), PW + 'x'), WrongPassword); });
test('nonces and salts are never reused', async () => {
  const h = await createHeader(PW), k = await unwrapDek(h, PW);
  const ivs = new Set(); for (let i = 0; i < 2000; i++) ivs.add(latin((await seal(k, 'a', 1)).iv));
  assert.equal(ivs.size, 2000);
  assert.notEqual(h.kdf.salt, (await rewrapHeader(h, PW, PW2)).kdf.salt);
});
test('any flipped bit is detected', async () => {
  const k = await unwrapDek(await createHeader(PW), PW), box = await seal(k, 'a', { x: 1 });
  for (const part of ['iv', 'ct']) { const b = structuredClone(box); b[part][3] ^= 1; await assert.rejects(open(k, 'a', b), CorruptData); }
});
test('unlocked key cannot be exported', async () => {
  await assert.rejects(crypto.subtle.exportKey('raw', await unwrapDek(await createHeader(PW), PW)));
});
test('weakened or absurd key settings are refused', async () => {
  const h = await createHeader(PW);
  for (const n of [1, 1000, 1e9]) assert.throws(() => checkHeader({ ...h, kdf: { ...h.kdf, iterations: n } }), CorruptData);
  await assert.rejects(unwrapDek({ ...h, kdf: { ...h.kdf, iterations: 700000 } }, PW), WrongPassword);
});
test('record size is hidden by padding', async () => {
  const k = await unwrapDek(await createHeader(PW), PW);
  assert.equal((await seal(k, 'a', 'x')).ct.length, (await seal(k, 'a', 'x'.repeat(700))).ct.length);
});
test('storage holds no plaintext, including history and record names', async () => {
  const s = new MemoryStore(), v = new Vault(s); await v.create(PW);
  await v.put(...demoRecords('2026-12-22'));
  const all = await dump(s);
  for (const w of ['Mortgage', 'Northgate', 'Halden', '142500', 'Sam', 'Old Mill', 'insurance', PW]) assert.ok(!all.includes(w), w);
});
test('locking clears decrypted state and refuses access', async () => {
  const v = new Vault(new MemoryStore()); await v.create(PW); await v.put(make('mortgage'));
  v.lock(); assert.equal(v.unlocked, false);
  assert.throws(() => v.list('record'), Locked);
  await assert.rejects(v.put(make('energy')), Locked); await assert.rejects(v.exportBackup(), Locked);
  await v.unlock(PW); assert.equal(v.list('record').length, 1);
});
test('locking during an unlock wins', async () => {
  const v = new Vault(new MemoryStore()); await v.create(PW); v.lock();
  const p = v.unlock(PW); await new Promise(r => setTimeout(r, 5)); v.lock();
  await assert.rejects(p, Locked); assert.equal(v.unlocked, false);
});
test('failed attempts slow down, survive a restart and reset on success', async () => {
  let t = 1e12; const s = new MemoryStore(), v = new Vault(s, () => t); await v.create(PW); v.lock();
  for (let i = 0; i < 3; i++) await assert.rejects(v.unlock('nope nope nope'), WrongPassword);
  await assert.rejects(new Vault(s, () => t).unlock(PW), Throttled);
  t += 5000; await v.unlock(PW); assert.equal(await v.waitMs(), 0);
  assert.deepEqual([2, 3, 4, 20].map(delayAfter), [0, 5000, 10000, 300000]);
});
test('password change: new works, old does not, records are intact', async () => {
  const s = new MemoryStore(), v = new Vault(s); await v.create(PW); await v.put(make('mortgage'));
  await assert.rejects(v.changePassword('not the password', PW2), WrongPassword);
  await v.changePassword(PW, PW2); v.lock();
  await assert.rejects(v.unlock(PW), WrongPassword); await v.unlock(PW2); assert.equal(v.list('record').length, 1);
});
test('a damaged record is reported and the rest still open', async () => {
  const s = new MemoryStore(), v = new Vault(s); await v.create(PW); const a = make('mortgage'); await v.put(a, make('energy')); v.lock();
  s.items.get(a.id).ct[0] ^= 1;
  assert.deepEqual(await v.unlock(PW), { damaged: 1 }); assert.equal(v.list('record').length, 1);
});
test('ciphertext cannot be swapped between records', async () => {
  const s = new MemoryStore(), v = new Vault(s); await v.create(PW); const a = make('mortgage'), b = make('energy'); await v.put(a, b); v.lock();
  s.items.get(a.id).ct = s.items.get(b.id).ct; s.items.get(a.id).iv = s.items.get(b.id).iv;
  assert.equal((await v.unlock(PW)).damaged, 1);
});
test('backup restores on another device and has no plaintext', async () => {
  const v = new Vault(new MemoryStore()); await v.create(PW); const recs = demoRecords('2026-12-22'); await v.put(...recs);
  const text = await v.exportBackup();
  assert.ok(!text.includes('Mortgage') && !Buffer.from(JSON.parse(text).ct, 'base64').includes('Mortgage'));
  await assert.rejects(Vault.readBackup(text, PW2), WrongPassword);
  const other = new Vault(new MemoryStore()); const p = await Vault.readBackup(text, PW);
  assert.equal(p.records.length, recs.length); await other.restore(p); other.lock(); await other.unlock(PW);
  assert.deepEqual(other.get(recs[0].id), v.get(recs[0].id));
});
test('changed, cut or foreign backups are refused before anything is replaced', async () => {
  const v = new Vault(new MemoryStore()); await v.create(PW); await v.put(make('mortgage')); const b = JSON.parse(await v.exportBackup());
  const no = (x, E = CorruptData) => assert.rejects(Vault.readBackup(typeof x === 'string' ? x : JSON.stringify(x), PW), E);
  await no({ ...b, createdAt: '2020-01-01T00:00:00.000Z' }); await no({ ...b, ct: b.ct.slice(0, -8) }); await no({ ...b, format: 9 });
  await no('{}'); await no('not json'); await no(JSON.stringify(b).slice(0, 200)); assert.equal(v.list('record').length, 1);
});
test('password advice', () => {
  assert.equal(passwordAdvice('short').ok, false); assert.equal(passwordAdvice('aaaaaaaaaaaaaaa').ok, false);
  assert.equal(passwordAdvice('password123456').ok, false); assert.equal(passwordAdvice(PW).level, 2);
});

test('source rules: no HTML injection routes, no outside code, offline list complete', async () => {
  const { readdirSync, readFileSync } = await import('node:fs'); const root = new URL('..', import.meta.url).pathname;
  const files = ['js/core', 'js/ui'].flatMap(d => readdirSync(root + d).map(f => `${d}/${f}`)), sw = readFileSync(root + 'sw.js', 'utf8');
  for (const f of files) {
    const src = readFileSync(root + f, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'console.', 'fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'Math.random']) assert.ok(!src.includes(bad), `${f}: ${bad}`);
    assert.ok(sw.includes(`'${f.split('/')[2].replace('.js', '')}'`), `${f} is missing from sw.js`);
  }
});

// ---------- fields and records ----------
test('money parsing is exact and strict', () => {
  assert.deepEqual(['1,425', '£1425.5', '0.29', '1.005', '12,34', '-5', 'abc', '1e5'].map(parseMoney), [142500, 142550, 29, null, null, null, null, null]);
  assert.equal(money(142500), '£1,425'); assert.equal(money(1099), '£10.99');
});
test('every field type survives display to input to storage', () => {
  const vals = { text: 'a', long: 'b', number: 24.5, currency: 1099, percent: 3.29, date: '2028-02-29', bool: false, tel: '+44 1632 960000', email: 'a@example.com', url: 'https://example.com/', ref: 'X1', select: 'B', payment: { amount: 72800, every: 1, unit: 'year' } };
  for (const [type, value] of Object.entries(vals)) { const f = { type, value, options: ['A', 'B'] }; assert.deepEqual(parse(f, toRaw(f)).value, value, type); assert.ok(show(f) !== ''); }
});
test('bad input is refused, blanks are allowed', () => {
  for (const [type, raw] of [['date', '2027-02-29'], ['currency', 'lots'], ['percent', 'x'], ['email', 'a@b'], ['url', 'javascript:alert(1)'], ['payment', { amount: '5', every: '0', unit: 'month' }], ['payment', { amount: '5', every: '1', unit: 'constructor' }]]) assert.ok(parse({ type }, raw).error, type);
  assert.equal(parse({ type: 'date' }, '').value, null);
  for (const u of ['javascript:alert(1)', 'data:text/html,x', 'JaVaScRiPt:x', 'file:///etc']) assert.equal(safeUrl(u), null);
});
test('history keeps old values; corrections and first entries do not add any', () => {
  const a = make('insurance', { pay: { amount: 72800, every: 1, unit: 'year' } });
  const b = structuredClone(a); b.fields[0].value.amount = 68000; b.fields[1].value = 40000;
  const saved = saveEdit(a, b, { reason: 'Renewed' });
  assert.equal(saved.history.length, 1); assert.equal(saved.history[0].changes.length, 1); assert.equal(saved.history[0].changes[0].from.amount, 72800);
  const d = delta(saved.history[0].changes[0]); assert.equal(d.diff, -4800); assert.equal(d.pct.toFixed(1), '-6.6');
  assert.equal(saveEdit(a, b, { correction: true }).history.length, 0); assert.equal(a.fields[0].value.amount, 72800);
});
test('removing a field with a value keeps that value in history; renaming is not a change', () => {
  const a = make('info', { a: 'Sage' }), b = structuredClone(a); b.fields[0].label = 'Hall';
  assert.equal(saveEdit(a, b).history.length, 0); b.fields = []; assert.equal(saveEdit(a, b).history[0].changes[0].from, 'Sage');
});
test('changing how often you pay compares yearly cost', () => {
  const d = delta({ type: 'payment', from: { amount: 1000, every: 1, unit: 'month' }, to: { amount: 10000, every: 1, unit: 'year' } });
  assert.equal(d.diff, -2000);
});
test('custom fields and duplicates', () => {
  const r = make('custom'); r.fields.push({ ...newField('Filter size', 'text'), value: '20 inch' });
  const c = duplicate(r); assert.notEqual(c.id, r.id); assert.equal(c.fields[0].value, '20 inch'); assert.equal(search([r], 'filter').length, 1);
});
test('templates are well formed', () => {
  for (const t of [...TEMPLATES, ...QUICK]) {
    const keys = t.fields.map(f => f.key); assert.equal(new Set(keys).size, keys.length, t.id);
    for (const f of t.fields) { assert.ok(!('value' in f)); if (f.cost) assert.ok(keys.includes(f.cost)); if (f.type === 'select') assert.ok(f.options.length); }
    if (t.term) assert.ok(t.term.every(k => keys.includes(k)));
  }
});

// ---------- finance ----------
test('payments convert to monthly and yearly, rounding once', () => {
  assert.equal(annual({ amount: 1000, every: 1, unit: 'week' }), 52000); assert.equal(annual({ amount: 3000, every: 3, unit: 'month' }), 12000); assert.equal(annual({ amount: 5000, every: 2, unit: 'year' }), 2500);
  const y = a => make('subscription', { pay: { amount: a, every: 1, unit: 'year' } });
  assert.equal(commitments([y(1000), y(1000), y(1000)]).monthly, 250); // 83.33 x 3, not 83 x 3
});
test('balances, blanks, archived and already-counted payments stay out', () => {
  const p = { amount: 1000, every: 1, unit: 'month' };
  const archived = { ...make('subscription', { pay: p }), archived: true };
  const c = commitments([make('savings', { balance: 9e6, in: 5000 }), make('pension', { value: 1e7 }), make('energy'), archived, make('insurance', { pay: { ...p, skip: true } }), make('energy', { pay: p })]);
  assert.equal(c.monthly, 1000); assert.equal(c.rows.length, 1);
});

// ---------- dates ----------
test('month ends, leap years and clock changes', () => {
  assert.equal(D.addMonths('2027-01-31', 1), '2027-02-28'); assert.equal(D.addMonths('2028-01-31', 1), '2028-02-29'); assert.equal(D.addMonths('2027-03-31', -1), '2027-02-28'); assert.equal(D.addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(D.nextAnnual('2000-02-29', '2027-01-01'), '2027-02-28'); assert.equal(D.nextAnnual('2000-02-29', '2028-01-01'), '2028-02-29'); assert.equal(D.nextAnnual('1990-12-22', '2026-12-22'), '2026-12-22'); assert.equal(D.nextAnnual('1990-12-21', '2026-12-22'), '2027-12-21');
  assert.equal(D.daysBetween('2027-03-27', '2027-03-29'), 2); assert.equal(D.daysBetween('2026-12-22', '2027-02-15'), 55); assert.equal(D.daysBetween('2026-12-22', '2027-03-18'), 86);
  assert.equal(D.isDate('2027-02-29'), false); assert.equal(D.until('2026-12-22', '2028-09-30'), '21 months');
});
test('today is the local date', () => { assert.equal(D.today(new Date(2027, 5, 1, 0, 5)), '2027-06-01'); assert.equal(D.today(new Date(2027, 5, 1, 23, 55)), '2027-06-01'); });
test('attention window, overdue, reviewed and a new date', () => {
  const T = '2026-12-22', r = make('insurance', { end: '2027-01-19', pay: { amount: 72800, every: 1, unit: 'year' } });
  assert.equal(eventsOf([r], T)[0].status, 'soon'); assert.equal(eventsOf([r], '2026-12-21')[0].status, 'ok'); assert.equal(eventsOf([r], '2027-01-20')[0].status, 'overdue');
  assert.equal(renewalCost(eventsOf([r], T), T, 90), 72800); assert.equal(renewalCost(eventsOf([r], T), T, 27), 0);
  const done = markReviewed(r, 'end', '2027-01-19'); assert.equal(attention(eventsOf([done], T)).length, 0);
  done.fields.find(f => f.key === 'end').value = '2027-01-10'; assert.equal(attention(eventsOf([done], T)).length, 1);
});
test('a yearly review does not hide next year', () => {
  const r = markReviewed(make('person', { date: '1990-01-03' }), 'date', '2027-01-03');
  assert.equal(attention(eventsOf([r], '2026-12-30')).length, 0); assert.equal(attention(eventsOf([r], '2027-12-30')).length, 1);
});
test('demo data is valid on awkward days', () => {
  for (const day of ['2026-12-22', '2027-01-31', '2028-02-29', '2027-08-31', '2027-03-01'])
    for (const r of demoRecords(day)) for (const f of r.fields) if (f.value !== null) assert.deepEqual(parse(f, toRaw(f)).value, f.value, `${day} ${r.title} ${f.label}`);
});

// ---------- search and scale ----------
test('search finds by name, field, value, note and history', () => {
  const recs = demoRecords('2026-12-22'), first = q => search(recs, q)[0]?.record.title;
  assert.equal(first('mortgage'), 'Mortgage'); assert.equal(first('tyre pressure'), 'Family car'); assert.equal(first('electricity'), 'Home energy');
  assert.equal(first('product transfer'), 'Mortgage'); assert.equal(first('old mill'), 'Home energy'); assert.deepEqual(search(recs, 'zzz'), []);
});
test('1,000 records: unlock and search stay quick', async () => {
  const v = new Vault(new MemoryStore()); await v.create(PW);
  await v.put(...Array.from({ length: 1000 }, (_, i) => make('energy', { provider: 'P' + i }))); v.lock();
  let t = performance.now(); await v.unlock(PW); const unlock = performance.now() - t; const recs = v.list('record');
  t = performance.now(); search(recs, 'p999'); const find = performance.now() - t;
  console.log(`  unlock ${unlock.toFixed(0)} ms, search ${find.toFixed(0)} ms`); assert.ok(unlock < 5000 && find < 500);
});
