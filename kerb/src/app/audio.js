// Audio system: small synthesised sounds with Web Audio (no files, works offline), optional music
// and haptics. Sound effects and music have independent levels.
export class Sound {
  constructor() { this.ctx = null; this.sfx = 0.8; this.musicOn = false; this.musicVol = 0.35; this.timer = null; this.beat = 0; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
    this.mg = this.ctx.createGain(); this.mg.gain.value = 0; this.mg.connect(this.ctx.destination);
    if (this.musicOn) this.startMusic();
  }
  tone(f, d, type = 'sine', v = 0.2, f2 = null, delay = 0, dest = null) {
    const c = this.ctx; if (!c || this.sfx <= 0 && !dest) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * (dest ? 1 : this.sfx), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(dest || this.master); o.start(t); o.stop(t + d + 0.02);
  }
  noise(d, v = 0.2, hp = 800) {
    const c = this.ctx; if (!c || this.sfx <= 0) return;
    const b = c.createBuffer(1, Math.floor(c.sampleRate * d), c.sampleRate), a = b.getChannelData(0);
    for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / a.length);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'highpass'; f.frequency.value = hp; g.gain.value = v * this.sfx;
    s.buffer = b; s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
  play(n) {
    if (!this.ctx) return;
    switch (n) {
      case 'hop': this.tone(520, 0.05, 'triangle', 0.06, 700); break;
      case 'bump': this.tone(160, 0.07, 'square', 0.05, 120); break;
      case 'near': this.noise(0.18, 0.12, 1800); this.tone(660, 0.09, 'sine', 0.1, 990, 0.03); break;
      case 'tier': this.tone(660, 0.08, 'triangle', 0.1); this.tone(880, 0.12, 'triangle', 0.1, null, 0.07); break;
      case 'milestone': [523, 659, 784].forEach((f, i) => this.tone(f, 0.18, 'sine', 0.1, null, i * 0.08)); break;
      case 'record': [784, 988, 1175].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.09, null, i * 0.06)); break;
      case 'bell': this.tone(1320, 0.25, 'sine', 0.07); this.tone(1320, 0.25, 'sine', 0.07, null, 0.32); break;
      case 'plop': this.tone(300, 0.08, 'sine', 0.08, 160); break;
      case 'splash': this.noise(0.35, 0.18, 500); break;
      case 'death': this.tone(220, 0.22, 'sawtooth', 0.08, 70); this.noise(0.12, 0.12, 300); break;
      case 'slide': this.noise(0.2, 0.06, 3000); break;
      case 'click': this.tone(880, 0.03, 'sine', 0.05); break;
    }
  }
  setMusic(on, vol) {
    this.musicOn = on; this.musicVol = vol ?? this.musicVol;
    if (!this.ctx) return;
    this.mg.gain.setTargetAtTime(on ? this.musicVol * 0.3 : 0, this.ctx.currentTime, 0.3);
    if (on) this.startMusic(); else this.stopMusic();
  }
  startMusic() {
    if (this.timer || !this.ctx) return;
    this.mg.gain.setTargetAtTime(this.musicVol * 0.3, this.ctx.currentTime, 0.3);
    const prog = [[220, 277, 330], [196, 247, 294], [175, 220, 262], [196, 247, 330]];
    const tick = () => {
      const ch = prog[Math.floor(this.beat / 8) % prog.length], k = this.beat % 8;
      this.tone(ch[k % 3] * (k > 3 ? 2 : 1), 0.32, 'triangle', 0.25, null, 0, this.mg);
      if (k === 0) this.tone(ch[0] / 2, 1.6, 'sine', 0.35, null, 0, this.mg);
      this.beat++;
    };
    this.timer = setInterval(tick, 240);
  }
  stopMusic() { clearInterval(this.timer); this.timer = null; }
}
export function haptic(on, ms) { if (on && navigator.vibrate) try { navigator.vibrate(ms); } catch { /* unsupported */ } }
