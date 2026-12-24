// Calciatore 3D modellato da codice: superfici continue pesate su uno scheletro di 17 ossa.
import * as T from '../vendor/three.min.js';
import { ARM, LEG } from './motion.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const L = { thigh: 0.45, calf: 0.43, upper: 0.29, fore: 0.27, torso: 0.53, hipW: 0.095, shW: 0.185 };
export const LIMBS = L;
export const LEG_LEN = L.thigh + L.calf;

/** Superficie da sezioni [y, rx, rz, offsetZ]. */
function loft(rings, seg = 22, warp) {
  const pos = [], uv = [], idx = [];
  const n = rings.length;
  rings.forEach(([y, rx, rz, oz = 0], r) => {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      let p = [Math.sin(a) * rx, y, Math.cos(a) * rz + oz];
      if (warp) p = warp(p, a, r / (n - 1));
      pos.push(...p);
      uv.push(i / seg, r / (n - 1));
    }
  });
  for (let r = 0; r < n - 1; r++) for (let i = 0; i < seg; i++) {
    const a = r * (seg + 1) + i, b = a + seg + 1;
    if (rings[0][0] > rings[n - 1][0]) idx.push(a, b, a + 1, b, b + 1, a + 1);
    else idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // cucitura: stessa normale sul primo e sull'ultimo vertice dell'anello
  const N = g.attributes.normal, v = V(), w = V();
  for (let r = 0; r < n; r++) {
    const a = r * (seg + 1), b = a + seg;
    v.fromBufferAttribute(N, a).add(w.fromBufferAttribute(N, b)).normalize();
    N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

/** Interpola poche sezioni di controllo in molte, con curva morbida. */
function smooth(ctrl, steps = 5) {
  const out = [];
  const c = (a, b, d, e, t) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p = [ctrl[Math.max(0, i - 1)], ctrl[i], ctrl[i + 1], ctrl[Math.min(ctrl.length - 1, i + 2)]];
    for (let s = 0; s < steps; s++) out.push([0, 1, 2, 3].map((k) => c(p[0][k] ?? 0, p[1][k] ?? 0, p[2][k] ?? 0, p[3][k] ?? 0, s / steps)));
  }
  out.push([...ctrl.at(-1), 0].slice(0, 4));
  return out.map(([y, a, b, z]) => [y, Math.max(0.001, a), Math.max(0.001, b), z]);
}

// Pieghe del tessuto: ondulazioni irregolari lungo la superficie.
const folds = (amp, k = 3) => ([x, y, z], a, v) => {
  const f = Math.sin(a * k + y * 21) * 0.6 + Math.sin(a * (k + 4) - y * 33 + 1.7) * 0.4;
  const s = 1 + amp * f * (0.35 + v * 0.9);
  return [x * s, y, z * s];
};

// Scheletro: 0 bacino, 1 addome, 2 petto, 3 collo, 4 testa, poi per lato omero, avambraccio, mano, coscia, gamba, piede.
const B = (i, k) => 5 + i * 6 + k;
const SPINE = { abd: 0.12, chest: 0.28, neck: 0.51, head: 0.695, shY: 0.43, hipY: -0.03 };
const REST = [[0, 0, 0], [0, SPINE.abd, 0], [0, SPINE.chest, 0], [0, SPINE.neck, 0], [0, SPINE.head, 0]];
for (const s of [-1, 1]) {
  const sx = s * L.shW, hx = s * L.hipW, h = SPINE.hipY;
  REST.push([sx, SPINE.shY, 0], [sx, SPINE.shY - L.upper, 0], [sx, SPINE.shY - L.upper - L.fore, 0], [hx, h, 0], [hx, h - L.thigh, 0], [hx, h - L.thigh - L.calf, 0]);
}
const st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Unisce più pezzi in una sola geometria pesata sullo scheletro. */
function skin(parts) {
  const pos = [], nor = [], uv = [], ji = [], jw = [], idx = [];
  for (const { g, at = [0, 0, 0], w, flip } of parts) {
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, base = pos.length / 3, m = flip ? -1 : 1;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i) * m + at[0], y = P.getY(i) + at[1], z = P.getZ(i) + at[2];
      pos.push(x, y, z); nor.push(N.getX(i) * m, N.getY(i), N.getZ(i)); uv.push(U.getX(i), U.getY(i));
      const e = w(x, y, z); for (let k = 0; k < 4; k++) { ji.push(e[k]?.[0] ?? 0); jw.push(e[k]?.[1] ?? 0); }
    }
    const I = g.index.array; for (let i = 0; i < I.length; i += 3) idx.push(base + I[i], base + I[i + (flip ? 2 : 1)], base + I[i + (flip ? 1 : 2)]);
  }
  const g = new T.BufferGeometry(), a = (n, d, s) => g.setAttribute(n, new T.BufferAttribute(d, s));
  a('position', new Float32Array(pos), 3); a('normal', new Float32Array(nor), 3); a('uv', new Float32Array(uv), 2);
  a('skinIndex', new Uint16Array(ji), 4); a('skinWeight', new Float32Array(jw), 4); g.setIndex(idx);
  return g;
}

/** Dito curvo: sezione che si piega verso il palmo. */
const finger = (len, r, curl) => loft(smooth([[0, r, r], [-len * 0.3, r * 1.02, r], [-len * 0.62, r * 0.93, r * 0.92], [-len * 0.9, r * 0.8, r * 0.78], [-len, 0.001, 0.001]], 3), 9,
  ([x, y, z]) => { const k = -y / len, b = k * k * curl; return [x + b * len * 0.55, y + b * len * 0.3, z]; });
/** Mano con palmo verso +x e pollice avanti (+z). */
function handParts(i, at, w, fat, curl) {
  const flip = i === 1, f = [], put = (g, x, y, z) => f.push({ g, at: [at[0] + x * (flip ? -1 : 1), at[1] + y, at[2] + z], w, flip });
  put(loft(smooth([[0.012, 0.024 * fat, 0.026 * fat], [-0.03, 0.017 * fat, 0.036 * fat], [-0.07, 0.0155 * fat, 0.042 * fat], [-0.095, 0.012 * fat, 0.04 * fat], [-0.1, 0.004, 0.03]], 4), 18), 0, 0, 0);
  [[0.03, 0.075], [0.0105, 0.083], [-0.0095, 0.077], [-0.029, 0.06]].forEach(([z, l], k) => put(finger(l * (fat > 1 ? 1.12 : 1), 0.0088 * fat, curl * (1 + k * 0.12)), 0, -0.09, z * fat));
  const th = finger(0.066, 0.0105 * fat, curl * 0.5); th.rotateX(-0.75); put(th, 0.006, -0.025, 0.028 * fat);
  return f;
}

const cache = {};
function geometries(keeper) {
  if (cache[keeper]) return cache[keeper];
  const head = loft(smooth([
    [-0.115, 0.012, 0.012, 0.05], [-0.105, 0.036, 0.034, 0.045], [-0.07, 0.056, 0.066, 0.026], [-0.03, 0.067, 0.084, 0.012],
    [0.02, 0.073, 0.094, 0.002], [0.065, 0.074, 0.097, -0.004], [0.105, 0.062, 0.083, -0.007], [0.128, 0.036, 0.05, -0.008], [0.136, 0.002, 0.002, -0.008],
  ], 5), 40, ([x, y, z], a) => {
    const front = Math.max(0, Math.cos(a));
    const bump = (cy, w, cx, wx) => Math.exp(-(((y - cy) / w) ** 2) - ((x - cx) / wx) ** 2) * (front > 0.3 ? 1 : 0);
    z += 0.022 * bump(-0.022, 0.014, 0, 0.013) + 0.012 * bump(0.0, 0.02, 0, 0.009);   // naso
    z += 0.007 * bump(0.028, 0.01, 0.03, 0.02) + 0.007 * bump(0.028, 0.01, -0.03, 0.02); // arcate
    z -= 0.009 * bump(0.01, 0.011, 0.03, 0.013) + 0.009 * bump(0.01, 0.011, -0.03, 0.013); // orbite
    z += 0.006 * bump(-0.058, 0.007, 0, 0.022) - 0.005 * bump(-0.075, 0.006, 0, 0.02);  // labbra e mento
    return [x, y, z];
  });
  const hair = loft(smooth([
    [-0.045, 0.05, 0.06, -0.045], [-0.01, 0.075, 0.084, -0.022], [0.04, 0.081, 0.1, -0.008], [0.08, 0.079, 0.102, -0.006],
    [0.12, 0.062, 0.084, -0.006], [0.143, 0.034, 0.05, -0.006], [0.151, 0.002, 0.002, -0.006],
  ], 6), 40, ([x, y, z], a) => {
    const front = Math.cos(a);
    if (front > 0.25 && y < 0.074) z = Math.min(z, 0.05 + (y > 0.05 ? 0 : -0.05 * front)); // libera il viso
    const n = 1 + 0.02 * Math.sin(a * 23 + y * 90) + 0.015 * Math.sin(a * 41 - y * 60);
    return [x * n, y + 0.003 * Math.sin(a * 17), z * n];
  });
  const only = (b) => () => [[b, 1]];
  const torsoW = (x, y, z) => { if (y < 0.02 && z > -0.03) { const h = st(0.02, -0.1, y) * 0.55, l = st(-0.05, 0.05, x); return [[0, 1 - h], [B(0, 3), h * (1 - l)], [B(1, 3), h * l]]; } const c = st(0.2, 0.37, y), p = 1 - st(0.03, 0.2, y); return [[0, p], [1, Math.max(0, 1 - p - c)], [2, c]]; };
  const neckW = (x, y) => { const h = st(0.55, 0.64, y), c = 1 - st(0.48, 0.55, y); return [[2, c], [3, Math.max(0, 1 - h - c)], [4, h]]; };
  const armW = (i) => (x, y) => { const e = SPINE.shY - L.upper, f = 1 - st(e - 0.05, e + 0.05, y), c = st(SPINE.shY - 0.02, SPINE.shY + 0.09, y) * 0.55; return [[B(i, 0), 1 - f - c], [B(i, 1), f], [2, c]]; };
  const legW = (i) => (x, y) => { const e = SPINE.hipY - L.thigh, f = 1 - st(e - 0.065, e + 0.065, y), p = st(SPINE.hipY - 0.13, SPINE.hipY + 0.06, y) * 0.8; return [[B(i, 3), 1 - f - p], [B(i, 4), f], [0, p]]; };
  const sides = [0, 1], hipAt = (i) => [REST[B(i, 3)][0], SPINE.hipY, 0], shAt = (i) => [REST[B(i, 0)][0], SPINE.shY, 0];
  const leg = loft(smooth([[0.02, 0.07, 0.08], [-0.02, 0.085, 0.093], [-0.13, 0.084, 0.092, 0.007], [-0.26, 0.071, 0.078, 0.01], [-0.37, 0.057, 0.061, 0.006], [-0.43, 0.053, 0.06, 0.008], [-0.48, 0.05, 0.056, 0.004],
    [-0.53, 0.054, 0.058, -0.008], [-0.6, 0.057, 0.061, -0.015], [-0.69, 0.047, 0.05, -0.01], [-0.79, 0.035, 0.039, -0.002], [-0.88, 0.036, 0.043, -0.002]], 6), 26);
  const sock = loft(smooth([[-0.508, 0.058, 0.062, -0.006], [-0.52, 0.061, 0.065, -0.008], [-0.6, 0.0625, 0.0665, -0.015], [-0.69, 0.052, 0.055, -0.01], [-0.79, 0.04, 0.044, -0.002], [-0.9, 0.041, 0.048]], 7), 26, folds(0.008));
  const arm = loft(smooth([[0, 0.05, 0.053], [-0.1, 0.048, 0.053], [-0.2, 0.042, 0.045], [-0.27, 0.036, 0.04], [-0.31, 0.037, 0.041], [-0.36, 0.042, 0.044], [-0.44, 0.036, 0.037], [-0.52, 0.026, 0.029], [-0.575, 0.0225, 0.028]], 6), 22);
  const sleeve = loft(smooth([[0.062, 0.02, 0.03], [0.045, 0.05, 0.056], [0, 0.067, 0.071], [-0.08, 0.066, 0.07], [-0.19, 0.071, 0.074], [-0.196, 0.064, 0.067]], 6), 30, folds(0.03));
  const longSleeve = loft(smooth([[0.062, 0.02, 0.03], [0.045, 0.05, 0.056], [0, 0.066, 0.07], [-0.12, 0.058, 0.062], [-0.24, 0.051, 0.055], [-0.3, 0.05, 0.054], [-0.37, 0.051, 0.053], [-0.46, 0.043, 0.045], [-0.54, 0.034, 0.037], [-0.555, 0.029, 0.032]], 8), 28, folds(0.035));
  const shortLeg = loft(smooth([[0.05, 0.06, 0.08], [0.01, 0.092, 0.108], [-0.06, 0.102, 0.114], [-0.17, 0.112, 0.12], [-0.33, 0.125, 0.13], [-0.332, 0.117, 0.122]], 7), 34, folds(0.03));
  const pelvis = loft(smooth([[0.06, 0.13, 0.095], [-0.02, 0.153, 0.109], [-0.09, 0.166, 0.123], [-0.15, 0.12, 0.1]], 5), 36, folds(0.01));
  const boot = loft(smooth([[-0.075, 0.012, 0.012, 0.03], [-0.07, 0.036, 0.034, 0.03], [-0.03, 0.041, 0.043, 0.028], [0.05, 0.044, 0.036, 0.02], [0.12, 0.049, 0.026, 0.01], [0.17, 0.042, 0.02, 0.005], [0.2, 0.022, 0.012, 0.002], [0.207, 0.002, 0.002, 0]], 5), 24);
  boot.rotateX(Math.PI / 2); boot.translate(0, -0.03, 0);
  const torso = loft(smooth([[-0.11, 0.186, 0.143, 0.002], [-0.04, 0.178, 0.134], [0.06, 0.158, 0.115, 0.004], [0.18, 0.163, 0.118, 0.008], [0.32, 0.186, 0.131, 0.008],
    [0.41, 0.194, 0.121, 0], [0.465, 0.166, 0.098, -0.008], [0.5, 0.105, 0.078, -0.012], [0.525, 0.066, 0.064, -0.008], [0.53, 0.06, 0.06, -0.008]], 7), 52, folds(0.016));
  const collar = loft(smooth([[0.512, 0.07, 0.069, -0.008], [0.528, 0.067, 0.066, -0.006], [0.537, 0.061, 0.06, -0.006]], 3), 28);
  const neck = loft(smooth([[0.47, 0.062, 0.062, -0.01], [0.54, 0.055, 0.058, -0.004], [0.6, 0.054, 0.059, 0], [0.64, 0.052, 0.058, 0.002]], 4), 24);
  const H = [0, SPINE.head, 0], hd = only(4), on = (g, x, y, z) => ({ g, at: [x, H[1] + y, z], w: hd });
  const ear = loft(smooth([[0.032, 0.002, 0.004], [0.02, 0.008, 0.017], [-0.005, 0.008, 0.016], [-0.03, 0.005, 0.007], [-0.034, 0.002, 0.002]], 4), 12);
  const brow = (s) => { const g = loft(smooth([[-0.018, 0.001, 0.001], [-0.008, 0.0035, 0.004], [0.01, 0.003, 0.004], [0.02, 0.001, 0.001]], 3), 8); g.rotateZ(Math.PI / 2 + s * 0.12); return g; };
  const lips = loft(smooth([[-0.021, 0.001, 0.001], [-0.008, 0.0055, 0.004], [0.008, 0.0055, 0.004], [0.021, 0.001, 0.001]], 3), 10); lips.rotateZ(Math.PI / 2);
  const eye = new T.SphereGeometry(0.0115, 12, 10), iris = new T.SphereGeometry(0.0062, 10, 8);
  const hands = sides.flatMap((i) => handParts(i, REST[B(i, 2)], only(B(i, 2)), keeper ? 1.5 : 1, keeper ? 0.35 : 0.8));
  const sk = [{ g: neck, w: neckW }, { g: head, at: H, w: hd }, on(ear, -0.075, 0.004, -0.006), on(ear, 0.075, 0.004, -0.006), ...sides.map((i) => ({ g: leg, at: hipAt(i), w: legW(i) }))];
  if (!keeper) sk.push(...hands, ...sides.map((i) => ({ g: arm, at: shAt(i), w: armW(i) })));
  return (cache[keeper] = {
    skin: skin(sk), shirt: skin([{ g: torso, w: torsoW }]), trim: skin([{ g: collar, w: torsoW }]),
    sleeves: skin(sides.map((i) => ({ g: keeper ? longSleeve : sleeve, at: shAt(i), w: armW(i) }))),
    shorts: skin([{ g: pelvis, w: only(0) }, ...sides.map((i) => ({ g: shortLeg, at: hipAt(i), w: legW(i) }))]),
    socks: skin(sides.map((i) => ({ g: sock, at: hipAt(i), w: legW(i) }))),
    boots: skin(sides.map((i) => ({ g: boot, at: REST[B(i, 5)], w: only(B(i, 5)) }))),
    hair: skin([{ g: hair, at: H, w: hd }, ...[-1, 1].map((s) => on(brow(s), s * 0.031, 0.031, 0.092))]),
    eyes: skin([-1, 1].map((s) => on(eye, s * 0.029, 0.011, 0.079))), iris: skin([-1, 1].map((s) => on(iris, s * 0.029, 0.011, 0.0862))),
    lips: skin([on(lips, 0, -0.059, 0.093)]), gloves: keeper ? skin(hands) : null,
  });
}

// --- texture della divisa -------------------------------------------------
let weave;
function weaveMap() {
  if (weave) return weave;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 4) for (let x = 0; x < 64; x += 4) {
    g.fillStyle = (x + y) % 8 ? '#a0a0a0' : '#5c5c5c';
    g.beginPath(); g.arc(x + 2, y + 2, 1.5, 0, 7); g.fill();
  }
  weave = new T.CanvasTexture(c);
  weave.wrapS = weave.wrapT = T.RepeatWrapping; weave.repeat.set(26, 18);
  return weave;
}

let strand;
function strands() {
  if (strand) return strand;
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#555'; g.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 2600; i++) { const x = Math.random() * 512, y = Math.random() * 128, l = Math.random() * 170 + 60; g.strokeStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 9, y + 12 + Math.random() * 16); g.stroke(); }
  strand = new T.CanvasTexture(c); return strand;
}

function shirtTexture(kit, number, name) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = kit.shirt; g.fillRect(0, 0, 1024, 512);
  if (kit.stripes) { g.fillStyle = kit.stripes; for (let i = 0; i < 16; i += 2) g.fillRect(i * 64 + 32, 0, 64, 512); }
  g.fillStyle = kit.trim; g.fillRect(0, 498, 1024, 14);
  g.textAlign = 'center'; g.fillStyle = kit.number;
  g.strokeStyle = kit.shirt; g.lineWidth = 14; g.lineJoin = 'round';
  // u = 0.5 è la schiena, u = 0 il petto; v = 1 è il collo
  const put = (t, x, y, font) => { g.font = font; g.strokeText(t, x, y); g.fillText(t, x, y); };
  put(String(number), 512, 330, '700 190px "Archivo Narrow"');
  put(name, 512, 140, '700 46px "Archivo Narrow"');
  for (const x of [0, 1024]) put('GAZZOSA', x, 262, '700 44px "Archivo Narrow"');
  put(String(number), 110, 180, '700 50px "Archivo Narrow"');
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.wrapS = T.RepeatWrapping; t.anisotropy = 8;
  return t;
}

const m4 = new T.Matrix4(), bx = V(), by = V(), bz = V();
/** Quaternione con asse Y = y e asse Z il più vicino possibile a z. */
export function basis(y, z, out = new T.Quaternion()) {
  by.copy(y).normalize(); bz.copy(z).addScaledVector(by, -z.dot(by));
  if (bz.lengthSq() < 1e-6) bz.set(by.y, -by.x, 0.01).addScaledVector(by, -bz.dot(by));
  bz.normalize(); bx.crossVectors(by, bz);
  return out.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
}

const I = new T.Matrix4(), t1 = V(), t2 = V(), t3 = V(), qa = new T.Quaternion(), qb = new T.Quaternion(), qc = new T.Quaternion(), qh = new T.Quaternion();
export const SOLE = 0.075;

export class Figure {
  constructor({ kit, skin: tone, hair, number = 10, name = '', keeper = false, scale = 1 }) {
    this.scale = scale; this.group = new T.Group(); this.group.scale.setScalar(scale);
    this.bones = REST.map((p) => { const b = new T.Bone(); b.position.fromArray(p); this.group.add(b); b.updateMatrixWorld(); return b; });
    this.group.scale.setScalar(1); this.group.updateMatrixWorld(true);
    const skeleton = new T.Skeleton(this.bones); this.group.scale.setScalar(scale);
    const std = (o) => new T.MeshStandardMaterial(o);
    const cloth = (color, extra) => std({ color, roughness: 0.82, bumpMap: weaveMap(), bumpScale: 0.6, side: T.DoubleSide, shadowSide: T.BackSide, ...extra });
    const mats = {
      skin: new T.MeshPhysicalMaterial({ color: tone, roughness: 0.52, sheen: 0.4, sheenColor: new T.Color('#ff9b7a'), sheenRoughness: 0.5 }),
      shirt: cloth('#ffffff', { map: shirtTexture(kit, number, name) }), trim: cloth(kit.trim), sleeves: cloth(kit.shirt), shorts: cloth(kit.shorts), socks: cloth(kit.socks),
      boots: std({ color: kit.boots, roughness: 0.35 }), hair: std({ color: hair, roughness: 0.62, bumpMap: strands(), bumpScale: 3 }),
      eyes: std({ color: '#e8e4df', roughness: 0.2 }), iris: std({ color: '#2a1a10', roughness: 0.15 }),
      lips: std({ color: new T.Color(tone).lerp(new T.Color('#7a2f2a'), 0.45), roughness: 0.5 }), gloves: std({ color: kit.gloves ?? '#f4f6f7', roughness: 0.7 }),
    };
    for (const [k, g] of Object.entries(geometries(keeper))) {
      if (!g) continue;
      const m = new T.SkinnedMesh(g, mats[k]); m.bind(skeleton, I); m.bindMode = 'detached'; m.bindMatrixInverse.identity(); m.frustumCulled = false;
      m.castShadow = !['eyes', 'iris', 'lips', 'trim'].includes(k); m.receiveShadow = true; m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; this.group.add(m);
    }
    /** Articolazioni in coordinate mondo; indice 0 destra, 1 sinistra. */
    const two = () => [V(), V()];
    this.j = { pelvis: V(), chest: V(), neck: V(), head: V(), hip: two(), knee: two(), ankle: two(), sh: two(), elbow: two(), wrist: two() };
    this.thumb = null;
  }

  /** Cinematica diretta: dalla posa alle articolazioni. */
  fk(p) {
    const k = this.scale, j = this.j; j.pelvis.fromArray(p, 0); qa.fromArray(p, 3); qb.fromArray(p, 7); qc.slerpQuaternions(qa, qb, 0.5);
    t1.set(0, SPINE.abd * k, 0).applyQuaternion(qa).add(j.pelvis); j.chest.set(0, (SPINE.chest - SPINE.abd) * k, 0).applyQuaternion(qc).add(t1);
    j.neck.set(0, (SPINE.neck - SPINE.chest) * k, 0).applyQuaternion(qb).add(j.chest);
    qh.fromArray(p, 11); qc.slerpQuaternions(qb, qh, 0.5); j.head.set(0, (SPINE.head - SPINE.neck) * k, 0).applyQuaternion(qc).add(j.neck);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, a = ARM + i * 9, l = LEG + i * 9;
      // la clavicola segue il braccio quando si alza
      const up = Math.max(0, p[a + 1] + 0.15);
      j.sh[i].set(s * (L.shW - 0.03 * up) * k, (SPINE.shY - SPINE.chest + 0.055 * up) * k, 0).applyQuaternion(qb).add(j.chest);
      j.elbow[i].fromArray(p, a).multiplyScalar(L.upper * k).add(j.sh[i]); j.wrist[i].fromArray(p, a + 3).multiplyScalar(L.fore * k).add(j.elbow[i]);
      j.hip[i].set(s * L.hipW * k, SPINE.hipY * k, 0).applyQuaternion(qa).add(j.pelvis);
      j.knee[i].fromArray(p, l).multiplyScalar(L.thigh * k).add(j.hip[i]); j.ankle[i].fromArray(p, l + 3).multiplyScalar(L.calf * k).add(j.knee[i]);
    }
    return j;
  }

  /** Porta polso o caviglia su un punto; richiede fk aggiornata. w sfuma verso la posa di partenza. */
  ik(p, o, i, target, pole, w = 1) {
    const leg = o === LEG, root = (leg ? this.j.hip : this.j.sh)[i], a = (leg ? L.thigh : L.upper) * this.scale, b = (leg ? L.calf : L.fore) * this.scale, at = o + i * 9;
    t1.subVectors(target, root); const d = Math.min(t1.length(), (a + b) * 0.995) || 1e-4; t1.normalize();
    const c = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - c * c));
    t2.copy(pole).addScaledVector(t1, -pole.dot(t1)).normalize();
    t3.copy(t1).multiplyScalar(c).addScaledVector(t2, h).divideScalar(a); t2.copy(t1).multiplyScalar(d).addScaledVector(t3, -a).divideScalar(b);
    for (const [v, q] of [[t3, at], [t2, at + 3]]) { if (w < 1) { t1.fromArray(p, q); v.lerpVectors(t1, v, w).normalize(); } v.toArray(p, q); }
  }

  /** Quota della suola più bassa. */
  sole(p) {
    this.fk(p); let m = 9;
    for (let i = 0; i < 2; i++) { const y = this.j.ankle[i].y, d = p[LEG + i * 9 + 7], u = Math.sqrt(Math.max(0, 1 - d * d)); m = Math.min(m, y + (-SOLE * u - 0.05 * Math.abs(d)) * this.scale, y + (0.16 * d - 0.05 * u) * this.scale); }
    return m;
  }
  /** Appoggia i piedi a quota lift; con stick la posa scende anche se è sospesa. */
  plant(p, lift = 0, stick = false) { const d = lift - this.sole(p); if (stick || d > 0) p[1] += d; }

  apply(p) {
    const j = this.fk(p), b = this.bones, k = this.scale, set = (i, pos, q) => { b[i].position.copy(pos).divideScalar(k); b[i].quaternion.copy(q); };
    qa.fromArray(p, 3); qb.fromArray(p, 7); qh.fromArray(p, 11);
    const front = V(0, 0, 1).applyQuaternion(qa), cz = V(0, 0, 1).applyQuaternion(qb), q = new T.Quaternion(), y = V(), z = V();
    set(0, j.pelvis, qa); q.slerpQuaternions(qa, qb, 0.5); set(1, y.set(0, SPINE.abd * k, 0).applyQuaternion(qa).add(j.pelvis), q);
    set(2, j.chest, qb); q.slerpQuaternions(qb, qh, 0.5); set(3, j.neck, q); set(4, j.head, qh);
    for (let i = 0; i < 2; i++) {
      const a = ARM + i * 9, l = LEG + i * 9, u = t1.fromArray(p, a), f = t2.fromArray(p, a + 3), h = t3.fromArray(p, a + 6);
      z.subVectors(f, u).addScaledVector(cz, 0.3); set(B(i, 0), j.sh[i], basis(y.copy(u).negate(), z, q)); set(B(i, 1), j.elbow[i], basis(y.copy(f).negate(), z, q));
      set(B(i, 2), j.wrist[i], basis(y.copy(h).negate(), this.thumb ? this.thumb[i] : z, q));
      const th = t1.fromArray(p, l), ca = t2.fromArray(p, l + 3), ft = t3.fromArray(p, l + 6);
      z.subVectors(th, ca).addScaledVector(front, 0.3); set(B(i, 3), j.hip[i], basis(y.copy(th).negate(), z, q)); set(B(i, 4), j.knee[i], basis(y.copy(ca).negate(), z, q));
      y.copy(ca).negate().addScaledVector(front, 0.05); q.copy(basis(y.addScaledVector(ft, -y.dot(ft)), ft, q)); set(B(i, 5), j.ankle[i], q);
    }
  }
}
