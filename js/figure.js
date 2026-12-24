// Calciatore 3D modellato da codice: ogni segmento è un solido tornito a sezione ellittica,
// posizionato con cinematica inversa a partire da mani, piedi, bacino e busto.
import * as T from '../vendor/three.min.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const L = { thigh: 0.45, calf: 0.43, upper: 0.29, fore: 0.27, torso: 0.53, hipW: 0.095, shW: 0.185 };
export const LIMBS = L;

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

let G;
function geometries() {
  if (G) return G;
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
  const hand = (k) => loft(smooth([[0, 0.027, 0.02], [-0.03, 0.036, 0.018], [-0.075, 0.043, 0.017], [-0.11, 0.04, 0.014], [-0.15, 0.034, 0.012], [-0.18, 0.022, 0.009], [-0.186, 0.003, 0.003]], 4)
    .map(([y, a, b, z]) => [y * (k > 1 ? 1.12 : 1), a * k, b * (k > 1 ? 1.7 : 1), z]), 16);
  G = {
    head, hair,
    torso: loft(smooth([
      [-0.11, 0.186, 0.143, 0.002], [-0.04, 0.178, 0.134], [0.06, 0.158, 0.115, 0.004], [0.18, 0.163, 0.118, 0.008], [0.32, 0.185, 0.13, 0.008],
      [0.41, 0.192, 0.12, 0], [0.465, 0.165, 0.098, -0.008], [0.5, 0.105, 0.078, -0.012], [0.525, 0.066, 0.064, -0.008], [0.53, 0.06, 0.06, -0.008],
    ], 6), 48, folds(0.013)),
    collar: loft(smooth([[0.512, 0.07, 0.069, -0.008], [0.528, 0.067, 0.066, -0.006], [0.537, 0.061, 0.06, -0.006]], 3), 28),
    neck: loft(smooth([[0.47, 0.062, 0.062, -0.01], [0.56, 0.054, 0.057, -0.004], [0.63, 0.056, 0.062, 0.004]], 4), 24),
    pelvis: loft(smooth([[0.05, 0.13, 0.095], [-0.02, 0.152, 0.108], [-0.09, 0.165, 0.122], [-0.15, 0.12, 0.1]], 5), 36, folds(0.01)),
    shortLeg: loft(smooth([[0.03, 0.04, 0.05], [-0.01, 0.076, 0.09], [-0.07, 0.098, 0.11], [-0.17, 0.112, 0.118], [-0.31, 0.122, 0.126], [-0.312, 0.114, 0.118]], 6), 32, folds(0.028)),
    thigh: loft(smooth([[0, 0.082, 0.09], [-0.12, 0.081, 0.089, 0.006], [-0.26, 0.068, 0.075, 0.008], [-0.38, 0.054, 0.058, 0.004], [-0.45, 0.05, 0.056, 0.006], [-0.49, 0.04, 0.045, 0.002]], 5), 24),
    calf: loft(smooth([[0.04, 0.045, 0.05], [0, 0.05, 0.055, 0.002], [-0.08, 0.054, 0.058, -0.012], [-0.16, 0.055, 0.058, -0.014], [-0.27, 0.042, 0.044, -0.006], [-0.37, 0.034, 0.038], [-0.45, 0.035, 0.042, -0.002]], 6), 24),
    sock: loft(smooth([[-0.045, 0.057, 0.06, -0.008], [-0.06, 0.059, 0.062, -0.01], [-0.16, 0.06, 0.063, -0.014], [-0.27, 0.047, 0.049, -0.006], [-0.37, 0.039, 0.043], [-0.45, 0.04, 0.046]], 6), 24),
    sleeve: loft(smooth([[0.055, 0.03, 0.035], [0.04, 0.054, 0.058], [0, 0.068, 0.07], [-0.08, 0.066, 0.068], [-0.2, 0.069, 0.071], [-0.205, 0.062, 0.064]], 6), 28, folds(0.025)),
    longSleeve: loft(smooth([[0.055, 0.03, 0.035], [0.04, 0.054, 0.058], [0, 0.066, 0.068], [-0.1, 0.06, 0.062], [-0.22, 0.053, 0.055], [-0.31, 0.046, 0.048]], 6), 28, folds(0.03)),
    upper: loft(smooth([[0, 0.05, 0.052], [-0.12, 0.047, 0.051], [-0.24, 0.04, 0.042], [-0.31, 0.035, 0.037]], 5), 20),
    fore: loft(smooth([[0.02, 0.034, 0.036], [-0.05, 0.043, 0.042], [-0.15, 0.036, 0.035], [-0.25, 0.026, 0.022], [-0.28, 0.026, 0.021]], 5), 20),
    foreSleeve: loft(smooth([[0.02, 0.043, 0.045], [-0.05, 0.05, 0.05], [-0.15, 0.044, 0.043], [-0.245, 0.034, 0.032], [-0.25, 0.028, 0.027]], 5), 24, folds(0.03)),
    hand: hand(1), glove: hand(1.45),
    boot: loft(smooth([[-0.075, 0.012, 0.012, 0.03], [-0.07, 0.036, 0.034, 0.03], [-0.03, 0.041, 0.043, 0.028], [0.05, 0.044, 0.036, 0.02], [0.12, 0.049, 0.026, 0.01], [0.17, 0.042, 0.02, 0.005], [0.2, 0.022, 0.012, 0.002], [0.207, 0.002, 0.002, 0]], 5), 24),
    eye: new T.SphereGeometry(0.0115, 12, 10), iris: new T.SphereGeometry(0.0062, 10, 8),
    ear: loft(smooth([[0.032, 0.002, 0.004], [0.02, 0.008, 0.017], [-0.005, 0.008, 0.016], [-0.03, 0.005, 0.007], [-0.034, 0.002, 0.002]], 4), 12),
    brow: loft(smooth([[-0.018, 0.001, 0.001], [-0.008, 0.0035, 0.004], [0.01, 0.003, 0.004], [0.02, 0.001, 0.001]], 3), 8),
    lips: loft(smooth([[-0.021, 0.001, 0.001], [-0.008, 0.0055, 0.004], [0.008, 0.0055, 0.004], [0.021, 0.001, 0.001]], 3), 10),
  };
  return G;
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

const UP = V(0, 1, 0);
const m4 = new T.Matrix4(), bx = V(), by = V(), bz = V();
/** Orienta obj con l'asse Y lungo yDir e l'asse Z il più vicino possibile a zHint. */
function basis(obj, yDir, zHint) {
  by.copy(yDir).normalize();
  bz.copy(zHint).addScaledVector(by, -zHint.dot(by));
  if (bz.lengthSq() < 1e-6) bz.set(0.01, 0, 1).addScaledVector(by, -by.z);
  bz.normalize(); bx.crossVectors(by, bz);
  obj.quaternion.setFromRotationMatrix(m4.makeBasis(bx, by, bz));
}

const d1 = V(), d2 = V();
function ik(root, target, l1, l2, pole, mid) {
  d1.subVectors(target, root);
  const d = Math.min(d1.length(), (l1 + l2) * 0.999) || 1e-4;
  d1.normalize();
  target.copy(root).addScaledVector(d1, d);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  d2.copy(pole).addScaledVector(d1, -pole.dot(d1)).normalize();
  return mid.copy(root).addScaledVector(d1, a).addScaledVector(d2, h);
}

export class Figure {
  constructor({ kit, skin, hair, number = 10, name = '', keeper = false, scale = 1 }) {
    const g = geometries();
    this.group = new T.Group();
    this.scale = scale;
    const std = (o) => new T.MeshStandardMaterial(o);
    const skinM = new T.MeshPhysicalMaterial({ color: skin, roughness: 0.52, sheen: 0.4, sheenColor: new T.Color('#ff9b7a'), sheenRoughness: 0.5 });
    const cloth = (color, extra) => std({ color, roughness: 0.82, bumpMap: weaveMap(), bumpScale: 0.6, side: T.DoubleSide, ...extra });
    const shirtM = cloth('#ffffff', { map: shirtTexture(kit, number, name) });
    const plain = cloth(kit.shirt), trim = cloth(kit.trim), shorts = cloth(kit.shorts), sock = cloth(kit.socks);
    const hairM = std({ color: hair, roughness: 0.62, bumpMap: strands(), bumpScale: 3 });
    const bootM = std({ color: kit.boots ?? '#101114', roughness: 0.35 });
    this.materials = [shirtM];
    const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
      const m = new T.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; m.position.set(x, y, z); parent.add(m); return m;
    };
    const part = () => { const o = new T.Group(); this.group.add(o); return o; };
    this.torso = part(); add(this.torso, g.torso, shirtM); add(this.torso, g.collar, trim); add(this.torso, g.neck, skinM);
    this.pelvis = part(); add(this.pelvis, g.pelvis, shorts);
    this.head = part(); add(this.head, g.head, skinM); add(this.head, g.hair, hairM);
    const white = std({ color: '#e8e4df', roughness: 0.2 }), iris = std({ color: '#2a1a10', roughness: 0.15 });
    const lipM = std({ color: new T.Color(skin).lerp(new T.Color('#7a2f2a'), 0.45), roughness: 0.5 });
    for (const s of [-1, 1]) {
      add(this.head, g.eye, white, s * 0.029, 0.011, 0.079); add(this.head, g.iris, iris, s * 0.029, 0.011, 0.0862);
      add(this.head, g.ear, skinM, s * 0.075, 0.004, -0.006);
      const b = add(this.head, g.brow, hairM, s * 0.031, 0.031, 0.092); b.rotation.z = Math.PI / 2 + s * 0.12;
    }
    add(this.head, g.lips, lipM, 0, -0.059, 0.093).rotation.z = Math.PI / 2;
    this.side = [-1, 1].map((s) => {
      const o = { s, thigh: part(), calf: part(), foot: part(), upper: part(), fore: part(), hand: part() };
      add(o.thigh, g.thigh, skinM); add(o.thigh, g.shortLeg, shorts);
      add(o.calf, g.calf, skinM); add(o.calf, g.sock, sock);
      const boot = add(o.foot, g.boot, bootM); boot.rotation.x = Math.PI / 2; boot.position.y = -0.055 + 0.025;
      add(o.upper, keeper ? g.longSleeve : g.sleeve, plain); if (!keeper) add(o.upper, g.upper, skinM);
      add(o.fore, keeper ? g.foreSleeve : g.fore, keeper ? plain : skinM);
      add(o.hand, keeper ? g.glove : g.hand, keeper ? std({ color: kit.gloves ?? '#f3f5f7', roughness: 0.7 }) : skinM);
      return o;
    });
    this.t = Array.from({ length: 12 }, () => V());
  }

  /**
   * hip, up, face: vettori mondo; feet, hands: [lato -x locale (destra anatomica), lato +x]; knee, elbow: poli.
   * Le lunghezze sono in metri per un'altezza di riferimento, scalate da this.scale.
   */
  pose({ hip, up = UP, face, hipFace = face, feet, hands, knee = face, elbow, look = face, toe = face }) {
    const k = this.scale, [sh, root, mid, tgt, dir, right, pole, neck] = this.t;
    for (const o of this.group.children) o.scale.setScalar(k);
    this.torso.position.copy(hip); basis(this.torso, up, face);
    this.pelvis.position.copy(hip); basis(this.pelvis, pole.copy(up).lerp(UP, up.y > 0.6 ? 0.6 : 0), hipFace);
    right.set(1, 0, 0).applyQuaternion(this.torso.quaternion);
    neck.copy(up).normalize();
    this.head.position.copy(hip).addScaledVector(neck, 0.695 * k);
    basis(this.head, dir.copy(up).lerp(UP, 0.45), look);
    this.head.position.addScaledVector(dir.set(0, 0, 1).applyQuaternion(this.head.quaternion), 0.012);
    this.side.forEach((o, i) => {
      // gamba
      root.set(o.s * L.hipW * k, -0.03 * k, 0).applyQuaternion(this.pelvis.quaternion).add(hip);
      tgt.copy(feet[i]);
      ik(root, tgt, L.thigh * k, L.calf * k, knee.isVector3 ? knee : knee[i], mid);
      o.thigh.position.copy(root); basis(o.thigh, dir.subVectors(root, mid), knee.isVector3 ? knee : knee[i]);
      o.calf.position.copy(mid); basis(o.calf, dir.subVectors(mid, tgt), knee.isVector3 ? knee : knee[i]);
      o.foot.position.copy(tgt);
      const t = toe.isVector3 ? toe : toe[i];
      dir.set(0, 1, 0).addScaledVector(t, -t.y); basis(o.foot, dir, t);
      // braccio
      sh.set(o.s * L.shW * k, 0.43 * k, -0.005).applyQuaternion(this.torso.quaternion).add(hip);
      tgt.copy(hands[i]);
      if (elbow) pole.copy(elbow.isVector3 ? elbow : elbow[i]);
      else pole.copy(face).multiplyScalar(-0.7).addScaledVector(right, o.s * 0.6).addScaledVector(up, -0.5);
      ik(sh, tgt, L.upper * k, L.fore * k, pole, mid);
      o.upper.position.copy(sh); basis(o.upper, dir.subVectors(sh, mid), face);
      o.fore.position.copy(mid); basis(o.fore, dir.subVectors(mid, tgt), face);
      o.hand.position.copy(tgt); o.hand.quaternion.copy(o.fore.quaternion);
    });
  }

  dispose() {
    this.group.traverse((o) => { if (o.isMesh) { o.material.map?.dispose(); o.material.dispose(); } });
    this.group.removeFromParent();
  }
}
