// Regia 3D: palla, calciatori, telecamera e animazione dell'azione.
import * as T from '../vendor/three.min.js';
import { Figure, LEG_LEN, basis } from './figure.js';
import { Keeper } from './keeper.js';
import { ARM, LEG, blend, idle, sample, yaw } from './motion.js';
import { Stadium } from './stadium.js';
import { BALL_R, G, GOAL_W, JUMP_AT, clamp, lerp } from './physics.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const RUNUP = 0.86;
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
    this.keeper = new Keeper({ kit: GK, skin: '#cf9877', hair: '#1c130e', number: 1, name: 'BASSI', scale: 1.05 });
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
    this.setup = setup; this.phase = 'aim'; this.t = 0; this.outcome = null; this.caught = this.scored = this.netted = false; this.stadium.goal.net.release();
    this.stadium.setTheme(theme); this.stadium.focus(setup.ball);
    this.ball.position.set(setup.ball.x, BALL_R + 0.012, setup.ball.z); this.vel.set(0, 0, 0);
    this.ball.rotation.set(0.4, 0.7, 0.2);
    const f = (this.fwd = V(-setup.ball.x, 0, -setup.ball.z).normalize()); this.right = V(-f.z, 0, f.x);
    this.wallFigs.forEach((w, i) => { w.group.visible = !!setup.wall && i < setup.wall.offsets.length; });
    this.follow = 0; this.plan = null; this.keeper.reset(this.swayX()); this.strike = null; this.frame(); this.animate(0);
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
    if (o.result === 'post' || o.result === 'bar' || o.viaPost) this.stadium.goal.net.knock(p, 5);
    this.spin.set(v.z, this.shot.bulge * 8, -v.x).multiplyScalar(this.shot.ground ? 1 / BALL_R : -3); this.netted = false;
    this.cb('impact');
  }

  /** Palla libera: aria, rete, rimbalzi e rotolamento. */
  loose(dt) {
    const b = this.ball.position, v = this.vel, w = this.spin, net = this.stadium.goal.net;
    if (this.caught) { b.lerp(this.keeper.ballPoint(V()), 1 - Math.exp(-dt * 40)); return; }
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n, q = V();
    for (let i = 0; i < n; i++) {
      v.y -= G * h; v.multiplyScalar(1 - 0.011 * v.length() * h);
      const hit = net.push(b, v, h, this.scored);
      if (hit > 1.5 && !this.netted) { this.netted = true; this.cb('net'); w.multiplyScalar(0.4); }
      b.addScaledVector(v, h);
      if (b.y <= BALL_R) {
        b.y = BALL_R; const roll = q.set(v.z, 0, -v.x).divideScalar(BALL_R);
        if (v.y < -0.45) { this.bounce(-v.y); v.y *= -0.6; v.x *= 0.88; v.z *= 0.88; w.lerp(roll, 0.6); } // rimbalzo sull'erba
        else { v.y = 0; const s = Math.hypot(v.x, v.z), k = s > 0 ? Math.max(0, s - (0.7 + 0.45 * s) * h) / s : 0; v.x *= k; v.z *= k; w.lerp(roll, 1 - Math.exp(-h * 25)); }
      }
      if (!this.scored && b.z < -6 && b.z > -7 && b.y < 1.1 && v.z < 0) { b.z = -6; v.z *= -0.35; }
      if (b.z < -10) v.multiplyScalar(0.96);
    }
    const s = w.length(); if (s > 0.01) this.ball.rotateOnWorldAxis(q.copy(w).divideScalar(s), s * dt);
  }

  bounce(speed) { if (speed > 1) this.cb('bounce', Math.min(1, speed / 7)); }

  // --- animazioni -----------------------------------------------------------
  animate(dt) {
    if (!this.setup) return; this.poseKicker(); if (this.setup.wall) this.poseWall();
    this.keeper.update({ t: this.t, x: this.plan ? this.plan.from.x : this.swayX(), plan: this.phase === 'aim' ? null : this.plan, shot: this.shot, outcome: this.outcome, time: this.time, ball: this.ball.position, caught: this.caught }, dt);
  }

  /** Clip registrata portata nel mondo: il collo del piede, all'impatto, tocca la palla. */
  kickPose(t) {
    const fig = this.kicker, k = LEG_LEN * fig.scale, face = Math.atan2(this.fwd.x, this.fwd.z), get = (u) => { const p = sample('kick', u); p[0] *= k; p[1] *= k; p[2] *= k; return p; };
    if (!this.strike) { const p = get(0.04), j = fig.fk(p); this.strike = V(j.ankle[0].x + p[LEG + 6] * 0.13, 0, j.ankle[0].z + p[LEG + 8] * 0.13 + BALL_R * 0.8); }
    const p = get(t + 0.04); p[0] -= this.strike.x; p[2] -= this.strike.z;
    // rincorsa in diagonale che si raddrizza prima dell'impatto
    yaw(p, face - 0.72 * (1 - ease((t + 0.8) / 0.72))); p[0] += this.setup.ball.x; p[2] += this.setup.ball.z;
    return p;
  }

  /** Attesa in piedi in un punto, rivolti verso un angolo. */
  stand(fig, x, z, a, time) { const p = idle(time), k = LEG_LEN * fig.scale; p[0] *= k; p[1] *= k; p[2] *= k; yaw(p, a); p[0] += x; p[2] += z; fig.plant(p, 0, true); return p; }

  poseKicker() {
    const fig = this.kicker, f = this.fwd, t = this.phase === 'aim' ? -RUNUP : this.t, face = Math.atan2(f.x, f.z); let p = this.kickPose(t);
    if (t < -RUNUP + 0.3) { const s = this.stand(fig, p[0], p[2], face - 0.72, this.time); fig.plant(p); p = blend(s, p, ease((t + RUNUP) / 0.24)); }
    const react = ease((t - 1.0) / 0.45);
    if (react > 0) {
      const goal = this.scored, u = t - 1.05, side = V(-f.z, 0, f.x), s = goal ? sample('jump', Math.min(1.25, u * 1.05 - 0.62)) : this.stand(fig, 0, 0, face, this.time), x = p[0], z = p[2];
      if (goal) { const k = LEG_LEN * fig.scale; s[1] *= k; yaw(s, face); }
      s[0] = x; s[2] = z; const j = fig.fk(s), w = ease((u - 0.05) / 0.3), pump = goal ? Math.sin(this.time * 9) * 0.05 : 0;
      for (let i = 0; i < 2; i++) {
        const sg = i ? -1 : 1, tgt = goal ? j.head.clone().addScaledVector(side, sg * (0.36 + pump * 0.4)).add(V(0, 0.36 + pump, 0)).addScaledVector(f, 0.05) : j.head.clone().addScaledVector(side, sg * 0.1).add(V(0, 0.08, 0)).addScaledVector(f, -0.02);
        fig.ik(s, ARM, i, tgt, side.clone().multiplyScalar(sg).add(V(0, goal ? -0.3 : 0.15, 0)).addScaledVector(f, goal ? -0.2 : 0.35), w);
        const h = V().fromArray(s, ARM + i * 9 + 3); if (!goal) h.addScaledVector(side, -sg * 0.6).normalize(); h.toArray(s, ARM + i * 9 + 6);
      }
      p = blend(p, s, react);
    }
    fig.plant(p); fig.apply(p);
  }

  poseWall() {
    const w = this.setup.wall, back = V(-w.f.x, 0, -w.f.z), a0 = Math.atan2(back.x, back.z), t = this.phase === 'aim' ? -9 : this.t, h = w.height(t);
    w.offsets.forEach((o, i) => {
      const fig = this.wallFigs[i], lag = Math.sin(i * 2.7) * 0.025, x = w.center.x + w.right.x * o, z = w.center.z + w.right.z * o, a = a0 + Math.sin(i * 3.3) * 0.13;
      let p = this.stand(fig, x, z, a, this.time * 0.9 + i * 2.37), lift = 0;
      const tt = t + lag, on = w.jump > 0 ? ease((tt + 0.34) / 0.16) * (1 - ease((tt - JUMP_AT - w.air - 0.55) / 0.4)) : 0;
      if (on > 0) {
        // clip del salto: carico, volo sincronizzato con la fisica, atterraggio ammortizzato
        const end = JUMP_AT + w.air, m = tt < JUMP_AT ? lerp(-0.62, -0.12, clamp((tt + 0.34) / (JUMP_AT + 0.34), 0, 1)) : tt < end ? lerp(-0.12, 0.35, (tt - JUMP_AT) / w.air) : 0.35 + (tt - end);
        const q = sample('jump', m); q[1] *= LEG_LEN * fig.scale; yaw(q, a); q[0] = x; q[2] = z; lift = h; fig.plant(q, lift, true); p = blend(p, q, on);
      }
      const eye = V().fromArray(p, 0).setY(1.7).sub(this.ball.position).negate().normalize(); if (eye.dot(back) > 0.2) { const h = new T.Quaternion().fromArray(p, 11).slerp(basis(V(Math.sin(i * 5 + this.time * 0.7) * 0.05, 1, 0), eye.setY(Math.max(-0.25, eye.y))), 0.8); h.toArray(p, 11); }
      // mani a protezione, spalle appena chiuse
      const j = fig.fk(p), f = V(Math.sin(a), 0, Math.cos(a)), r = V(-f.z, 0, f.x);
      for (let k = 0; k < 2; k++) { const s = k ? -1 : 1; fig.ik(p, ARM, k, j.pelvis.clone().addScaledVector(r, s * 0.05).addScaledVector(f, 0.19 + k * 0.03).add(V(0, -0.035 + k * 0.02, 0)), r.clone().multiplyScalar(s).addScaledVector(f, -0.45)); V(0, -0.9, 0).addScaledVector(r, -s * 0.45).addScaledVector(f, 0.05).normalize().toArray(p, ARM + k * 9 + 6); }
      fig.apply(p);
    });
  }
}
