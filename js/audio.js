// Suoni sintetizzati: nessun file da scaricare.
let ctx, master, crowd, noise;
export const audio = {
  muted: false,
  unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ctx = new A(); master = ctx.createGain(); master.gain.value = this.muted ? 0 : 0.8; master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noise.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = b * 5 + w * 0.12; }
    const s = src(true), f = filt('bandpass', 620, 0.5); crowd = ctx.createGain(); crowd.gain.value = 0.05; s.connect(f).connect(crowd).connect(master); s.start();
  },
  mute(m) { this.muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.03); },
  swell(level, time) { if (!ctx) return; const g = crowd.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(level, t, 0.09); g.setTargetAtTime(0.05, t + time, 0.9); },
  kick(p) { if (!ctx) return; tone('sine', 150 + p * 60, 48, 0.13, 0.9); burst(1700, 0.045, 0.35 + p * 0.3); },
  whistle() { if (!ctx) return; for (const f of [2350, 2430]) { const o = ctx.createOscillator(), g = env(0.05, 0.32), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'square'; o.frequency.value = f; l.frequency.value = 38; lg.gain.value = 70; l.connect(lg).connect(o.frequency); o.connect(filt('bandpass', 2400, 5)).connect(g).connect(master); o.start(); l.start(); o.stop(ctx.currentTime + 0.4); l.stop(ctx.currentTime + 0.4); } },
  post() { if (!ctx) return; for (const [f, v] of [[512, 0.35], [1290, 0.2], [2210, 0.1]]) tone('sine', f, f * 0.99, 0.75, v); },
  thud() { if (!ctx) return; tone('sine', 120, 60, 0.12, 0.6); burst(700, 0.07, 0.5); },
  bounce(v) { if (!ctx) return; tone('sine', 105, 62, 0.09, 0.4 * v); burst(500, 0.05, 0.25 * v); },
  net() { if (!ctx) return; burst(3200, 0.22, 0.28); },
};
const src = (loop) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = !!loop; return s; };
const filt = (type, f, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
const env = (v, d) => { const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); return g; };
function tone(type, a, b, d, v) { const o = ctx.createOscillator(), t = ctx.currentTime; o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + d); o.connect(env(v, d)).connect(master); o.start(); o.stop(t + d); }
function burst(f, d, v) { const s = src(); s.connect(filt('bandpass', f, 0.8)).connect(env(v, d)).connect(master); s.start(0, Math.random() * 2, d + 0.05); }
