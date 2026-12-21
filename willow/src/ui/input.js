// Pointer input to one stick vector in the unit disc (x right, y up). Both schemes feed the same bat controller.
// Joystick: absolute, springs to guard when released. Swipe: the bat follows the finger or mouse and stays put.
export class Input {
  constructor(el, view, settings) { this.el = el; this.view = view; this.set = settings; this.x = 0; this.y = 0; this.id = null; this.r = 60; this.base = this.home = { x: 0, y: 0 }; this.enabled = false; this.onFirst = null;
    const on = (t, f) => el.addEventListener(t, f, { passive: false });
    on('pointerdown', e => this.down(e)); on('pointermove', e => this.move(e)); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) on(t, e => this.up(e));
    for (const t of ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu']) on(t, e => e.preventDefault());
  }
  layout(w, h, safe) { const s = this.set; this.w = w; this.r = Math.max(50, Math.min(88, Math.min(w, h) * 0.17)) * s.stickSize; const m = this.r + 30; this.home = { x: s.lefty ? safe.l + m : w - safe.r - m, y: h - safe.b - this.r - 16 }; if (this.id === null) this.base = this.home; }
  // Which side the controls live on; the rest of the screen is free for buttons and resting hands.
  mine(x) { return this.set.lefty ? x < this.w * 0.62 : x > this.w * 0.38; }
  down(e) {
    if (!this.enabled || this.id !== null || !this.mine(e.clientX)) return; e.preventDefault(); this.id = e.pointerId; try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic */ }
    this.last = { x: e.clientX, y: e.clientY };
    if (this.set.control === 'joystick') { const d = Math.hypot(e.clientX - this.home.x, e.clientY - this.home.y); this.base = d < this.r * 1.5 ? this.home : { x: e.clientX, y: e.clientY }; this.absolute(e); }
  }
  move(e) {
    if (!this.enabled) return; const hover = this.set.control === 'swipe' && e.pointerType === 'mouse';
    if (e.pointerId !== this.id && !hover) return; e.preventDefault();
    if (this.set.control === 'joystick') return this.absolute(e);
    if (this.last) { const k = this.set.sensitivity / (this.r * 1.25); this.put(this.x + (e.clientX - this.last.x) * k, this.y - (e.clientY - this.last.y) * k); } this.last = { x: e.clientX, y: e.clientY };
  }
  absolute(e) {
    let x = (e.clientX - this.base.x) / this.r, y = -(e.clientY - this.base.y) / this.r; const m = Math.hypot(x, y), z = this.set.deadzone;
    if (m <= z) return this.put(0, 0); const k = (m - z) / (1 - z) * this.set.sensitivity / m; this.put(x * k, y * k);
  }
  put(x, y) { const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } this.x = x; this.y = y; }
  up(e) { if (e.pointerId !== this.id) return; this.id = null; if (this.set.control === 'joystick') { this.put(0, 0); this.base = this.home; } }
  // The physics world is mirrored, not the batter's idea of forward.
  read() { return [this.set.lefty ? -this.x : this.x, this.y]; }
  relax(dt) { if (this.set.control === 'swipe' && this.id === null) { const k = Math.exp(-dt * 7); this.x *= k; this.y *= k; } }
  reset() { this.id = null; this.base = this.home; this.put(0, 0); }
  drawn() { return { ...this.base, r: this.r, kx: this.x, ky: this.y, active: this.id !== null, pad: this.set.control === 'swipe' }; }
}
