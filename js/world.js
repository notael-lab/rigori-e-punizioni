// Regia 3D: palla, calciatori, telecamera e animazione dell'azione.
import * as T from '../vendor/three.min.js';
import { Figure } from './figure.js';
import { Stadium } from './stadium.js';
import { BALL_R, G, GOAL_W, KEEPER_Z, clamp, lerp, keeperPose } from './physics.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const RUNUP = 0.62;
const UP = V(0, 1, 0);

const HOME = { shirt: '#b0101e', trim: '#f4f1ea', shorts: '#f1efe9', socks: '#b0101e', number: '#ffffff', boots: '#0d0e11' };
const AWAY = { shirt: '#eef0f2', stripes: '#16233f', trim: '#16233f', shorts: '#16233f', socks: '#16233f', number: '#d9a514', boots: '#c6f135' };
const GK = { shirt: '#e9c40f', trim: '#15171b', shorts: '#15171b', socks: '#e9c40f', number: '#15171b', boots: '#f04e23', gloves: '#f4f6f7' };
const SKINS = ['#c98f6f', '#6b4128', '#d8a585', '#a87150', '#b98262'];
const HAIR = ['#17110e', '#0c0a09', '#4a3220', '#2a1c13', '#6e5233'];
const NAMES = ['MARINI', 'CONTI', 'RIVA', 'FERRI', 'GALLO'];

/** Pallone: icosaedro troncato con cuciture in rilievo. */
function ballMaps() {
  const W = 1024, H = 512, p = (1 + Math.sqrt(5)) / 2, pent = [], hex = [];
  const nrm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  for (const a of [-1, 1]) for (const b of [-p, p]) pent.push(nrm([0, a, b]), nrm([a, b, 0]), nrm([b, 0, a]));
  const i = 1 / p;
  for (const a of [-1, 1]) for (const b of [-1, 1]) { for (const c of [-1, 1]) hex.push(nrm([a, b, c])); hex.push(nrm([0, a * i, b * p]), nrm([a * i, b * p, 0]), nrm([a * p, 0, b * i])); }
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
  const [c, g] = mk(), [d, h] = mk(), A = g.createImageData(W, H), B = h.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const th = (y / H) * Math.PI, ph = (x / W) * Math.PI * 2, s = Math.sin(th), v = [-Math.cos(ph) * s, Math.cos(th), Math.sin(ph) * s];
    let m1 = -1, m2 = -1, k1 = 0;
    const test = (q, kind, w) => { const e = v[0] * q[0] + v[1] * q[1] + v[2] * q[2] - w; if (e > m1) { m2 = m1; m1 = e; k1 = kind; } else if (e > m2) m2 = e; };
    for (const q of pent) test(q, 1, 0.0); for (const q of hex) test(q, 0, 0.018);
    const seam = clamp((m1 - m2) / 0.014, 0, 1), o = (y * W + x) * 4;
    const grit = Math.sin(x * 1.7) * Math.sin(y * 1.9) * 3, base = k1 ? 22 : 240, f = 0.45 + 0.55 * seam;
    A.data.set([base * f + grit, base * f + grit, (base + (k1 ? 3 : -4)) * f + grit, 255], o);
    const bb = 60 + 180 * Math.sqrt(clamp((m1 - m2) / 0.05, 0, 1)) + grit; B.data.set([bb, bb, bb, 255], o);
  }
  g.putImageData(A, 0, 0); h.putImageData(B, 0, 0);
  const t = new T.CanvasTexture(c), u = new T.CanvasTexture(d); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return [t, u];
}

export class World {
  constructor(canvas) {
    const quality = Math.min(screen.width, screen.height) > 700 && (navigator.hardwareConcurrency ?? 4) >= 6;
    const r = (this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    this.maxDpr = Math.min(devicePixelRatio || 1, 2); this.dpr = this.maxDpr;
    r.setPixelRatio(this.dpr);
    r.toneMapping = T.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(40, 1, 0.1, 400);
    this.stadium = new Stadium(r, this.scene, quality);
    const [map, bump] = ballMaps();
    this.ball = new T.Mesh(new T.SphereGeometry(BALL_R, 48, 32), new T.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 1.5, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.35 }));
    this.ball.castShadow = this.ball.receiveShadow = true; this.scene.add(this.ball);
    this.keeper = new Figure({ kit: GK, skin: '#cf9877', hair: '#1c130e', number: 1, name: 'BASSI', keeper: true, scale: 1.05 });
    this.kicker = new Figure({ kit: HOME, skin: '#c48a69', hair: '#1a120d', number: 10, name: 'MARINI', scale: 0.99 });
    this.wallFigs = SKINS.map((skin, i) => new Figure({ kit: AWAY, skin, hair: HAIR[i], number: [4, 8, 5, 9, 6][i], name: NAMES[i], scale: 0.98 + (i % 3) * 0.02 }));
    this.scene.add(this.keeper.group, this.kicker.group, ...this.wallFigs.map((f) => f.group));
    this.time = 0; this.phase = 'idle'; this.shake = 0; this.cam = { p: V(), look: V(), fov: 40 }; this.vel = V(); this.spin = V();
    addEventListener('resize', () => this.resize()); this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; if (this.setup) this.frame();
  }

  place(setup, theme) {
    this.setup = setup; this.phase = 'aim'; this.t = 0; this.outcome = null; this.caught = false;
    this.stadium.setTheme(theme); this.stadium.focus(setup.ball);
    this.ball.position.set(setup.ball.x, BALL_R + 0.012, setup.ball.z); this.vel.set(0, 0, 0);
    this.ball.rotation.set(0.4, 0.7, 0.2);
    const f = (this.fwd = V(-setup.ball.x, 0, -setup.ball.z).normalize()); this.right = V(-f.z, 0, f.x);
    this.wallFigs.forEach((w, i) => { w.group.visible = !!setup.wall && i < setup.wall.offsets.length; });
    this.follow = 0; this.keeperX = setup.keeperX; this.frame(); this.animate(0);
  }

  /** Telecamera dietro la palla: porta larga quasi quanto lo schermo, palla in basso. */
  frame() {
    const { ball, kind } = this.setup, pen = kind === 'penalty', asp = this.camera.aspect;
    const back = pen ? 5.4 : 6.4, h = pen ? 1.75 : 2.7;
    const p = V(ball.x, h, ball.z).addScaledVector(this.fwd, -back).addScaledVector(this.right, 0.25);
    const look = V(ball.x * 0.06, 0, 0), dir = look.clone().sub(p).setY(0).normalize(), rt = V(-dir.z, 0, dir.x);
    const proj = (q) => { const d = q.clone().sub(p); const z = d.dot(dir); return [d.dot(rt) / z, d.y / z]; };
    const wide = Math.max(...[-1, 1].map((s) => Math.abs(proj(V((s * GOAL_W) / 2, 1, 0))[0])));
    const yb = proj(V(ball.x, 0, ball.z))[1], yt = proj(V(0, 2.44, 0))[1];
    // tangente del mezzo campo visivo verticale: vince il vincolo più stretto fra larghezza e altezza
    const tan = Math.max(wide / (pen ? 0.84 : 0.8) / asp, (yt - yb) / 1.02);
    const pitch = Math.atan(yb) + Math.atan(tan * 0.56);
    this.cam.p.copy(p); this.cam.fov = (Math.atan(tan) * 360) / Math.PI;
    this.cam.look.copy(p).addScaledVector(dir, 10).setY(p.y + 10 * Math.tan(pitch));
    this.applyCamera();
  }

  applyCamera() {
    const c = this.camera, k = this.follow, p = this.cam.p;
    c.position.copy(p);
    const look = this.cam.look.clone();
    let zoom = 1;
    if (k > 0) {
      // supera il tiratore sulla destra e segue la palla, fermandosi prima della barriera
      const d = Math.hypot(this.setup.ball.x, this.setup.ball.z), back = this.setup.kind === 'penalty' ? 5.4 : 6.4;
      const go = k * Math.min(d * 0.55, this.setup.wall ? 7.6 : 99), side = Math.sin(Math.min(1, k * 1.25) * Math.PI / 2) * 0.95;
      for (const q of [c.position, look]) q.addScaledVector(this.fwd, go).addScaledVector(this.right, side);
      zoom = lerp(1, ((d + back) / (d + back - go)) * 0.9, k);
      const at = V(clamp(this.ball.position.x, -4, 4), clamp(this.ball.position.y, 0.9, 2.6), -0.5).lerp(V(0, 1.3, 0), 0.45);
      const far = at.sub(c.position).normalize(), near = look.clone().sub(c.position).normalize(); look.copy(c.position).add(near.lerp(far, k * 0.75));
    }
    if (this.shake > 0.001) { c.position.x += Math.sin(this.time * 71) * this.shake * 0.05; c.position.y += Math.sin(this.time * 93) * this.shake * 0.05; }
    c.fov = (Math.atan(Math.tan((this.cam.fov * Math.PI) / 360) * zoom) * 360) / Math.PI; c.updateProjectionMatrix(); c.lookAt(look); c.updateMatrixWorld();
  }

  /** Punto dello schermo -> punto sul piano della porta. */
  goalPoint(x, y) {
    const r = new T.Raycaster(); r.setFromCamera(new T.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.camera);
    const o = r.ray.origin, d = r.ray.direction, k = -o.z / d.z;
    return { x: o.x + d.x * k, y: Math.max(BALL_R, o.y + d.y * k) };
  }
  toScreen(p) { const v = V(p.x, p.y, p.z ?? 0).project(this.camera); return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }; }
  swayX() { return this.setup.keeperX + Math.sin(this.time * (1.5 + this.setup.d)) * this.setup.sway; }

  kick(shot, outcome, plan, cb) {
    Object.assign(this, { shot, outcome, plan, cb, phase: 'runup', t: -RUNUP });
    this.keeperX = plan.from.x;
  }

  update(dt) {
    this.time += dt;
    if (this.phase === 'runup' || this.phase === 'flight' || this.phase === 'after') {
      this.t += dt;
      if (this.phase === 'runup' && this.t >= 0) { this.phase = 'flight'; this.cb('kick'); }
      if (this.phase === 'flight') {
        if (this.t >= this.outcome.t) this.impact(); else this.setBall(this.shot.pos(this.t), dt);
      } else if (this.phase === 'after') this.loose(dt);
      if (this.t > 0) this.follow = ease(this.t / (this.shot.T * 1.25));
    }
    this.shake *= Math.exp(-dt * 7);
    this.animate(dt); this.stadium.update(dt, this.time); if (this.setup) this.applyCamera();
    this.renderer.render(this.scene, this.camera); this.adapt(dt);
  }

  /** Riduce la risoluzione se il dispositivo non regge. */
  adapt(dt) {
    if (dt <= 0 || document.hidden) return;
    this.avg = lerp(this.avg ?? 0.016, dt, 0.03); this.cool = (this.cool ?? 3) - dt;
    if (this.cool < 0 && this.avg > 0.026 && this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.25); this.cool = 2; this.resize(); }
  }

  setBall(p, dt) {
    const b = this.ball, dx = p.x - b.position.x, dz = p.z - b.position.z, d = Math.hypot(dx, dz);
    if (d > 1e-5) b.rotateOnWorldAxis(V(dz / d, 0, -dx / d), (d / BALL_R) * (this.shot.ground ? 1 : -0.35));
    if (Math.abs(this.shot.bulge) > 0.3) b.rotateOnWorldAxis(UP, Math.sign(this.shot.bulge) * dt * 38);
    b.position.set(p.x, Math.max(BALL_R, p.y), p.z);
  }

  impact() {
    const o = this.outcome, v = this.shot.vel(o.t), p = o.point;
    this.setBall(p, 0.016); this.vel.set(v.x, v.y, v.z); this.phase = 'after'; this.scored = o.result === 'goal';
    if (o.result === 'wall') { const w = this.setup.wall; this.vel.reflect(V(w.f.x, 0, w.f.z)).multiplyScalar(0.32); this.vel.x += (Math.random() - 0.5) * 4; this.vel.y = 2 + Math.random() * 2; }
    if (o.result === 'save') {
      if (o.caught) this.caught = true;
      else { const side = Math.sign(p.x - this.plan.from.x) || 1; this.vel.set(side * (3 + Math.random() * 3), 1.5 + Math.random() * 2.5, 2.5 + Math.random() * 3); }
      this.shake = 0.5;
    }
    if (o.result === 'post') { this.vel.x *= -0.5; this.vel.z *= -0.42; this.shake = 0.9; }
    if (o.result === 'bar') { this.vel.y = 3.5 * Math.sign(p.y - 2.5 || 1); this.vel.z *= -0.4; this.shake = 0.9; }
    if (o.result === 'goal') { this.stadium.cheer = 1.7; if (o.viaPost) this.vel.x *= -0.35; }
    this.cb('impact');
  }

  loose(dt) {
    const b = this.ball.position, v = this.vel;
    if (this.caught) { const h = this.keeper.side; b.copy(h[0].hand.position).lerp(h[1].hand.position, 0.5); b.y = Math.max(BALL_R, b.y); return; }
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++) {
      v.y -= G * h; b.addScaledVector(v, h);
      if (b.y < BALL_R) { b.y = BALL_R; v.y = Math.abs(v.y) > 0.6 ? -v.y * 0.5 : 0; v.x *= 0.86; v.z *= 0.86; }
      if (b.y < BALL_R + 0.01) { const f = Math.exp(-h * 0.9); v.x *= f; v.z *= f; }
      if (this.scored) {
        const W = GOAL_W / 2 - 0.05;
        if (b.z < -1.72) { if (!this.netted) { this.netted = true; this.stadium.goal.impact(b, Math.min(0.75, Math.abs(v.z) * 0.032)); this.cb('net'); } b.z = Math.max(b.z, -2.05); v.z = Math.abs(v.z) * 0.07; v.x *= 0.25; v.y *= 0.3; }
        if (Math.abs(b.x) > W && b.z < -0.1) { b.x = Math.sign(b.x) * W; v.x *= -0.15; v.z *= 0.5; }
        if (b.y > 2.36) { b.y = 2.36; v.y = -Math.abs(v.y) * 0.2; }
        if (b.z > -0.25 && v.z > 0) v.z = 0;
      } else {
        this.netted = false;
        if (b.z < -6 && b.z > -7 && b.y < 1.1) { b.z = -6; v.z = Math.abs(v.z) * 0.35; }
        if (b.z < -10) { v.multiplyScalar(0.9); }
      }
    }
    if (!this.scored || !this.netted) { const d = v.length() * dt; if (d > 1e-4) this.ball.rotateOnWorldAxis(V(v.z, 0, -v.x).normalize(), d / BALL_R); }
    if (this.phase !== 'after') this.netted = false;
  }

  // --- animazioni -----------------------------------------------------------
  animate() { if (!this.setup) return; this.poseKicker(); this.poseKeeper(); if (this.setup.wall) this.poseWall(); }

  poseKicker() {
    const { ball } = this.setup, f = this.fwd, r = this.right, B = V(ball.x, 0, ball.z), T0 = this.time;
    const at = (a, b, y) => B.clone().addScaledVector(r, a).addScaledVector(f, b).setY(y);
    const active = this.phase !== 'aim', t = active ? this.t : -RUNUP;
    const start = this.setup.kind === 'penalty' ? [-1.35, -2.3] : [-1.5, -2.5], plant = [-0.3, -0.1];
    const u = clamp((t + RUNUP) / RUNUP, 0, 1), go = u * (1.55 - 0.55 * u);
    const a = lerp(start[0], plant[0], go), b = lerp(start[1], plant[1], go) + (t > 0 ? ease(t / 0.8) * 0.55 : 0);
    const dir = f.clone().lerp(r, 0.38 * (1 - ease((t + 0.2) / 0.35))).normalize(), side = V(-dir.z, 0, dir.x);
    if (!active) {
      const br = Math.sin(T0 * 1.7) * 0.006, hip = at(a, b, 0.935 + br * 0.5), sh = Math.sin(T0 * 0.6) * 0.015;
      hip.addScaledVector(side, sh);
      this.kicker.pose({
        hip, up: V(sh * -0.6, 1, 0).addScaledVector(dir, 0.05), face: dir, look: dir.clone().setY(-0.12 + Math.sin(T0 * 0.4) * 0.06),
        feet: [at(a, b, 0.085).addScaledVector(side, 0.17).addScaledVector(dir, -0.1), at(a, b, 0.085).addScaledVector(side, -0.17)],
        hands: [1, -1].map((s) => hip.clone().addScaledVector(side, s * 0.225).addScaledVector(dir, 0.0).setY(1.02 + br)),
        elbow: [1, -1].map((s) => side.clone().multiplyScalar(s).addScaledVector(dir, -0.45)),
        toe: [dir.clone().addScaledVector(side, 0.3), dir.clone().addScaledVector(side, -0.25)],
      });
      return;
    }
    const strike = -0.17;
    if (t < strike) {
      // corsa: due passi e mezzo
      const ph = ((t + RUNUP) / (RUNUP + strike)) * Math.PI * 2.5, hip = at(a, b, 0.9 + 0.025 * Math.abs(Math.sin(ph)));
      const leg = (o) => { const c = Math.cos(ph + o), s = Math.sin(ph + o); return hip.clone().addScaledVector(dir, 0.05 - c * 0.38).addScaledVector(side, o ? 0.07 : -0.07).setY(0.085 + Math.max(0, s) * 0.34 + Math.max(0, c) * 0.06); };
      const arm = (s, k) => hip.clone().addScaledVector(side, s * 0.27).addScaledVector(dir, 0.1 + k * 0.3).setY(1.14 + Math.max(0, k) * 0.16);
      this.kicker.pose({ hip, up: V(0, 1, 0).addScaledVector(dir, 0.18), face: dir, look: dir.clone().setY(-0.3), feet: [leg(Math.PI), leg(0)], hands: [arm(1, -Math.cos(ph)), arm(-1, Math.cos(ph))], toe: dir.clone().setY(-0.1) });
      return;
    }
    // piede d'appoggio accanto alla palla e frustata del destro
    const plantF = at(-0.27, 0.02, 0.085), k = clamp((t - strike) / -strike, 0, 1), post = clamp(t / 0.32, 0, 1), rest = ease((t - 0.4) / 0.5);
    const hip = at(a * 0.55, lerp(b, 0.05, 0.6 * k), 0.87).addScaledVector(f, post * 0.18);
    const back = at(0.12, -0.78, 0.52), contact = at(0.03, -0.17, 0.13), high = at(-0.12, 0.95, 0.88), land = at(0.12, 0.72, 0.085);
    const foot = t < 0 ? back.clone().lerp(contact, k * k).setY(lerp(back.y, contact.y, Math.sin((k * Math.PI) / 2))) : contact.clone().lerp(high, ease(post)).lerp(land, rest);
    const sup = plantF.clone().lerp(at(-0.25, 0.42, 0.085), rest); hip.lerp(at(-0.06, 0.55, 0.92), rest);
    const joy = this.scored && t > this.outcome.t ? ease((t - this.outcome.t) / 0.35) : 0;
    const lean = lerp(lerp(-0.14, 0.16, k), 0.05, rest), up = V(0, 1, 0).addScaledVector(f, lean).addScaledVector(r, -0.2 * (1 - rest));
    const hl = hip.clone().addScaledVector(r, -0.55 + 0.2 * post).addScaledVector(f, 0.28 - post * 0.3).setY(1.42 - post * 0.15), hr = hip.clone().addScaledVector(r, 0.45).addScaledVector(f, -0.42 * k + 0.1).setY(1.2);
    hl.lerp(hip.clone().addScaledVector(r, -0.28).setY(0.98), rest); hr.lerp(hip.clone().addScaledVector(r, 0.28).setY(0.98), rest);
    if (joy) { const w = Math.sin(this.time * 9) * 0.04; hl.lerp(hip.clone().addScaledVector(r, -0.42).setY(2.02 + w), joy); hr.lerp(hip.clone().addScaledVector(r, 0.42).setY(2.02 - w), joy); hip.y += joy * Math.abs(Math.sin(this.time * 8)) * 0.07; }
    this.kicker.pose({
      hip, up, face: f.clone().addScaledVector(r, lerp(0.35, -0.3, post) * (1 - rest)).normalize(), hipFace: f, look: f.clone().setY(t < 0.08 ? -0.45 : 0.05), feet: [foot, sup], hands: [hr, hl],
      knee: f, toe: [t < 0.45 ? f.clone().setY(-0.75 + post * 0.95 + rest * 0.2).normalize() : f, f], elbow: joy ? r.clone().multiplyScalar(0.01).add(V(0, -1, 0)).addScaledVector(f, -0.2) : undefined,
    });
  }

  poseKeeper() {
    const f = V(this.setup.ball.x * 0.3, 0, this.setup.ball.z).normalize(), z = KEEPER_Z, live = this.phase === 'flight' || this.phase === 'after';
    const bounce = Math.abs(Math.sin(this.time * 3.4)) * 0.03;
    if (this.phase === 'aim') { const x = this.swayX(); this.keeperV = x - this.keeperX; this.keeperX = x; }
    const x = this.keeperX, bob = live ? 0 : bounce;
    const ready = {
      hip: V(x, 0.84 + bob, z - 0.06), up: V(0, 1, 0.34), feet: [V(x - 0.3, 0.085 + bob * 0.6, z), V(x + 0.3, 0.085 + bob * 0.6, z)], hands: [V(x - 0.42, 1.02 + bob, z + 0.42), V(x + 0.42, 1.02 + bob, z + 0.42)],
    };
    let P = ready, k = 0, knees = [V(-0.45, 0, 1), V(0.45, 0, 1)], look = f.clone().setY(-0.05), toe = [V(-0.35, 0, 1), V(0.35, 0, 1)];
    if (live) {
      const stop = this.plan.delay + 9, q = this.plan.pose(Math.min(this.t, this.phase === 'after' ? this.shot.T + 0.12 : stop));
      const fall = this.phase === 'after' ? Math.max(0, this.t - this.shot.T - 0.1) : 0, drop = 0.5 * G * fall * fall;
      const from = this.plan.from; k = ease(Math.hypot(q.hand.x - from.x, q.hand.y - from.y) / 0.75);
      const lean = q.lean, s = Math.sign(lean) || 1, lying = Math.abs(lean) > 0.75;
      let hand = V(q.hand.x, Math.max(0.12, q.hand.y - drop), z + 0.12), hip = V(q.hip.x, Math.max(lying ? 0.17 : 0.8, q.hip.y - drop), z);
      const along = V(Math.sin(lean), Math.cos(lean), 0); if (fall > 0 && lying) { along.set(s * 0.98, 0.1 + Math.max(0, hip.y - 0.17), 0).normalize(); }
      const across = V(Math.cos(lean), -Math.sin(lean), 0), foot = hip.clone().addScaledVector(along, -0.84);
      const trail = foot.clone().addScaledVector(across, -0.0), lead = hip.clone().addScaledVector(along, -0.42).addScaledVector(across, s * 0.2).add(V(0, 0, 0.16));
      if (Math.abs(lean) < 0.35) { lead.copy(foot).add(V(s * 0.16, 0, 0)); trail.add(V(-s * 0.16, 0, 0)); }
      for (const p of [trail, lead]) p.y = Math.max(0.09, p.y);
      const h2 = hand.clone().addScaledVector(across, -s * 0.17).addScaledVector(along, -0.05); h2.y = Math.max(0.1, h2.y);
      P = { hip, up: along, feet: s > 0 ? [trail, lead] : [lead, trail], hands: s > 0 ? [h2, hand] : [hand, h2] };
      if (Math.abs(q.hand.x - from.x) < 0.5) P.hands = [hand.clone().add(V(-0.11, 0, 0.18)), hand.clone().add(V(0.11, 0, 0.18))];
      const mix = (a, b) => a.map((v, i) => v.clone().lerp(b[i], k));
      P = { hip: ready.hip.clone().lerp(P.hip, k), up: ready.up.clone().lerp(P.up, k).normalize(), feet: mix(ready.feet, P.feet), hands: mix(ready.hands, P.hands) };
      const kv = V(-s * 0.15 * k, 0, 1); knees = knees.map((v) => v.clone().lerp(kv, k));
      toe = toe.map((v, i) => v.clone().lerp(V(0, -0.75, 0.6).addScaledVector(along, lying ? -0.6 : 0), k));
      look = this.ball.position.clone().sub(P.hip).addScaledVector(P.up, -0.7).normalize(); if (look.z < 0.25) look.z = 0.25; look.normalize();
    }
    this.keeper.pose({ ...P, face: f, look, knee: knees, toe, elbow: [V(-1, -0.6, -0.1), V(1, -0.6, -0.1)] });
  }

  poseWall() {
    const w = this.setup.wall, back = V(-w.f.x, 0, -w.f.z), side = V(back.z, 0, -back.x), live = this.phase === 'flight' || this.phase === 'after';
    const h = live ? w.height(this.t) : 0, crouch = this.phase === 'runup' ? ease((this.t + 0.3) / 0.3) * (w.jump > 0 ? 0.09 : 0.03) : 0;
    w.offsets.forEach((o, i) => {
      const fig = this.wallFigs[i], c = V(w.center.x + w.right.x * o, 0, w.center.z + w.right.z * o), br = Math.sin(this.time * 1.6 + i * 1.9) * 0.008;
      const lift = h * (0.9 + 0.1 * Math.sin(i * 2.1)), tuck = Math.min(1, lift * 4);
      const hip = c.clone().setY(0.93 * fig.scale - crouch + lift + br).addScaledVector(back, -0.03 - crouch * 0.4);
      const turn = back.clone().addScaledVector(side, Math.sin(i * 3.3) * 0.12).normalize();
      fig.pose({
        hip, up: V(0, 1, 0).addScaledVector(back, 0.05 + crouch * 1.6), face: turn, look: turn.clone().setY(-0.08 - tuck * 0.15).addScaledVector(side, Math.sin(this.time * 0.5 + i * 2) * 0.12),
        feet: [-1, 1].map((s) => c.clone().addScaledVector(side, s * (0.12 - tuck * 0.03)).addScaledVector(back, -tuck * (0.1 + (s > 0 ? 0.08 : 0))).setY(0.085 + lift * 0.98)),
        hands: [-1, 1].map((s) => hip.clone().addScaledVector(side, s * 0.045).addScaledVector(back, 0.2 + (s > 0 ? 0.035 : 0)).setY(hip.y - 0.06)),
        elbow: [-1, 1].map((s) => side.clone().multiplyScalar(s * 0.9).addScaledVector(back, -0.35)), toe: tuck > 0.1 ? turn.clone().setY(-0.8 * tuck) : turn,
      });
    });
  }
}
