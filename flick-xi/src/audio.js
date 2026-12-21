// Flick XI audio: tiny synthesised sounds (no files), plus optional haptics.
let ctx = null, on = true, haptics = true;
export function setAudio(a, h) { on = a; haptics = h; }
export function unlock() {
  if (!on) return;
  try { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch { ctx = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.15, slide = 0, delay = 0) {
  if (!on || !ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.12, hp = 1200) {
  if (!on || !ctx) return;
  const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  src.buffer = buf; src.connect(f).connect(g).connect(ctx.destination); src.start();
}
const buzz = ms => { if (haptics && navigator.vibrate) try { navigator.vibrate(ms); } catch {} };
export const sfx = {
  flick(p) { noise(0.05, 0.08 + p * 0.1, 2200); tone(180 + p * 120, 0.06, 'triangle', 0.08); buzz(8); },
  ball(imp) { const v = Math.min(1, imp / 1500); tone(520 + v * 300, 0.05, 'triangle', 0.05 + v * 0.12); },
  hit(imp) { const v = Math.min(1, imp / 1500); tone(140 + v * 60, 0.07, 'sine', 0.04 + v * 0.1); },
  post() { tone(1250, 0.25, 'sine', 0.12); tone(1870, 0.18, 'sine', 0.05); buzz(15); },
  wall(imp) { const v = Math.min(1, imp / 1500); noise(0.03, 0.03 + v * 0.05, 800); },
  goal() { [523, 659, 784].forEach((f, i) => tone(f, 0.32, 'triangle', 0.12, 0, i * 0.08)); buzz([20, 40, 30]); },
  whistle() { tone(2300, 0.18, 'square', 0.04, -80); tone(2300, 0.45, 'square', 0.04, -120, 0.24); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.1, 0, i * 0.1)); },
  tick() { tone(880, 0.04, 'sine', 0.04); },
};
