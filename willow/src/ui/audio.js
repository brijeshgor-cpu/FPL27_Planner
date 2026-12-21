// Every sound is synthesised from the collision that caused it: impulse sets loudness, position on the blade sets tone.
export class Sound {
  constructor(settings) { this.set = settings; }
  wake() { if (!this.ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; this.ac = new A(); this.bus = this.ac.createDynamicsCompressor(); const g = this.ac.createGain(); g.gain.value = 0.8; this.bus.connect(g).connect(this.ac.destination); const n = this.ac.createBuffer(1, this.ac.sampleRate, this.ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n; } if (this.ac.state !== 'running') this.ac.resume().catch(() => {}); }
  sleep() { this.ac?.suspend().catch(() => {}); }
  get on() { return this.set.sound && this.ac && this.ac.state === 'running'; }
  env(vol, len, at = 0, attack = 0.001) { const g = this.ac.createGain(), t = this.ac.currentTime + at; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len); g.connect(this.bus); return [g, t]; }
  tone(f, vol, len, at = 0, type = 'sine', bend = 1, attack) { const [g, t] = this.env(vol, len, at, attack), o = this.ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * bend, t + len); o.connect(g); o.start(t); o.stop(t + len + 0.1); }
  hiss(f, q, vol, len, at = 0, attack) { const [g, t] = this.env(vol, len, at, attack), s = this.ac.createBufferSource(), b = this.ac.createBiquadFilter(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(g); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.1); }
  bat(c) {
    if (!this.on) return; const v = Math.min(1, c.jn / 3.6), m = c.middle, edge = 1 - m;
    this.tone(150 + 60 * m + 260 * edge, 0.75 * v * (0.35 + 0.65 * m), 0.07 + 0.09 * m, 0, 'sine', 0.72); // the body of the wood
    this.tone(560 + 900 * edge, 0.32 * v, 0.03 + 0.03 * m, 0, 'triangle', 0.85); this.hiss(1500 + 2600 * edge, 0.9, (0.55 + 0.35 * v) * v + 0.04, 0.018 + 0.02 * v); // the crack
  }
  bounce(s) { if (!this.on) return; const v = Math.min(1, s / 9); this.tone(105, 0.4 * v, 0.07, 0, 'sine', 0.6); this.hiss(420, 0.8, 0.22 * v, 0.04); }
  wicket(s) { if (!this.on) return; const v = Math.min(1, 0.4 + s / 14); [0, 0.018, 0.05, 0.11, 0.17].forEach((t, i) => { this.tone(780 + 310 * ((i * 7) % 4), 0.3 * v / (1 + i * 0.5), 0.09, t, 'triangle', 0.9); this.hiss(2400, 1.2, 0.35 * v / (1 + i), 0.025, t); }); this.tone(190, 0.5 * v, 0.12, 0, 'sine', 0.7); [0.42, 0.53, 0.6].forEach(t => this.tone(1500 + t * 700, 0.06, 0.04, t, 'triangle')); }
  runs(n) { if (!this.on) return; const N = { 1: [523], 4: [523, 659], 6: [523, 659, 880] }[n] || []; N.forEach((f, i) => this.tone(f, 0.11, 0.28, i * 0.075, 'sine', 1, 0.008)); if (n >= 4) this.hiss(900, 0.5, n === 6 ? 0.13 : 0.08, 0.9, 0.05, 0.25); }
  milestone() { if (this.on) { [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.13, 0.5, i * 0.1, 'triangle', 1, 0.01)); this.hiss(1000, 0.4, 0.16, 1.8, 0.1, 0.5); } }
  out() { if (this.on) [330, 262].forEach((f, i) => this.tone(f, 0.12, 0.45, 0.25 + i * 0.16, 'sine', 0.97, 0.01)); }
}
export function buzz(settings, p) { if (settings.haptics && navigator.vibrate) try { navigator.vibrate(p); } catch { /* unsupported */ } }
