// Flick XI worker: runs the AI search and Daily Finish validation off the main thread,
// so animation and input stay smooth while the computer thinks.
import { chooseSync } from './ai.js';
import { deserialize } from './match.js';
import { puzzle } from './daily.js';

self.onmessage = e => {
  const m = e.data;
  try {
    if (m.type === 'think') {
      const s = deserialize(m.state);
      self.postMessage({ id: m.id, ok: true, r: chooseSync(s, m.level, m.seed) });
    } else if (m.type === 'daily') {
      self.postMessage({ id: m.id, ok: true, r: puzzle(m.key, m.size) });
    }
  } catch (err) { self.postMessage({ id: m.id, ok: false, err: String(err) }); }
};
