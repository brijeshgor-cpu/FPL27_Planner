// Save slots in localStorage: an index of careers plus one key per career.
// Every call is guarded: storage can be missing or full (private mode, sandboxed frames).
import { SAVE_VERSION } from '../engine/state.js';

const IDX = 'mandate:index', KEY = id => 'mandate:save:' + id;
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } }, del: k => { try { localStorage.removeItem(k); } catch {} } };

export function listSaves() { try { return JSON.parse(ls.get(IDX) || '[]').sort((a, b) => b.updated - a.updated); } catch { return []; } }

export function save(s, label) {
  s.updated = Date.now();
  const ok = ls.set(KEY(s.id), JSON.stringify(s));
  if (!ok) { trim(); if (!ls.set(KEY(s.id), JSON.stringify(s))) return false; }
  const idx = listSaves().filter(x => x.id !== s.id);
  idx.unshift({ id: s.id, pm: s.pm.name, party: s.party.name, colour: s.party.colour, mode: s.mode, label, updated: s.updated, ended: !!s.ended, term: s.term });
  ls.set(IDX, JSON.stringify(idx.slice(0, 12)));
  return true;
}

// When storage is full, shrink logs on the oldest saves first.
function trim() {
  for (const e of listSaves().reverse()) {
    try { const s = JSON.parse(ls.get(KEY(e.id))); s.log = s.log.slice(-100); s.news = s.news.slice(0, 40); ls.set(KEY(e.id), JSON.stringify(s)); } catch {}
  }
}

export function load(id) { try { return migrate(JSON.parse(ls.get(KEY(id)))); } catch { return null; } }
export function remove(id) { ls.del(KEY(id)); ls.set(IDX, JSON.stringify(listSaves().filter(x => x.id !== id))); }

export function exportText(s) { return JSON.stringify({ format: 'mandate-save', v: SAVE_VERSION, state: s }); }
export function importText(txt) {
  const o = JSON.parse(txt);
  const s = o.format === 'mandate-save' ? o.state : o;
  if (!s || !s.econ || !s.ind || !s.pm) throw new Error('This does not look like a MANDATE save file.');
  s.id = s.id + '-i' + Date.now().toString(36).slice(-3);
  return migrate(s);
}

// Future save versions convert old saves here.
function migrate(s) { if (!s) return s; s.v = s.v || 1; s.expect ||= null; s.developments ||= []; return s; }

export const pref = { get: k => ls.get('mandate:' + k), set: (k, v) => ls.set('mandate:' + k, v) };
