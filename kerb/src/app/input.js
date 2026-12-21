// Input handling: tap = forward, swipe = any direction, keys = arrows/WASD. Inputs are passed to the
// simulation, which buffers at most two during a hop, so rapid taps can't skip collision checks.
import { DIR } from '../core/config.js';

export function wireInput(el, onMove, onKey) {
  let sx = 0, sy = 0, st = 0, id = null;
  el.addEventListener('pointerdown', (e) => { if (e.button > 0) return; id = e.pointerId; sx = e.clientX; sy = e.clientY; st = performance.now(); });
  const end = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    const dx = e.clientX - sx, dy = e.clientY - sy, d = Math.hypot(dx, dy);
    if (d < 16) { if (performance.now() - st < 500) onMove(DIR.UP, 'tap'); return; }
    if (Math.abs(dx) > Math.abs(dy)) onMove(dx > 0 ? DIR.RIGHT : DIR.LEFT, 'swipe');
    else onMove(dy > 0 ? DIR.DOWN : DIR.UP, 'swipe');
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', (e) => { if (e.pointerId === id) id = null; });
  // Move as soon as a swipe is clear, rather than waiting for the finger to lift.
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.hypot(dx, dy) > 34) {
      id = null;
      if (Math.abs(dx) > Math.abs(dy)) onMove(dx > 0 ? DIR.RIGHT : DIR.LEFT, 'swipe');
      else onMove(dy > 0 ? DIR.DOWN : DIR.UP, 'swipe');
    }
  });
  const KEYS = { ArrowUp: DIR.UP, KeyW: DIR.UP, ArrowDown: DIR.DOWN, KeyS: DIR.DOWN, ArrowLeft: DIR.LEFT, KeyA: DIR.LEFT, ArrowRight: DIR.RIGHT, KeyD: DIR.RIGHT, Space: DIR.UP };
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (onKey(e)) { e.preventDefault(); return; }
    const d = KEYS[e.code];
    if (d !== undefined && !e.repeat) { e.preventDefault(); onMove(d, 'key'); }
  });
}
