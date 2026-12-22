// The vault: authentication, locking, encrypted items, backup and restore.
// Decrypted items live only in #items while unlocked.
import { createHeader, unwrapDek, rewrapHeader, checkHeader, seal, open, toB64, fromB64, CorruptData, WrongPassword, FORMAT } from './crypto.js';

export const MIN_PASSWORD = 12;
const MAX_BACKUP_CHARS = 60_000_000;
const itemAAD = (vaultId, id) => `lifeatlas|item|${FORMAT}|${vaultId}|${id}`;
const backupAAD = b => `lifeatlas|backup|${b.format}|${b.createdAt}|${JSON.stringify([b.header.vaultId, b.header.kdf, b.header.wrap])}`;

export class Throttled extends Error {
  constructor(ms) { super('Too many attempts.'); this.name = 'Throttled'; this.ms = ms; }
}
export class Locked extends Error { constructor() { super('The vault is locked.'); this.name = 'Locked'; } }

// 3 free tries, then 5s, 10s, 20s ... up to 5 minutes. This slows someone at the
// screen; PBKDF2 is what slows someone who has copied the storage.
export const delayAfter = fails => fails < 3 ? 0 : Math.min(5000 * 2 ** (fails - 3), 300_000);

export class Vault {
  #store; #dek = null; #header = null; #items = null; #session = 0; #now;
  constructor(store, now = () => Date.now()) { this.#store = store; this.#now = now; }

  get unlocked() { return !!this.#dek; }
  async exists() { return !!(await this.#store.getMeta('header')); }

  async create(password) {
    if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
    if (await this.exists()) throw new Error('A vault already exists on this device.');
    const header = await createHeader(password);
    const dek = await unwrapDek(header, password);
    await this.#store.commit({ clear: true, meta: { header, attempts: { fails: 0, until: 0 } } });
    this.#begin(header, dek, new Map());
  }

  #begin(header, dek, items) { this.#session++; this.#header = header; this.#dek = dek; this.#items = items; }

  async waitMs() {
    const a = await this.#store.getMeta('attempts');
    // The cap also covers a device clock that was moved backwards.
    return a ? Math.max(0, Math.min(a.until - this.#now(), 300_000)) : 0;
  }

  async unlock(password) {
    const ms = await this.waitMs();
    if (ms > 0) throw new Throttled(ms);
    const session = ++this.#session;
    const header = await this.#store.getMeta('header');
    let dek;
    try { dek = await unwrapDek(header, password); }
    catch (e) {
      if (e instanceof WrongPassword) {
        const fails = ((await this.#store.getMeta('attempts'))?.fails || 0) + 1;
        await this.#store.setMeta('attempts', { fails, until: this.#now() + delayAfter(fails) });
      }
      throw e;
    }
    const { items, damaged } = await this.#load(header, dek);
    if (session !== this.#session) throw new Locked(); // locked again while working
    await this.#store.setMeta('attempts', { fails: 0, until: 0 });
    this.#begin(header, dek, items);
    return { damaged };
  }

  // One damaged record is reported, not hidden, and does not block the rest.
  async #load(header, dek) {
    const items = new Map(); let damaged = 0;
    for (const box of await this.#store.all()) {
      try { items.set(box.id, await open(dek, itemAAD(header.vaultId, box.id), box)); }
      catch { damaged++; }
    }
    return { items, damaged };
  }

  async reload() {
    if (!this.#dek) return;
    const session = this.#session;
    const { items } = await this.#load(this.#header, this.#dek);
    if (session === this.#session && this.#dek) this.#items = items;
  }

  lock() { this.#session++; this.#dek = null; this.#header = null; this.#items?.clear(); this.#items = null; }

  #need() { if (!this.#dek) throw new Locked(); }
  get(id) { this.#need(); return structuredClone(this.#items.get(id)); }
  list(kind) { this.#need(); return structuredClone([...this.#items.values()].filter(i => i.kind === kind)); }

  async put(...objs) {
    this.#need();
    const session = this.#session, dek = this.#dek, vaultId = this.#header.vaultId;
    const copies = JSON.parse(JSON.stringify(objs)); // memory matches exactly what a later unlock will read
    const puts = await Promise.all(copies.map(async o => ({ id: o.id, ...(await seal(dek, itemAAD(vaultId, o.id), o)) })));
    await this.#store.commit({ puts });
    if (session === this.#session) for (const o of copies) this.#items.set(o.id, o);
  }

  async remove(id) {
    this.#need();
    const session = this.#session;
    await this.#store.commit({ deletes: [id] });
    if (session === this.#session) this.#items.delete(id);
  }

  async changePassword(oldPassword, newPassword) {
    this.#need();
    if (newPassword.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
    const session = this.#session;
    const header = await rewrapHeader(this.#header, oldPassword, newPassword);
    await this.#store.commit({ meta: { header } });
    if (session === this.#session) this.#header = header;
  }

  async exportBackup() {
    this.#need();
    const b = { app: 'lifeatlas-backup', format: FORMAT, createdAt: new Date(this.#now()).toISOString(), header: this.#header };
    const items = [...this.#items.values()].filter(i => i.kind !== 'draft');
    const box = await seal(this.#dek, backupAAD(b), items);
    return JSON.stringify({ ...b, iv: toB64(box.iv), ct: toB64(box.ct) });
  }

  // Opens and checks a backup without changing anything.
  static async readBackup(text, password) {
    if (text.length > MAX_BACKUP_CHARS) throw new CorruptData('This file is too large to be a LifeAtlas backup.');
    let b;
    try { b = JSON.parse(text); } catch { throw new CorruptData('This is not a LifeAtlas backup.'); }
    if (b?.app !== 'lifeatlas-backup') throw new CorruptData('This is not a LifeAtlas backup.');
    if (b.format !== FORMAT) throw new CorruptData('This backup was made by a different version of LifeAtlas.');
    checkHeader(b.header);
    const dek = await unwrapDek(b.header, password);
    const items = await open(dek, backupAAD(b), { v: b.format, iv: fromB64(b.iv), ct: fromB64(b.ct) });
    if (!Array.isArray(items) || items.some(i => typeof i?.id !== 'string' || typeof i.kind !== 'string')) throw new CorruptData();
    return { createdAt: b.createdAt, header: b.header, dek, items, records: items.filter(i => i.kind === 'record') };
  }

  async restore(preview) {
    const { header, dek, items } = preview;
    const puts = await Promise.all(items.map(async o => ({ id: o.id, ...(await seal(dek, itemAAD(header.vaultId, o.id), o)) })));
    await this.#store.commit({ clear: true, puts, meta: { header, attempts: { fails: 0, until: 0 } } });
    this.#begin(header, dek, new Map(items.map(i => [i.id, i])));
  }

  async destroy() { this.lock(); await this.#store.destroy(); }
}

const COMMON = ['password', 'qwerty', 'letmein', '123456', 'welcome', 'iloveyou', 'admin', 'lifeatlas', 'abc123'];
// Guidance only. It catches weak patterns; it cannot prove a password is strong.
export function passwordAdvice(p) {
  if (p.length < MIN_PASSWORD) return { ok: false, level: 0, text: `Use at least ${MIN_PASSWORD} characters. ${p.length} so far.` };
  if (new Set(p.toLowerCase()).size < 6) return { ok: false, level: 0, text: 'Too repetitive. Mix in more characters.' };
  const rest = COMMON.reduce((s, w) => s.replaceAll(w, ''), p.toLowerCase());
  if (rest.length < 8) return { ok: false, level: 0, text: 'This is mostly a very common password.' };
  if (p.length < 16) return { ok: true, level: 1, text: 'Acceptable. Four or more unrelated words would be stronger.' };
  return { ok: true, level: 2, text: 'Good length. Make sure it isn’t used anywhere else.' };
}
