// Persistence. Falls back to memory if storage is blocked, and merges over defaults so old saves keep loading.
const mem = {};
const store = { get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } }, set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const merge = (d, s) => { for (const k in s) d[k] = s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && d[k] && typeof d[k] === 'object' ? merge(d[k], s[k]) : s[k]; return d; };
export function load(key, defaults) { try { const s = JSON.parse(store.get('willow:' + key)); return s ? merge(defaults, s) : defaults; } catch { return defaults; } }
export function save(key, value) { store.set('willow:' + key, JSON.stringify(value)); }
export const DEFAULTS = { control: 'joystick', sensitivity: 1, deadzone: 0.06, stickSize: 1, lefty: false, sound: true, haptics: true, theme: 'auto', replay: 'ask', learnt: false };
