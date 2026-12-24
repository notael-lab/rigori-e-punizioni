// Portiere: passi sulla linea, tuffo con spinta, caduta con corpo fisico.
import * as T from '../vendor/three.min.js';
import { Figure, basis } from './figure.js';
import { ARM, LEG, blend, idle, newPose } from './motion.js';
import { BALL_R, G, KEEPER_Z, clamp, lerp } from './physics.js';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const setQ = (p, o, up, fwd) => basis(up, fwd).toArray(p, o);
const setD = (p, o, v) => v.normalize().toArray(p, o);

export class Keeper extends Figure {
  constructor(o) { super({ ...o, keeper: true }); this.pose = newPose(); this.prev = newPose(); this.reset(0); }

  reset(x) {
    this.feet = [-1, 1].map((s) => ({ s, x: x + s * 0.29, from: 0, to: 0, t: 1, y: 0 }));
    this.x = x; this.rag = null; this.fresh = true; this.lying = 0;
  }

  /** Posizione d'attesa: il corpo si sposta spingendo su passi veri, non scivola. */
  ready(x, time, dt, t) {
    const hop = t === null ? 0 : ease((t + 0.24) / 0.1) * (1 - ease((t + 0.1) / 0.09)), load = t === null ? 0 : ease((t + 0.12) / 0.14), wide = 0.29 + load * 0.06 + hop * 0.03;
    for (const f of this.feet) {
      const want = x + f.s * wide;
      if (f.t >= 1 && Math.abs(want - f.x) > 0.1 && this.feet.every((o) => o.t >= 1)) { f.from = f.x; f.to = want + Math.sign(want - f.x) * 0.05; f.t = 0; }
      if (f.t < 1) { f.t = Math.min(1, f.t + dt / 0.17); f.x = lerp(f.from, f.to, ease(f.t)); f.y = Math.sin(f.t * Math.PI) * 0.055; }
      if (hop > 0) f.x = lerp(f.x, want, 0.35);
    }
    const mid = (this.feet[0].x + this.feet[1].x) / 2; this.x = lerp(this.x, mid * 0.5 + x * 0.5, 1 - Math.exp(-dt * 12) || 1);
    const p = idle(time, newPose()), br = Math.sin(time * 5.6), tilt = clamp((mid - this.x) * 1.2, -0.15, 0.15);
    p[0] = this.x; p[1] = (0.83 + br * 0.012 - load * 0.09 + hop * 0.07) * this.scale; p[2] = KEEPER_Z - 0.1;
    setQ(p, 3, V(tilt * 0.5, 1, 0.3 + load * 0.08), V(0, 0, 1)); setQ(p, 7, V(tilt, 1, 0.52 + load * 0.12), V(tilt, 0, 1)); setQ(p, 11, V(0, 1, 0.12), V(-this.x * 0.05, -0.12, 1));
    this.fk(p);
    this.feet.forEach((f, i) => { this.ik(p, LEG, i, V(f.x, 0.078 + f.y + hop * 0.07, KEEPER_Z + (i ? 0.02 : -0.03)), V(f.s * 0.5, 0, 1)); setD(p, LEG + i * 9 + 6, V(f.s * 0.42, -0.1 - f.y * 4 - hop * 0.6, 1)); });
    for (const [i, s] of [[0, -1], [1, 1]]) {
      const w = Math.sin(time * 5.6 + i * 0.7) * 0.012;
      this.ik(p, ARM, i, V(this.x + s * (0.4 + load * 0.06), 0.98 + w - load * 0.04 + hop * 0.06, KEEPER_Z + 0.36), V(s, -0.75, -0.35)); setD(p, ARM + i * 9 + 6, V(s * 0.12, 0.25, 1));
    }
    return p;
  }

  /** Tuffo guidato dal piano fisico: le mani coincidono con quelle usate per decidere la parata. */
  dive(plan, t, time, dt, ball) {
    const q = plan.pose(t), from = plan.from, dx = plan.aim.x - from.x, s = Math.sign(dx) || 1, near = s > 0 ? 1 : 0, far = 1 - near;
    const done = clamp(Math.hypot(q.hand.x - from.x, q.hand.y - from.y) / (Math.hypot(dx, plan.aim.y - from.y) || 1), 0, 1), wide = clamp(Math.abs(dx) / 1.1, 0, 1), k = ease(done * 1.7);
    const p = this.ready(from.x, time, 0.0001, 0), lean = q.lean, late = lean * ease(done * 1.25), dip = Math.sin(clamp(done * 2.4, 0, 1) * Math.PI) * 0.1 * wide;
    p[0] = lerp(p[0], q.hip.x, k); p[1] = Math.max(0.24, lerp(p[1], q.hip.y, ease(done * 1.25)) - dip); p[2] = lerp(p[2], KEEPER_Z, k);
    const lead = Math.min(1.62, Math.abs(lean) * 1.12) * s;
    setQ(p, 3, V(Math.sin(late * 0.94), Math.cos(late * 0.94), 0.3 * (1 - k)), V(s * 0.25 * k * wide, 0, 1)); setQ(p, 7, V(Math.sin(lead), Math.cos(lead), 0.5 * (1 - k)), V(-s * 0.12 * k * wide, 0, 1));
    const look = ball.clone().sub(V(q.hand.x - Math.sin(lean) * 0.5, q.hand.y - Math.cos(lean) * 0.5, KEEPER_Z)); look.z = Math.max(0.5, look.z); setQ(p, 11, V(Math.sin(lead * 0.62), Math.cos(lead * 0.62), 0.1), look.normalize());
    this.fk(p);
    const up = V(Math.sin(lean), Math.cos(lean), 0), out = V(Math.cos(lean), -Math.sin(lean), 0).multiplyScalar(s), leg = (i, th, ca, w) => { for (const [o, v] of [[0, th], [3, ca]]) setD(p, LEG + i * 9 + o, V().fromArray(p, LEG + i * 9 + o).lerp(v.normalize(), w)); };
    // gamba vicina: passo laterale, spinta finché regge, poi si distende
    const st = this.feet[near], px = st.x + s * 0.3 * ease(done * 4) * wide, foot = V(px, 0.08 + Math.sin(clamp(done * 4, 0, 1) * Math.PI) * 0.05 * wide, KEEPER_Z), stretch = this.j.hip[near].distanceTo(foot) / (0.88 * this.scale);
    this.ik(p, LEG, near, foot, V(s * 0.6, 0, 1)); setD(p, LEG + near * 9 + 6, V(s * 0.75, -0.25 - 1.3 * k * wide, 0.7));
    leg(near, up.clone().multiplyScalar(-1).add(V(0, 0, 0.12)), up.clone().multiplyScalar(-1).add(V(0, 0, -0.42)), ease((stretch - 0.97) / 0.22) * wide);
    // gamba lontana: il ginocchio sale e trascina il bacino
    const drive = Math.sin(clamp(done * 1.25, 0, 1) * Math.PI * 0.8) * wide;
    if (wide > 0.3) { leg(far, up.clone().multiplyScalar(-0.72).addScaledVector(out, -0.12).add(V(0, 0, 0.25 + 0.75 * drive)), up.clone().multiplyScalar(-0.85).addScaledVector(out, -0.18).add(V(0, 0, -0.55 - 0.35 * drive)), ease(done * 2.6)); setD(p, LEG + far * 9 + 6, V(s * 0.2, -0.75, 0.55)); }
    else this.ik(p, LEG, far, V(this.feet[far].x, 0.08 + Math.max(0, p[1] - 0.95), KEEPER_Z), V(-s * 0.5, 0, 1));
    this.mix(p, dt, 34); this.hands(this.pose, q.hand, up, s, k, wide, near);
  }

  hands(p, hand, up, s, k, wide, near) {
    this.fk(p); const c = V(hand.x, hand.y, KEEPER_Z + 0.1), side = V(up.y, -up.x, 0);
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1, tgt = c.clone().addScaledVector(side, sg * 0.1).addScaledVector(up, i === near ? -0.04 : -0.1).add(V(0, 0, 0.02)), w = ease(k * 1.4), base = this.j.wrist[i].clone();
      this.ik(p, ARM, i, base.lerp(tgt, w), V(sg * 0.8, -0.3, -0.5).addScaledVector(up, -0.3)); setD(p, ARM + i * 9 + 6, up.clone().multiplyScalar(0.9).add(V(-sg * 0.12, 0, 0.35)).lerp(V(sg * 0.12, 0.25, 1), 1 - w));
      this.thumb[i].copy(side).multiplyScalar(-sg).add(V(0, 0, 0.1));
    }
  }

  mix(p, dt, rate) { if (this.fresh) { this.pose.set(p); this.fresh = false; } else blend(this.pose, p, 1 - Math.exp(-dt * rate)); }

  /** ctx: { phase, t, x, plan, shot, time, ball, caught } */
  update(ctx, dt) {
    const { t, plan, shot } = ctx; this.thumb ??= [V(1, 0.2, 0), V(-1, 0.2, 0)]; this.last = this.last ?? newPose(); this.last.set(this.pose);
    const live = plan && t > plan.delay;
    if (!live) { this.thumb[0].set(1, 0.35, 0); this.thumb[1].set(-1, 0.35, 0); this.mix(this.ready(ctx.x, ctx.time, dt, plan ? t : null), dt, 26); }
    else {
      const big = Math.abs(plan.aim.x - plan.from.x) > 0.75, end = shot.T + 0.06;
      if (t <= end || !big) {
        if (t <= end) this.dive(plan, t, ctx.time, dt, ctx.ball);
        else { // parata in piedi: si ricompone, con la palla al petto se l'ha presa
          const k = ease((t - end) / 0.5), p = this.ready(this.feet[0].x * 0.5 + this.feet[1].x * 0.5, ctx.time, dt, null); p[1] += 0.06 * k;
          if (ctx.caught) { this.fk(p); for (let i = 0; i < 2; i++) { const sg = i ? 1 : -1; this.ik(p, ARM, i, this.j.chest.clone().add(V(sg * 0.12, -0.02, 0.33)), V(sg, -0.8, -0.2)); setD(p, ARM + i * 9 + 6, V(-sg * 0.5, 0.2, 0.7)); } }
          this.mix(p, dt, 9);
        }
      } else { this.rag ??= new Ragdoll(this, this.last, dt, Math.sign(plan.aim.x - plan.from.x) || 1, ctx.caught); this.rag.step(dt); this.rag.read(this.pose); }
    }
    if (dt > 0) this.dt = dt;
    this.apply(this.pose);
  }
  ballPoint(out) { const j = this.j, f = V(0, 0, 1).applyQuaternion(new T.Quaternion().fromArray(this.pose, 7)); out.copy(j.wrist[0]).add(j.wrist[1]).multiplyScalar(0.5); for (let i = 0; i < 2; i++) out.addScaledVector(V().fromArray(this.pose, ARM + i * 9 + 6), 0.05); out.addScaledVector(f, 0.05); out.y = Math.max(BALL_R, out.y); return out; }
}

// Punti: 0 bacino 1 collo 2 testa 3-4 anche 5-6 spalle 7-8 gomiti 9-10 polsi 11-12 ginocchia 13-14 caviglie
const RAD = [0.125, 0.12, 0.115, 0.12, 0.12, 0.1, 0.1, 0.05, 0.05, 0.05, 0.05, 0.065, 0.065, 0.06, 0.06];
const STICKS = [[0, 1], [1, 2], [0, 3], [0, 4], [3, 4], [1, 5], [1, 6], [5, 6], [3, 5], [4, 6], [3, 6], [4, 5], [2, 5], [2, 6], [5, 7], [6, 8], [7, 9], [8, 10], [3, 11], [4, 12], [11, 13], [12, 14]];
const MIN = [[3, 13, 0.42], [4, 14, 0.42], [5, 9, 0.28], [6, 10, 0.28], [11, 12, 0.15], [13, 14, 0.14], [0, 2, 0.62], [2, 9, 0.17], [2, 10, 0.17], [2, 7, 0.17], [2, 8, 0.17], [0, 11, 0.3], [0, 12, 0.3]];

const mean = (a) => a.reduce((m, v) => m.add(v), V()).divideScalar(a.length);

/** Posa di atterraggio sul fianco, rivolti al campo; con la palla la si stringe al petto. */
function sidePose(fig, s, caught) {
  const p = newPose(), a = V(s, 0, 0), f = V(0, 0.12, 1).normalize(), near = s > 0 ? 1 : 0, mix = (x, y, z) => V(s * x, y, z);
  setQ(p, 3, mix(1, 0.02, 0), f); setQ(p, 7, mix(1, 0.1, caught ? 0.28 : 0.1), f); setQ(p, 11, mix(1, 0.3, 0.25), V(0, 0.1, 1));
  for (let i = 0; i < 2; i++) {
    const n = i === near, l = LEG + i * 9, r = ARM + i * 9;
    setD(p, l, n ? mix(-0.95, 0, 0.3) : mix(-0.72, 0.05, 0.62)); setD(p, l + 3, n ? mix(-0.8, 0, -0.55) : mix(-0.72, -0.08, -0.62)); setD(p, l + 6, mix(-0.75, 0, 0.5));
    setD(p, r, n ? mix(0.86, -0.1, 0.5) : mix(0.35, 0.25, 0.85)); setD(p, r + 3, n ? mix(0.8, 0, 0.6) : mix(0.55, -0.55, 0.6)); setD(p, r + 6, a);
  }
  if (caught) { const j = fig.fk(p), c = j.chest.clone().add(mix(0.1, 0, 0.36)); for (let i = 0; i < 2; i++) { const y = (i === near ? -1 : 1) * 0.1; fig.ik(p, ARM, i, c.clone().add(V(0, y, 0)), mix(-0.8, y > 0 ? 0.6 : 0.1, i === near ? 0.7 : 0.1)); } }
  return p;
}

class Ragdoll {
  constructor(fig, last, dt, s, caught) {
    const get = (p) => { const j = fig.fk(p); return [j.pelvis, j.neck, j.head, ...j.hip, ...j.sh, ...j.elbow, ...j.wrist, ...j.knee, ...j.ankle].map((v) => v.clone()); };
    const a = get(last), b = (this.p = get(fig.pose)), h = 1 / Math.max(dt, 0.004); this.scale = fig.scale;
    this.goal = get(sidePose(fig, s, caught)); this.goalMid = mean(this.goal);
    this.v = b.map((v, i) => { const u = v.clone().sub(a[i]).multiplyScalar(h); return u.clampLength(0, 8.5); });
    // evita scatti: le velocità dei singoli punti tendono a quella del bacino
    const m = this.v[0].clone(); m.y = clamp(m.y, -2.5, 1.2); m.x = clamp(m.x, -4.6, 4.6); m.z *= 0.3; this.v.forEach((v) => v.lerp(m, 0.6));
    this.len = STICKS.map(([i, k]) => b[i].distanceTo(b[k])); this.acc = 0; this.age = 0; this.hq = fig.pose.slice(11, 15); this.feet = [0, 1].map((i) => fig.pose.slice(LEG + i * 9 + 6, LEG + i * 9 + 9));
  }

  front() { return V().subVectors(this.p[4], this.p[3]).cross(V().subVectors(this.p[1], this.p[0])).normalize(); }

  step(dt) {
    this.acc += Math.min(dt, 0.05); const h = 1 / 240, { p, v } = this, d = V(), old = p.map((q) => q.clone());
    while (this.acc >= h) {
      this.acc -= h; this.age += h;
      p.forEach((q, i) => { old[i].copy(q); v[i].y -= G * h; q.addScaledVector(v[i], h); });
      // controllo muscolare: ogni parte cerca la posa di caduta attorno al baricentro, senza spingere il corpo
      const c = mean(p).sub(this.goalMid), k = (0.004 + 0.02 * ease(this.age / 0.3)) * (1 - 0.86 * ease((this.age - 0.45) / 0.35)); // a terra si rilassa
      p.forEach((q, i) => q.add(d.copy(this.goal[i]).add(c).sub(q).multiplyScalar(k)));
      for (let n = 0; n < 9; n++) {
        const pull = (i, k, l, w) => { d.subVectors(p[k], p[i]); const x = d.length() || 1e-5; d.multiplyScalar(((x - l) / x) * 0.5 * w); p[i].add(d); p[k].sub(d); };
        STICKS.forEach(([i, k], s) => pull(i, k, this.len[s], 1));
        for (const [i, k, l] of MIN) if (p[i].distanceTo(p[k]) < l) pull(i, k, l, 0.6);
        p.forEach((q, i) => { if (q.y < RAD[i]) q.y = RAD[i]; });
      }
      p.forEach((q, i) => v[i].subVectors(q, old[i]).divideScalar(h)); const drift = mean(v);
      p.forEach((q, i) => {
        v[i].lerp(drift, 1 - Math.exp(-h * 5)); // il corpo assorbe i moti interni
        if (q.y <= RAD[i] + 0.004) { const k = Math.exp(-h * (this.age > 0.9 ? 11 : 5.5)); v[i].x *= k; v[i].z *= k; if (v[i].y > 0) v[i].y *= 0.5; }
        v[i].multiplyScalar(Math.exp(-h * (this.age > 0.7 ? 3 : 0.8))); v[i].clampLength(0, 9);
      });
    }
  }

  read(o) {
    const p = this.p, dir = (a, b, at) => setD(o, at, V().subVectors(p[b], p[a])), up = V().subVectors(p[1], p[0]).normalize(), q = new T.Quaternion();
    const f = this.front(), fc = V().subVectors(p[6], p[5]).cross(up).normalize(); p[0].toArray(o, 0); setQ(o, 3, up, f); setQ(o, 7, up, fc);
    // la testa si stacca da terra e cerca la palla
    const want = basis(V().subVectors(p[2], p[1]).normalize().add(V(0, 0.5, 0)), fc.clone().add(V(0, 0.1, 0.3))); q.fromArray(this.hq).slerp(want, 0.09); q.toArray(this.hq); q.toArray(o, 11);
    for (let i = 0; i < 2; i++) {
      dir(5 + i, 7 + i, ARM + i * 9); dir(7 + i, 9 + i, ARM + i * 9 + 3); setD(o, ARM + i * 9 + 6, V().subVectors(p[9 + i], p[7 + i]).normalize().addScaledVector(fc, 0.25));
      dir(3 + i, 11 + i, LEG + i * 9); dir(11 + i, 13 + i, LEG + i * 9 + 3); const c = V().subVectors(p[13 + i], p[11 + i]).normalize(), t = c.multiplyScalar(0.75).addScaledVector(f, 0.55); if (p[13 + i].y < 0.12) t.y = Math.max(t.y, -0.1);
      const cur = V().fromArray(this.feet[i]).lerp(t.normalize(), 0.12).normalize(); cur.toArray(this.feet[i]); cur.toArray(o, LEG + i * 9 + 6);
    }
  }
}
