// Rete della porta: maglie simulate come corda leggera, che la palla gonfia, trascina e da cui viene restituita.
import * as T from '../vendor/three.min.js';
import { BALL_R, GOAL_H, GOAL_W, clamp } from './physics.js';

const W = GOAL_W / 2 + 0.06, H = GOAL_H + 0.06, D = 1.9, STEP = 1 / 180, SLACK = 1.07;
// Pannelli: asse della normale, verso esterno, quota del piano.
const PANELS = [{ n: 2, s: -1, at: -D }, { n: 1, s: 1, at: H }, { n: 0, s: -1, at: -W }, { n: 0, s: 1, at: W }];

export class Net {
  constructor() {
    const pos = [], pin = [], seen = new Map(), links = [], panel = [];
    const node = (p, fixed, k) => {
      const key = p.map((v) => Math.round(v * 500)).join();
      if (!seen.has(key)) { seen.set(key, pin.length); pos.push(...p); pin.push(fixed ? 0 : 1); panel.push(1 << k); } else { const i = seen.get(key); panel[i] |= 1 << k; if (fixed) pin[i] = 0; }
      return seen.get(key);
    };
    const grid = (nu, nv, k, f) => {
      const id = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => node(...f(i / nu, j / nv), k)));
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { if (i < nu) links.push([id[i][j], id[i + 1][j]]); if (j < nv) links.push([id[i][j], id[i][j + 1]]); }
    };
    // il bordo alto del fondo pende appena fra i due tiranti
    const top = (x) => H - 0.05 * Math.cos((x / W) * Math.PI / 2);
    grid(62, 20, 0, (u, w) => { const x = (u * 2 - 1) * W; return [[x, w * top(x), -D + 0.05 * Math.sin(w * Math.PI)], w === 0 || (w === 1 && (u === 0 || u === 1))]; });
    grid(62, 16, 1, (u, w) => { const x = (u * 2 - 1) * W; return [[x, H + (top(x) - H) * w - 0.04 * Math.sin(w * Math.PI) * Math.cos((x / W) * Math.PI / 2), -w * D], w === 0]; });
    for (const s of [0, 1]) grid(16, 20, 2 + s, (u, w) => { const x = (s * 2 - 1) * W; return [[x, w * H, -u * D + 0.05 * Math.sin(w * Math.PI) * u], u === 0 || w === 0]; });
    this.base = new Float32Array(pos); this.p = new Float32Array(pos); this.v = new Float32Array(pos.length); this.o = new Float32Array(pos.length); this.pin = pin; this.panel = panel;
    const seenL = new Set(), L = links.filter(([a, b]) => { const k = a < b ? `${a},${b}` : `${b},${a}`; return a !== b && !seenL.has(k) && seenL.add(k); });
    this.links = new Uint16Array(L.flat()); this.len = new Float32Array(L.map(([a, b]) => Math.hypot(...[0, 1, 2].map((k) => pos[a * 3 + k] - pos[b * 3 + k])) * SLACK));
    const geo = new T.BufferGeometry(); this.attr = new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position', this.attr); geo.setIndex(new T.BufferAttribute(this.links, 1));
    this.material = new T.LineBasicMaterial({ color: '#eef2f4', transparent: true, opacity: 0.55 });
    this.mesh = new T.LineSegments(geo, this.material); this.mesh.frustumCulled = false; this.acc = 0; this.awake = false; this.ball = null;
  }

  /**
   * Reazione della rete sulla palla in un passo h: cede, frena forte e restituisce piano.
   * inside: la palla è entrata in porta. Restituisce la velocità d'impatto al primo contatto, altrimenti 0.
   */
  push(b, v, h, inside) {
    let hit = 0, touch = false; const B = [b.x, b.y, b.z], U = [v.x, v.y, v.z], lo = [-W, 0, -D], hi = [W, H, 0], far = inside ? 9 : 0.5;
    for (const { n, s, at } of PANELS) {
      const out = inside ? s : -s, d = (B[n] - at) * out + BALL_R * 0.8;
      if (d <= 0 || d > far) continue;
      let edge = 9, ok = true;
      for (let k = 0; k < 3; k++) if (k !== n) { if (B[k] < lo[k] - (inside ? 1 : 0) || B[k] > hi[k] + (inside ? 0.3 : 0)) ok = false; edge = Math.min(edge, Math.max(0, B[k] - lo[k]), Math.max(0, hi[k] - B[k])); }
      if (!ok) continue;
      touch = true; const g = 1 + 1.8 * Math.exp(-edge / 0.3), un = U[n] * out; // vicino ai bordi legati è più tesa
      if (un > 0) { hit = Math.max(hit, un); U[n] *= Math.exp(-h * 21 * g); }
      U[n] -= out * h * g * (24 * d + 110 * d * d * d); if (un <= 0) U[n] *= Math.exp(-h * 17);
      const f = Math.exp(-h * (3 + 5 * Math.min(1, d * 3))); for (let k = 0; k < 3; k++) if (k !== n && !(k === 1 && U[1] < 0 && d < 0.12)) U[k] *= f;
    }
    v.set(U[0], U[1], U[2]); if (touch) { this.ball = b; this.inside = inside; this.awake = true; this.calm = 0; }
    return hit;
  }

  /** Scossone dai pali. */
  knock(p, power) { for (let i = 0; i < this.pin.length; i++) if (this.pin[i]) { const d = Math.hypot(this.p[i * 3] - p.x, this.p[i * 3 + 1] - p.y, this.p[i * 3 + 2]); this.v[i * 3 + 2] -= power * Math.exp(-d / 0.8); this.v[i * 3 + 1] += power * 0.5 * Math.exp(-d / 0.8) * Math.sin(i * 1.7); } this.awake = true; this.calm = 0; }

  wrap(b) { // le maglie davanti alla palla ne seguono la superficie
    const { p, pin, panel } = this, r = BALL_R + 0.012, B = [b.x, b.y, b.z];
    for (let i = 0; i < pin.length; i++) {
      if (!pin[i]) continue; const o = i * 3, dx = p[o] - B[0], dy = p[o + 1] - B[1], dz = p[o + 2] - B[2];
      for (let k = 0; k < 4; k++) if (panel[i] & (1 << k)) {
        const { n, s } = PANELS[k], out = this.inside ? s : -s, dn = (n === 0 ? dx : n === 1 ? dy : dz) * out, t2 = dx * dx + dy * dy + dz * dz - dn * dn;
        if (t2 < r * r) { const need = Math.sqrt(r * r - t2); if (dn < need && dn > (this.inside ? -2 : -0.3)) p[o + n] = B[n] + out * need; }
      }
    }
  }

  update(dt) {
    if (!this.awake) return;
    this.acc += Math.min(dt, 0.04); const { p, v, o, base, pin, links, len } = this, N = pin.length, h = STEP;
    let top = 0;
    while (this.acc >= h) {
      this.acc -= h; top = 0; const damp = Math.exp(-h * 2.4);
      for (let i = 0; i < N; i++) if (pin[i]) for (let k = i * 3; k < i * 3 + 3; k++) { v[k] = (v[k] + (base[k] - p[k]) * 55 * h) * damp; o[k] = p[k]; p[k] += v[k] * h; }
      if (this.ball) this.wrap(this.ball);
      for (let it = 0; it < 5; it++) {
        for (let l = 0; l < len.length; l++) {
          const i = it & 1 ? len.length - 1 - l : l, A = links[i * 2], C = links[i * 2 + 1], w = pin[A] + pin[C]; if (!w) continue;
          const a = A * 3, c = C * 3, dx = p[c] - p[a], dy = p[c + 1] - p[a + 1], dz = p[c + 2] - p[a + 2], d2 = dx * dx + dy * dy + dz * dz;
          if (d2 <= len[i] * len[i]) continue;
          const d = Math.sqrt(d2), q = (d - len[i]) / d / w, qa = q * pin[A], qc = q * pin[C];
          p[a] += dx * qa; p[a + 1] += dy * qa; p[a + 2] += dz * qa; p[c] -= dx * qc; p[c + 1] -= dy * qc; p[c + 2] -= dz * qc;
        }
        if (this.ball) this.wrap(this.ball);
      }
      for (let i = 0; i < N; i++) if (pin[i]) for (let k = i * 3; k < i * 3 + 3; k++) { if (k % 3 === 1 && p[k] < 0.01) p[k] = 0.01; v[k] = clamp((p[k] - o[k]) / h, -30, 30); top = Math.max(top, Math.abs(v[k])); }
    }
    this.attr.needsUpdate = true; this.calm = top < 0.02 ? (this.calm ?? 0) + dt : 0; if (this.calm > 0.6) this.awake = false;
  }
  /** La palla se n'è andata: la rete torna a posto da sola. */
  release() { this.ball = null; }
}
