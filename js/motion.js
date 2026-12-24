// Pose e motion capture. Una posa è un Float32Array(51):
// 0-2 bacino, 3-6 q bacino, 7-10 q petto, 11-14 q testa,
// 15-32 braccia (destra, sinistra: omero, avambraccio, mano), 33-50 gambe (destra, sinistra: femore, tibia, piede).
import * as T from '../vendor/three.min.js';
import data from './motion-data.js';

export const ARM = 15, LEG = 33;
const QUATS = [3, 7, 11], DIRS = Array.from({ length: 12 }, (_, i) => 15 + i * 3);
export const newPose = () => new Float32Array(51);

const clips = {};
for (const [name, c] of Object.entries(data)) {
  const raw = Uint8Array.from(atob(c.data), (x) => x.charCodeAt(0)), q = new Int16Array(raw.buffer), f = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) f[i] = (q[i] / 32767) * 4;
  clips[name] = { fps: c.fps, start: c.start, frames: c.frames, end: c.start + (c.frames - 1) / c.fps, f };
}

function normalize(p) {
  for (const o of QUATS) { const l = Math.hypot(p[o], p[o + 1], p[o + 2], p[o + 3]) || 1; for (let k = 0; k < 4; k++) p[o + k] /= l; }
  for (const o of DIRS) { const l = Math.hypot(p[o], p[o + 1], p[o + 2]) || 1; for (let k = 0; k < 3; k++) p[o + k] /= l; }
  return p;
}
/** out = a verso b di k; quaternioni sul cammino breve. */
export function blend(a, b, k, out = a) {
  const sg = QUATS.map((o) => (a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -1 : 1));
  for (let i = 0; i < 51; i++) { const s = i >= 3 && i < 15 ? sg[(i - 3) >> 2] : 1; out[i] = a[i] + (b[i] * s - a[i]) * k; }
  return normalize(out);
}
export function sample(name, t, out = newPose()) {
  const c = clips[name], x = Math.min(c.frames - 1.001, Math.max(0, (t - c.start) * c.fps)), i = Math.floor(x);
  return blend(c.f.subarray(i * 51, i * 51 + 51), c.f.subarray(i * 51 + 51, i * 51 + 102), x - i, out);
}
const Y = new T.Vector3(0, 1, 0), q = new T.Quaternion(), r = new T.Quaternion(), v = new T.Vector3();
/** Ruota tutta la posa attorno alla verticale. */
export function yaw(p, a) {
  q.setFromAxisAngle(Y, a);
  for (const o of [0, ...DIRS]) { v.fromArray(p, o).applyQuaternion(q); v.toArray(p, o); }
  for (const o of QUATS) { r.fromArray(p, o).premultiply(q); r.toArray(p, o); }
  return p;
}
// L'attesa registrata guarda in una direzione qualsiasi: la riporto verso +z.
const heading = (p) => { v.set(0, 0, 1).applyQuaternion(r.fromArray(p, 3)); return Math.atan2(v.x, v.z); };
const idle0 = sample('idle', 3), idleYaw = -heading(idle0), IDLE = clips.idle;
/** Attesa in piedi, in andata e ritorno senza stacchi. */
export function idle(time, out = newPose()) {
  const L = IDLE.end - IDLE.start, k = 0.5 - 0.5 * Math.cos((time / L) * Math.PI * 0.8);
  sample('idle', IDLE.start + 0.05 + k * (L - 0.1), out);
  out[0] -= idle0[0]; out[2] -= idle0[2];
  return yaw(out, idleYaw);
}
