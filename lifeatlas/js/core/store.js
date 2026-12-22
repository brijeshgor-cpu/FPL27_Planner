// Storage adapters. They only ever receive ciphertext plus the vault header.
// Both offer: getMeta, setMeta, all, commit({ clear, puts, deletes, meta }), destroy.
const DB = 'lifeatlas';

const wait = req => new Promise((ok, no) => { req.onsuccess = () => ok(req.result); req.onerror = () => no(req.error); });
const done = tx => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error || new Error('Storage failed')); });

export class IdbStore {
  #db;
  async #open() {
    if (this.#db) return this.#db;
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('meta');
      req.result.createObjectStore('items', { keyPath: 'id' });
    };
    this.#db = await wait(req);
    this.#db.onversionchange = () => { this.#db?.close(); this.#db = null; };
    return this.#db;
  }
  async getMeta(key) { return wait((await this.#open()).transaction('meta').objectStore('meta').get(key)); }
  async setMeta(key, value) { return this.commit({ meta: { [key]: value } }); }
  async all() { return wait((await this.#open()).transaction('items').objectStore('items').getAll()); }
  // One transaction: a restore or password change either happens fully or not at all.
  async commit({ clear = false, puts = [], deletes = [], meta = {} }) {
    const tx = (await this.#open()).transaction(['items', 'meta'], 'readwrite');
    const items = tx.objectStore('items'), m = tx.objectStore('meta');
    if (clear) items.clear();
    for (const p of puts) items.put(p);
    for (const id of deletes) items.delete(id);
    for (const [k, v] of Object.entries(meta)) m.put(v, k);
    return done(tx);
  }
  async destroy() { this.#db?.close(); this.#db = null; await wait(indexedDB.deleteDatabase(DB)); }
}

// Used by the demo and the tests: nothing reaches the disk.
export class MemoryStore {
  meta = new Map(); items = new Map();
  async getMeta(k) { return structuredClone(this.meta.get(k)); }
  async setMeta(k, v) { this.meta.set(k, structuredClone(v)); }
  async all() { return structuredClone([...this.items.values()]); }
  async commit({ clear = false, puts = [], deletes = [], meta = {} }) {
    if (clear) this.items.clear();
    for (const p of puts) this.items.set(p.id, structuredClone(p));
    for (const id of deletes) this.items.delete(id);
    for (const [k, v] of Object.entries(meta)) this.meta.set(k, structuredClone(v));
  }
  async destroy() { this.meta.clear(); this.items.clear(); }
}
