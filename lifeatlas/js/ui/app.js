// Application shell: state, routing, locking and saving.
import { h, icon, logo } from './dom.js';
import { Vault } from '../core/vault.js';
import { IdbStore, MemoryStore } from '../core/store.js';
import { saveEdit } from '../core/records.js';
import { today, daysBetween } from '../core/dates.js';
import { demoRecords, DEMO_PASSWORD } from '../core/demo.js';
import * as gate from './lock.js';
import { overview, life, timeline, insights, searchScreen } from './screens.js';
import { detail, add, edit } from './record.js';
import { settings } from './settings.js';
import { go } from './parts.js';

const root = document.getElementById('app');
const DEFAULTS = { id: 'settings', kind: 'settings', autoLock: 3, background: 30, privacy: false, lastBackupAt: null };
const NAV = [['overview', 'Overview', 'overview'], ['life', 'My Life', 'life'], ['add', 'Add', 'plus'], ['timeline', 'Timeline', 'timeline'], ['insights', 'Insights', 'insights']];
// Only the colour theme is kept outside the vault, so the lock screen can use it.
const themeStore = { get: () => { try { return localStorage.getItem('la-theme') || 'system'; } catch { return 'system'; } }, set: v => { try { localStorage.setItem('la-theme', v); } catch { /* private browsing */ } } };

const app = {
  vault: new Vault(new IdbStore()), demo: false, demoOnly: document.documentElement.hasAttribute('data-demo-only'),
  records: [], settings: { ...DEFAULTS }, draft: null, ui: {}, theme: 'system', today: today(), timers: new Set(), trail: 0,

  // ---- state ----
  async refresh() {
    if (!this.vault.unlocked) return;
    this.records = this.vault.list('record'); this.settings = { ...DEFAULTS, ...this.vault.get('settings') }; this.draft = this.vault.get('draft') || null;
  },
  later(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); },
  async write(...items) {
    try { await this.vault.put(...items); await this.refresh(); this.tell('changed'); return true; }
    catch (e) { if (this.vault.unlocked) this.toast(`Not saved. ${e.name === 'QuotaExceededError' ? 'This device is out of space.' : 'Your browser refused to store it.'}`); return false; }
  },
  async saveRecord(before, after, opts) {
    before = this.records.find(r => r.id === before.id) || before; // another tab may have saved since
    const next = saveEdit(before, after, opts);
    if (await this.write(next)) { this.render(); this.toast('Saved', () => this.write(before)); }
  },
  async replaceRecord(before, after, message) { if (await this.write(after)) { this.render(); this.toast(message, () => this.write(before)); } },
  async addRecord(r) { if (await this.write(r)) this.toast('Added', async () => { await this.vault.remove(r.id); await this.refresh(); go('overview'); }); },
  async deleteRecord(r) { await this.vault.remove(r.id); await this.refresh(); this.tell('changed'); go('life'); this.toast('Deleted', () => this.write(r)); },
  async setSettings(patch, redraw = true) { if (await this.write({ ...this.settings, ...patch }) && redraw) this.render(); },
  togglePrivacy() { return this.setSettings({ privacy: !this.settings.privacy }); },
  backupDue() { const s = this.settings.lastBackupAt; return !this.demo && this.records.length > 0 && (!s || daysBetween(today(new Date(s)), this.today) > 30); },

  // ---- drafts: encrypted like everything else ----
  pending: null, draftTimer: 0, flushing: null,
  keepDraft(d) { this.pending = d; clearTimeout(this.draftTimer); this.draftTimer = setTimeout(() => this.flushDraft(), 200); },
  flushDraft() { clearTimeout(this.draftTimer); const d = this.pending; this.pending = null; if (d && this.vault.unlocked) { this.draft = d; return (this.flushing = this.vault.put(d).catch(() => {})); } },
  async dropDraft() { clearTimeout(this.draftTimer); this.pending = null; await this.flushing; this.draft = null; if (this.vault.unlocked) await this.vault.remove('draft'); },
  draftNotice() {
    const d = this.draft; if (!d) return null;
    return h('div', { class: 'note' }, h('div', {}, h('b', {}, `Unsaved changes to ${d.record.title || 'a new record'}`), h('p', {}, 'Kept from before.')),
      h('button', { type: 'button', class: 'btn', onclick: async () => { await this.dropDraft(); this.render(); } }, 'Discard'), h('button', { type: 'button', class: 'btn main', onclick: () => { this.ui.useDraft = true; go(d.isNew ? 'new-' + d.record.template : 'edit-' + d.recordId); } }, 'Continue'));
  },

  // ---- gate ----
  async gate(name) { this.gateName = name; root.replaceChildren(gate[name](this)); root.querySelector('input:not([type=file])')?.focus(); window.scrollTo(0, 0); },
  async gateBack() { if (this.vault.unlocked) return this.render(); this.gate(await this.vault.exists() ? 'unlock' : 'welcome'); },
  async enter(hash) { this.gateName = null; await this.refresh(); this.touch(); if (hash && location.hash.slice(1) !== hash) go(hash); else this.render(); },
  async createVault(pw) { await this.vault.create(pw); await this.vault.put({ ...DEFAULTS }); navigator.storage?.persist?.().catch(() => {}); await this.enter('overview'); },
  async unlock(pw) { const { damaged } = await this.vault.unlock(pw); await this.enter(); if (damaged) this.toast(`${damaged} ${damaged === 1 ? 'item is' : 'items are'} damaged and can’t be opened. Restore a backup to get them back.`, null, 12000); },
  async restore(b) { this.flushDraft(); await this.vault.restore(b); this.tell('replaced'); await this.enter('overview'); this.toast('Backup restored'); },
  async startDemo() {
    this.demo = true; this.vault = new Vault(new MemoryStore());
    await this.vault.create(DEMO_PASSWORD); await this.vault.put({ ...DEFAULTS }, ...demoRecords(this.today)); await this.enter('overview');
  },
  async leaveDemo() { this.lock(false); this.demo = false; this.vault = new Vault(new IdbStore()); this.today = today(); await this.gate(!this.demoOnly && await this.vault.exists() ? 'unlock' : 'welcome'); },
  lock(show = true) {
    this.flushDraft(); this.vault.lock();
    this.records = []; this.draft = null; this.ui = {}; this.settings = { ...DEFAULTS };
    for (const t of this.timers) clearTimeout(t); this.timers.clear();
    this.clearToast(); document.querySelectorAll('dialog').forEach(d => { d.close(); d.remove(); });
    root.replaceChildren();
    if (show) { this.tell('lock'); this.gate('unlock'); }
  },
  async destroy() { this.lock(false); this.tell('replaced'); await this.vault.destroy(); history.replaceState(null, '', location.pathname); this.gate('welcome'); },

  // ---- other tabs ----
  tell(m) { if (!this.demo) channel?.postMessage(m); },

  // ---- chrome ----
  setTheme(v) { this.theme = v; themeStore.set(v); if (v === 'system') delete document.documentElement.dataset.look; else document.documentElement.dataset.look = v; },
  clearToast() { document.querySelector('.toast')?.remove(); },
  toast(text, undo, ms = 6000) {
    this.clearToast();
    const t = h('div', { class: 'toast', role: 'status' }, h('span', {}, text), undo ? h('button', { type: 'button', onclick: async () => { t.remove(); await undo(); this.render(); } }, 'Undo') : null);
    document.body.append(t); this.later(() => t.remove(), ms);
  },
  back() { if (this.trail > 1) history.back(); else go('overview'); },
  touch() { this.last = Date.now(); },

  render() {
    if (!this.vault.unlocked) return;
    this.today = today();
    const hash = location.hash.slice(1) || 'overview', [name] = hash.split('-'), arg = hash.slice(name.length + 1);
    const screens = { overview, life, add, timeline, insights, search: searchScreen, preferences: settings, record: a => detail(a, arg), edit: a => edit(a, { id: arg }), new: a => edit(a, { template: arg }) };
    const make = Object.hasOwn(screens, name) ? screens[name] : overview, same = this.shown === hash, y = window.scrollY;
    const on = { record: 'life', edit: 'life', new: 'add', search: 'overview' }[name] || name;
    const item = ([id, label, ic]) => h('a', { href: '#' + id, 'aria-current': on === id ? 'page' : null, class: id === 'add' ? 'plus' : '' }, icon(ic), h('span', {}, label));
    root.replaceChildren(h('a', { class: 'skip', href: '#' + hash, onclick: e => { e.preventDefault(); root.querySelector('main').focus(); } }, 'Skip to content'),
      h('nav', { 'aria-label': 'Main' }, h('div', { class: 'brand' }, logo(), h('span', {}, 'LifeAtlas')), NAV.map(item), h('div', { class: 'foot' }, h('a', { href: '#search', 'aria-current': name === 'search' ? 'page' : null }, icon('search'), h('span', {}, 'Search')), h('a', { href: '#preferences', 'aria-current': on === 'preferences' ? 'page' : null }, icon('gear'), h('span', {}, 'Settings')), h('button', { type: 'button', onclick: () => this.lock() }, icon('lock'), h('span', {}, 'Lock')))),
      h('main', { tabindex: '-1' }, make(this), this.demo ? h('p', { class: 'hint demo' }, 'Demo with made-up records. Nothing here is saved.') : null));
    window.scrollTo(0, same ? y : 0);
    if (!same && this.shown) (root.querySelector('[autofocus]') || root.querySelector('main')).focus({ preventScroll: true });
    this.shown = hash;
  },
};

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('lifeatlas') : null;
if (channel) channel.onmessage = async ({ data }) => {
  if (app.demo) return;
  if (data === 'changed' && app.vault.unlocked) { await app.vault.reload(); await app.refresh(); if (!root.querySelector('form') && !document.querySelector('dialog')) app.render(); }
  if (data === 'lock' && app.vault.unlocked) { app.lock(false); app.gate('unlock'); }
  if (data === 'replaced') { app.lock(false); app.gateBack(); }
};

addEventListener('hashchange', () => { app.flushDraft(); if (app.vault.unlocked) { document.querySelectorAll('dialog').forEach(d => d.close()); app.trail++; app.render(); } });
for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove']) addEventListener(e, () => app.touch(), { passive: true });
// Clock-based, so a sleeping device locks as soon as it wakes.
setInterval(() => { if (app.vault.unlocked && Date.now() - app.last > app.settings.autoLock * 60_000) app.lock(); }, 2000);
let left = 0, bg = 0;
document.addEventListener('visibilitychange', () => {
  const hidden = document.hidden; document.body.classList.toggle('covered', hidden);
  clearTimeout(bg);
  if (hidden) { left = Date.now(); app.flushDraft(); if (app.vault.unlocked) { if (app.settings.background === 0) app.lock(); else bg = setTimeout(() => app.vault.unlocked && app.lock(), app.settings.background * 1000); } }
  else if (app.vault.unlocked && Date.now() - left > app.settings.background * 1000) app.lock();
});
addEventListener('pagehide', () => { if (app.vault.unlocked) app.lock(); });
addEventListener('pageshow', e => { if (e.persisted) app.gateBack(); });

app.setTheme(themeStore.get());
(async () => {
  if (app.demoOnly) return app.startDemo();
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) return root.replaceChildren(h('main', { class: 'gate' }, h('h1', {}, 'This browser can’t run LifeAtlas'), h('p', {}, 'It needs a secure (https) address and encrypted storage support.')));
  try { await app.gate(await app.vault.exists() ? 'unlock' : 'welcome'); }
  catch { app.gate('welcome'); app.toast('This browser is blocking storage, so only the demo will work.', null, 12000); }
  if ('serviceWorker' in navigator) {
    const policy = globalThis.trustedTypes?.createPolicy('lifeatlas-sw', { createScriptURL: u => { if (u === './sw.js') return u; throw new TypeError('Blocked'); } });
    navigator.serviceWorker.register(policy ? policy.createScriptURL('./sw.js') : './sw.js').catch(() => {});
  }
})();
