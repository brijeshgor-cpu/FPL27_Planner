// Audio system. Everything is synthesised with Web Audio (no files, works offline):
// - a composed, looping soundtrack in layers that build with your momentum multiplier,
//   played by a look-ahead scheduler so timing stays tight even when frames drop;
// - cartoon sound effects with a little random variation so repeats don't grate;
// - ambience (traffic hum, lapping water, train rumble) driven by what's around the player.
// Music and sound effects have independent volumes; everything passes a gentle compressor.

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const hz = (n) => { const m = /^([A-G]#?)(\d)$/.exec(n); return 440 * Math.pow(2, (NOTE[m[1]] + (+m[2] + 1) * 12 - 69) / 12); };
const midi = (n) => { const m = /^([A-G]#?)(\d)$/.exec(n); return NOTE[m[1]] + (+m[2] + 1) * 12; };
const mhz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---- the soundtrack: "One Step Further", 112 bpm, C major, 16 bars (A A' B B') ----
const BPM = 112, S16 = 60 / BPM / 4;
const CHORDS = { C: ['C', 'E', 'G'], G: ['G', 'B', 'D'], Am: ['A', 'C', 'E'], F: ['F', 'A', 'C'], Em: ['E', 'G', 'B'], Dm: ['D', 'F', 'A'] };
const PROG = ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'F', 'G', 'Em', 'Am', 'Dm', 'G', 'C', 'G'];
// Melody in eighth notes, '.' holds the previous note, '-' is a rest.
const MEL = [
  'E5', '.', 'G5', '.', 'E5', 'D5', 'C5', '.',    'D5', '.', 'B4', '.', 'G4', 'A4', 'B4', '.',
  'C5', '.', 'E5', '.', 'A5', 'G5', 'E5', '.',    'F5', 'E5', 'D5', 'C5', 'A4', '.', 'C5', '.',
  'E5', 'G5', 'C6', '.', 'B5', 'G5', 'E5', '.',   'D5', '.', 'G5', '.', 'F5', 'E5', 'D5', '.',
  'C5', '.', 'A4', '.', 'C5', 'D5', 'E5', '.',    'F5', '.', 'A5', '.', 'G5', '.', '.', '-',
  'A4', 'C5', 'F5', '.', 'E5', '.', 'C5', '.',    'B4', 'D5', 'G5', '.', 'F5', '.', 'D5', '.',
  'G4', 'B4', 'E5', '.', 'D5', '.', 'B4', '.',    'A4', '.', 'C5', '.', 'E5', '.', 'A5', '.',
  'F5', '.', 'E5', '.', 'D5', '.', 'A4', '.',     'G5', '.', 'F5', '.', 'D5', '.', 'B4', '.',
  'C5', 'E5', 'G5', '.', 'C6', '.', 'G5', 'E5',   'D5', '.', 'B4', '.', 'G4', '.', '-', '-',
];
const BASS = { 0: 0, 3: 0, 6: 12, 8: 7, 11: 0, 14: 12 };        // 16th position → semitones above the root
const MENU_BASS = { 0: 0, 8: 7 };

export class Sound {
  constructor() {
    this.ctx = null; this.sfx = 0.8; this.musicOn = true; this.musicVol = 0.5; this.ambOn = true;
    this.mode = 'menu'; this.level = 0; this.step = 0; this.timer = null;
  }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !this.hidden) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.connect(c.destination);
    this.fxBus = c.createGain(); this.fxBus.gain.value = this.sfx; this.fxBus.connect(this.comp);
    this.mBus = c.createGain(); this.mBus.gain.value = 0;
    this.mFilter = c.createBiquadFilter(); this.mFilter.type = 'lowpass'; this.mFilter.frequency.value = 16000;
    this.mBus.connect(this.mFilter); this.mFilter.connect(this.comp);
    // small room reverb for chimes and the lead
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(1.6);
    this.verbGain = c.createGain(); this.verbGain.gain.value = 0.22; this.verb.connect(this.verbGain); this.verbGain.connect(this.comp);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.initAmbience();
    this.setMusic(this.musicOn, this.musicVol);
  }
  impulse(sec) {
    const c = this.ctx, b = c.createBuffer(2, c.sampleRate * sec, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); }
    return b;
  }
  setSfx(v) { this.sfx = v; if (this.ctx) this.fxBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  setVisible(vis) { this.hidden = !vis; if (!this.ctx) return; if (vis) this.ctx.resume(); else this.ctx.suspend(); }

  // ---------- building blocks ----------
  // A note: oscillator → (filter) → envelope → bus.
  voice(f, t, dur, o = {}) {
    const c = this.ctx, osc = c.createOscillator(), g = c.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
    if (o.detune) osc.detune.value = o.detune;
    if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 5.5; lg.gain.value = o.vib; l.connect(lg); lg.connect(osc.frequency); l.start(t + 0.08); l.stop(t + dur + 0.1); }
    const a = o.attack ?? 0.005, v = o.vol ?? 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + a);
    if (o.hold) g.gain.setValueAtTime(v, t + a + o.hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, t); if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur); fl.Q.value = o.q || 1; node.connect(fl); node = fl; }
    node.connect(g);
    g.connect(o.bus || this.fxBus);
    if (o.verb) { const s = c.createGain(); s.gain.value = o.verb; g.connect(s); s.connect(this.verb); }
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  noise(t, dur, o = {}) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = o.ft || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t); f.Q.value = o.q ?? 1;
    if (o.fTo) f.frequency.exponentialRampToValueAtTime(o.fTo, t + dur);
    const v = o.vol ?? 0.2;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (o.attack ?? 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(o.bus || this.fxBus);
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  bell(f, t, vol = 0.12) { for (const [k, v, d] of [[1, 1, 0.9], [2.76, 0.45, 0.5], [5.4, 0.25, 0.3], [8.9, 0.12, 0.2]]) this.voice(f * k, t, d, { vol: vol * v, verb: 0.6 }); }

  // ---------- sound effects ----------
  play(n, o = {}) {
    if (!this.ctx || this.sfx <= 0) return;
    const t = this.ctx.currentTime + 0.005, r = () => 0.96 + Math.random() * 0.08;
    switch (n) {
      case 'hop': { const p = (1 + (o.tier || 0) * 0.05) * r(); this.voice(330 * p, t, 0.09, { type: 'triangle', to: 720 * p, glide: 0.06, vol: 0.11 }); this.noise(t, 0.03, { f: 3500, vol: 0.03 }); break; }
      case 'land': this.voice(160 * r(), t, 0.07, { to: 80, vol: 0.09 }); break;
      case 'bump': this.voice(820 * r(), t, 0.05, { type: 'triangle', vol: 0.12 }); this.voice(410, t + 0.01, 0.07, { type: 'sine', vol: 0.1, to: 300 }); break;
      case 'plop': this.voice(280 * r(), t, 0.12, { to: 620, glide: 0.08, vol: 0.12 }); this.noise(t, 0.08, { ft: 'lowpass', f: 900, vol: 0.05 }); break;
      case 'log': this.voice(190 * r(), t, 0.09, { type: 'triangle', to: 150, vol: 0.13 }); this.voice(600, t, 0.03, { type: 'square', vol: 0.03, lp: 1400 }); break;
      case 'near': {
        const s = o.streak || 1;
        this.noise(t, 0.32, { f: 500, fTo: 4200, q: 2.5, vol: 0.2, attack: 0.08 });
        const base = 1318.5 * Math.pow(2, Math.min(5, s - 1) / 12);
        this.voice(base, t + 0.08, 0.35, { type: 'triangle', vol: 0.08, verb: 0.5 });
        this.voice(base * 1.5, t + 0.14, 0.45, { type: 'triangle', vol: 0.07, verb: 0.5 });
        break;
      }
      case 'tierUp': {
        const k = o.tier || 1, root = midi('C5') + [0, 0, 2, 4, 7][k];
        [0, 4, 7, 12].forEach((iv, i) => this.voice(mhz(root + iv), t + i * 0.055, 0.22, { type: 'square', vol: 0.06, lp: 3000, verb: 0.35 }));
        this.voice(mhz(root + 24), t + 0.22, 0.5, { type: 'triangle', vol: 0.05, verb: 0.6 });
        break;
      }
      case 'tierDown': this.voice(hz('E5'), t, 0.12, { type: 'triangle', vol: 0.04 }); this.voice(hz('C5'), t + 0.09, 0.18, { type: 'triangle', vol: 0.04 }); break;
      case 'crossing': this.voice(hz('G5'), t, 0.12, { type: 'square', vol: 0.05, lp: 2500 }); this.voice(hz('C6'), t + 0.1, 0.3, { type: 'square', vol: 0.05, lp: 2500, verb: 0.4 }); break;
      case 'milestone':
        ['C5', 'E5', 'G5'].forEach((nn, i) => this.voice(hz(nn), t + i * 0.1, 0.16, { type: 'sawtooth', vol: 0.06, lp: 2200 }));
        for (const nn of ['C5', 'E5', 'G5', 'C6']) this.voice(hz(nn), t + 0.3, 0.7, { type: 'sawtooth', vol: 0.04, lp: 2600, lpTo: 900, verb: 0.5 });
        break;
      case 'record': ['C6', 'D6', 'E6', 'G6', 'A6', 'C7'].forEach((nn, i) => this.voice(hz(nn), t + i * 0.06, 0.4, { type: 'triangle', vol: 0.06, verb: 0.7 })); break;
      case 'bell': this.bell(1480, t, 0.11); this.bell(1480, t + 0.34, 0.1); break;
      case 'splash':
        this.noise(t, 0.55, { ft: 'lowpass', f: 4000, fTo: 300, vol: 0.32, attack: 0.01 });
        for (let i = 0; i < 5; i++) this.voice(400 + Math.random() * 500, t + 0.15 + i * 0.07, 0.06, { to: 900 + Math.random() * 500, vol: 0.05 });
        this.sadTrombone(t + 0.45, 0.5);
        break;
      case 'bonk':
        this.voice(380, t, 0.25, { type: 'square', to: 70, vol: 0.12, lp: 1800 });
        this.noise(t, 0.12, { ft: 'lowpass', f: 2200, vol: 0.25 });
        this.bell(2093, t + 0.05, 0.05); // little birdies
        this.sadTrombone(t + 0.3, 1);
        break;
      case 'crash':
        this.noise(t, 0.6, { ft: 'lowpass', f: 1600, fTo: 200, vol: 0.4 });
        this.voice(110, t, 0.4, { type: 'sawtooth', to: 40, vol: 0.12, lp: 600 });
        this.sadTrombone(t + 0.45, 1);
        break;
      case 'caught': this.voice(1100, t, 0.6, { to: 180, vol: 0.09, type: 'sine', vib: 12 }); this.sadTrombone(t + 0.55, 0.8); break;
      case 'outOfMoves': ['G5', 'E5', 'C5'].forEach((nn, i) => this.voice(hz(nn), t + i * 0.12, 0.3, { type: 'triangle', vol: 0.07, verb: 0.4 })); break;
      case 'slide': this.noise(t, 0.3, { ft: 'highpass', f: 5000, fTo: 2500, vol: 0.08, attack: 0.05 }); this.voice(1600, t, 0.25, { to: 1200, vol: 0.02 }); break;
      case 'recover': this.voice(300, t, 0.35, { type: 'triangle', to: 1200, vol: 0.08, verb: 0.4 }); break;
      case 'start': this.voice(hz('C5'), t, 0.08, { type: 'square', vol: 0.04, lp: 2000 }); this.voice(hz('G5'), t + 0.07, 0.14, { type: 'square', vol: 0.04, lp: 2000 }); break;
      case 'click': this.voice(1250, t, 0.035, { type: 'triangle', vol: 0.06 }); break;
      case 'unlock': ['E6', 'G6', 'C7'].forEach((nn, i) => this.bell(hz(nn), t + i * 0.09, 0.05)); break;
    }
  }
  sadTrombone(t, vol) {
    ['G4', 'F#4', 'F4'].forEach((nn, i) => this.voice(hz(nn), t + i * 0.22, 0.24, { type: 'sawtooth', vol: 0.045 * vol, lp: 1100, vib: 4 }));
    this.voice(hz('E4'), t + 0.66, 0.7, { type: 'sawtooth', vol: 0.045 * vol, lp: 1100, lpTo: 400, vib: 9 });
  }

  // ---------- ambience ----------
  initAmbience() {
    const c = this.ctx, mk = (type, f, q) => {
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
      const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      s.connect(fl); fl.connect(g); g.connect(this.fxBus); s.start();
      return g;
    };
    this.amb = { traffic: mk('lowpass', 320, 0.7), water: mk('bandpass', 700, 0.6), rail: mk('lowpass', 140, 1) };
    // lapping: slowly wobble the water level
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 0.45; lg.gain.value = 0.35;
    this.waterLfo = c.createGain(); this.waterLfo.gain.value = 0; l.connect(lg); lg.connect(this.waterLfo.gain); l.start();
  }
  ambience(traffic, water, rail) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, on = this.ambOn ? 1 : 0;
    this.amb.traffic.gain.setTargetAtTime(Math.min(0.12, traffic * 0.035) * on, t, 0.3);
    this.amb.water.gain.setTargetAtTime(water * 0.05 * (0.75 + 0.25 * Math.sin(t * 2.6)) * on, t, 0.25);
    this.amb.rail.gain.setTargetAtTime(Math.min(0.5, rail) * on, t, 0.08);
  }

  // ---------- music ----------
  setMusic(on, vol) {
    this.musicOn = on; if (vol != null) this.musicVol = vol;
    if (!this.ctx) return;
    this.applyMusicLevel();
    if (on) this.startMusic(); else setTimeout(() => { if (!this.musicOn) this.stopMusic(); }, 600);
  }
  applyMusicLevel() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = this.musicOn ? this.musicVol * (this.mode === 'pause' ? 0.35 : this.mode === 'over' ? 0.6 : 1) * 0.55 : 0;
    this.mBus.gain.setTargetAtTime(v, t, 0.25);
    this.mFilter.frequency.setTargetAtTime(this.mode === 'pause' ? 700 : this.mode === 'over' ? 2200 : 16000, t, 0.3);
  }
  // 'menu' | 'game' | 'pause' | 'over'
  setMode(m) { if (m === this.mode) return; const fromMenu = this.mode === 'menu' || this.mode === 'over'; this.mode = m; if (m === 'game' && fromMenu) this.level = 0; this.applyMusicLevel(); }
  setLevel(k) { this.level = k; }
  startMusic() {
    if (this.timer || !this.ctx) return;
    this.next = this.ctx.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 25);
  }
  stopMusic() { clearInterval(this.timer); this.timer = null; }
  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    while (this.next < this.ctx.currentTime + 0.15) { this.playStep(this.step, this.next); this.next += S16; this.step = (this.step + 1) % 256; }
  }
  playStep(s, t) {
    const bar = Math.floor(s / 16), pos = s % 16, ch = CHORDS[PROG[bar]], root = midi(ch[0] + '2');
    const B = this.mBus, menu = this.mode === 'menu' || this.mode === 'over', L = menu ? -1 : this.level;
    // bass
    const bp = (menu ? MENU_BASS : BASS)[pos];
    if (bp !== undefined) this.voice(mhz(root + bp + (root < 38 ? 12 : 0)), t, menu ? S16 * 7 : S16 * 1.6, { type: menu ? 'triangle' : 'square', vol: menu ? 0.22 : 0.11, lp: menu ? 900 : 700, bus: B });
    // chords: soft pad on menus, bouncy off-beat plucks in play
    if (menu) {
      if (pos === 0) for (const n of ch) this.voice(hz(n + '4'), t, S16 * 15, { type: 'triangle', vol: 0.045, attack: 0.25, lp: 2000, bus: B, verb: 0.3 });
    } else if (pos % 4 === 2) {
      for (const n of ch) this.voice(hz(n + '4'), t, S16 * 1.2, { type: 'sawtooth', vol: 0.03, lp: 2400, lpTo: 600, bus: B });
    }
    // melody: on menus always (softly), in play from the Momentum tier (×2) up
    if (pos % 2 === 0 && (menu || L >= 2)) {
      const i = bar * 8 + pos / 2, n = MEL[i];
      if (n !== '.' && n !== '-') {
        let len = 1; while (MEL[(i + len) % MEL.length] === '.' && len < 4) len++;
        const dur = S16 * 2 * len * 0.92;
        this.voice(hz(n), t, dur, { type: menu ? 'triangle' : 'square', vol: menu ? 0.07 : 0.045, lp: menu ? 3000 : 2600, vib: 3, hold: dur * 0.5, bus: B, verb: 0.25 });
        if (L >= 3) this.voice(hz(n) * 2, t, dur, { type: 'triangle', vol: 0.025, bus: B, verb: 0.3 });
      }
    }
    if (menu) return;
    // drums
    if (pos === 0 || pos === 8 || (L >= 1 && pos === 10)) this.voice(150, t, 0.18, { to: 42, glide: 0.12, vol: 0.32, bus: B });
    if (L >= 1 && (pos === 4 || pos === 12)) { this.noise(t, 0.12, { f: 1900, q: 0.8, vol: 0.12, bus: B }); this.voice(210, t, 0.07, { type: 'triangle', vol: 0.06, bus: B }); }
    if (pos % 2 === 0 || L >= 3) this.noise(t, pos % 4 === 2 ? 0.05 : 0.025, { ft: 'highpass', f: 7500, vol: pos % 4 === 2 ? 0.045 : 0.025, bus: B });
    // sparkle arpeggio at Unstoppable
    if (L >= 4) this.voice(hz(ch[pos % 3] + (pos % 6 < 3 ? '6' : '5')), t, S16 * 0.9, { type: 'square', vol: 0.018, lp: 4000, bus: B });
  }
}
export function haptic(on, ms) { if (on && navigator.vibrate) try { navigator.vibrate(ms); } catch { /* unsupported */ } }
