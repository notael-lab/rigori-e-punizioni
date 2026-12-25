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
    const p = idle(time, newPose()), amp = 0.55 + 0.45 * Math.sin(time * 0.9), br = Math.sin(time * 5.2 + Math.sin(time * 1.3)) * amp, sway = Math.sin(time * 1.7) * 0.5 + Math.sin(time * 2.9 + 1) * 0.3, tilt = clamp((mid - this.x) * 1.2, -0.15, 0.15) + sway * 0.035;
    this.x += sway * 0.0006;
    p[0] = this.x; p[1] = (0.83 + br * 0.012 - load * 0.09 + hop * 0.07) * this.scale; p[2] = KEEPER_Z - 0.1;
    setQ(p, 3, V(tilt * 0.5, 1, 0.3 + load * 0.08), V(0, 0, 1)); setQ(p, 7, V(tilt, 1, 0.52 + load * 0.12), V(tilt + sway * 0.06, 0, 1)); setQ(p, 11, V(0, 1, 0.12), V(-this.x * 0.05, -0.12, 1));
    this.fk(p);
    this.feet.forEach((f, i) => { this.ik(p, LEG, i, V(f.x, 0.078 + f.y + hop * 0.07, KEEPER_Z + (i ? 0.02 : -0.03)), V(f.s * 0.5, 0, 1)); setD(p, LEG + i * 9 + 6, V(f.s * 0.42, -0.1 - f.y * 4 - hop * 0.6, 1)); });
    for (const [i, s] of [[0, -1], [1, 1]]) {
      const w = Math.sin(time * 5.2 + Math.sin(time * 1.3) - 0.5 - i * 0.5) * 0.014 * amp + Math.sin(time * 1.9 + i * 2) * 0.012;
      this.ik(p, ARM, i, V(this.x + s * (0.33 + load * 0.08), 0.93 + w - load * 0.03 + hop * 0.06, KEEPER_Z + 0.42), V(s * 0.6, -0.8, -0.55)); setD(p, ARM + i * 9 + 6, V(s * 0.12, 0.25, 1));
    }
    return p;
  }

  /**
   * Prepara il tuffo: l'arrivo delle mani (punto e istante) viene dalla fisica della parata,
   * il resto del tempo è diviso fra carico, spinta e volo balistico.
   */
  plan3(plan, shot, outcome) {
    const full = plan.delay + Math.hypot(plan.aim.x - plan.from.x, plan.aim.y - plan.from.y) / plan.speed;
    const end = outcome.result === 'save' ? outcome.t : clamp(full, shot.T, shot.T + 0.24), o = plan.pose(end), q = { lean: o.lean, hand: { x: o.hand.x, y: o.hand.y }, hip: { x: o.hip.x, y: o.hip.y } };
    if (outcome.result === 'save') { // le mani vanno sulla palla, non dove l'intervento sarebbe finito
      const dx = outcome.point.x - q.hand.x, dy = outcome.point.y - q.hand.y; q.hand.x += dx; q.hand.y += dy; q.hip.x += dx * 0.75; q.hip.y = clamp(q.hip.y + dy * 0.5, 0.25, 1.35);
    }
    const s = Math.sign(q.hand.x - plan.from.x) || 1;
    const Td = clamp(end - plan.delay + 0.12, 0.44, 0.78), wide = ease(Math.abs(q.hand.x - plan.from.x) / 1.15);
    return { q, s, end, start: end - Td, Td, wide, near: s > 0 ? 1 : 0, hand: V(q.hand.x, q.hand.y, KEEPER_Z + 0.08) };
  }

  dive(D, t, ball) {
    const { q, s, near, wide, Td } = D, far = 1 - near, S = this.scale;
    if (!D.p0) { // fotografa la posizione d'attesa da cui parte
      D.p0 = this.pose.slice(); const j = this.fk(D.p0); D.w0 = j.wrist.map((v) => v.clone()); D.a0 = j.ankle.map((v) => v.clone()); D.f0 = [0, 1].map((i) => V().fromArray(D.p0, LEG + i * 9 + 6));
      // bacino: accelera durante la spinta, poi vola a velocità costante sotto la gravità
      const Tf = Td * 0.46, Tp = Td - Tf, dx = q.hip.x - D.p0[0], vx = dx / (Tp * 0.5 + Tf), y1 = lerp(lerp(D.p0[1], 0.98 * S, 0.4), 0.66, wide * clamp((1 - q.hip.y) / 0.6, 0, 1)), vy = clamp((q.hip.y - y1 + 0.5 * G * Tf * Tf) / Tf, -2.2, 4.4);
      Object.assign(D, { Tf, Tp, vx, y1, vy, y0: D.p0[1], x0: D.p0[0], fix: q.hip.y - (y1 + vy * Tf - 0.5 * G * Tf * Tf) });
    }
    const e = t - D.start, u = clamp(e / Td, 0, 1), p = D.p0.slice(), at = (a, b) => ease((u - a) / (b - a)), rise = Math.max(0, q.hand.y - 2.05);
    if (e < D.Tp) {
      const k = e / D.Tp, k2 = k * k, k3 = k2 * k, dip = 0.13 * wide + 0.05; // Hermite con un affondo prima dello stacco
      p[0] = D.x0 + 0.5 * D.vx * D.Tp * k2;
      p[1] = D.y0 * (2 * k3 - 3 * k2 + 1) + D.y1 * (3 * k2 - 2 * k3) + D.vy * D.Tp * (k3 - k2) * 0.8 - dip * Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 2;
    } else { const f = Math.min(e - D.Tp, D.Tf); p[0] = D.x0 + D.vx * (D.Tp * 0.5 + f); p[1] = D.y1 + D.vy * f - 0.5 * G * f * f + D.fix * (f / D.Tf); }
    p[1] = Math.max(0.2, p[1]); p[2] = lerp(D.p0[2], KEEPER_Z, at(0.1, 0.9));

    // la torsione parte dal petto, il bacino la segue
    const L = q.lean * (0.35 + 0.65 * wide), lc = L * (0.16 * at(0, 0.25) + 0.94 * at(0.14, 0.92)), lp = L * (0.98 * at(0.3, 1) - 0.08 * Math.sin(Math.PI * at(0, 0.4)));
    const open = Math.sin(Math.PI * at(0, 0.85)) * 0.42 * wide, bend = 0.52 * (1 - at(0.2, 0.7)) - 0.17 * wide * at(0.5, 0.95);
    const zP = V(s * open * 0.6 + s * 0.12 * wide * at(0.5, 1), 0, 1), up = V(Math.sin(lp), Math.cos(lp), 0), side = V(Math.cos(lp), -Math.sin(lp), 0).multiplyScalar(s), upC = V(Math.sin(lc), Math.cos(lc), 0);
    setQ(p, 3, up.clone().add(V(0, 0, 0.3 * (1 - at(0.2, 0.65)))), zP); setQ(p, 7, upC.clone().add(V(0, 0, bend)), V(s * open, 0, 1));
    const eye = ball.clone().sub(V(p[0] + upC.x * 0.7, p[1] + upC.y * 0.7, KEEPER_Z)); eye.z = Math.max(0.35, eye.z); eye.normalize(); eye.y = Math.max(eye.y, -0.6);
    const hq = basis(V(Math.sin(lc * 0.66), Math.cos(lc * 0.66), 0.06), eye); hq.slerp(new T.Quaternion().fromArray(D.p0, 11), 1 - at(0, 0.3)); hq.toArray(p, 11);
    { // il corpo si allunga quanto serve perché le mani arrivino davvero al punto d'incontro
      const j = this.fk(p), c = j.sh[0].clone().lerp(j.sh[1], 0.5), r = D.hand.clone().sub(c), len = r.length(), line = r.clone().divideScalar(len || 1);
      const arm = (j.sh[near].distanceTo(j.elbow[near]) + j.elbow[near].distanceTo(j.wrist[near])) * 0.98 + 0.05 * S;
      if (wide > 0.01) line.lerp(upC, 0.6 * wide).normalize(); // spalle, braccia e palla su un'unica linea
      const go = D.hand.clone().addScaledVector(line, -arm).sub(c).multiplyScalar(len > arm ? 1 : wide).clampLength(0, 0.6).multiplyScalar(at(0.25, 0.95));
      p[0] += go.x; p[1] = Math.max(0.2, p[1] + go.y); p[2] += go.z;
    }
    this.fk(p);

    // gamba vicina: passo di potenza verso la palla, spinta fino alla punta, poi resta distesa in scia
    const step = at(0.03, 0.27), foot = D.a0[near].clone(); foot.x += s * (0.3 * wide + 0.02) * step; foot.y += Math.sin(Math.PI * step) * 0.075 * wide + at(0.4, 0.56) * 0.09 * wide;
    if (rise > 0) foot.y += rise * at(0.55, 1);
    this.ik(p, LEG, near, foot, V(s * 0.75, 0, 1)); D.f0[near].clone().lerp(V(s * 0.8, -0.05, 0.75), step).add(V(0, -1.5 * at(0.38, 0.62) * wide, 0)).normalize().toArray(p, LEG + near * 9 + 6);
    const free = (i, th, ca, w) => { for (const [o, v] of [[0, th], [3, ca]]) setD(p, LEG + i * 9 + o, V().fromArray(p, LEG + i * 9 + o).lerp(v.normalize(), w)); };
    const dn = up.clone().negate(), Z = V(0, 0, 1), dir = (a, b, c) => dn.clone().multiplyScalar(a).addScaledVector(side, b).addScaledVector(Z, c);
    free(near, dir(0.96, 0.02, -0.06), dir(0.88, 0.02, -0.42), at(0.55, 0.86) * wide);
    // gamba lontana: spinge per un attimo, poi il ginocchio sale e dà slancio
    const f2 = D.a0[far].clone(); f2.y += at(0.2, 0.4) * 0.05 + rise * at(0.55, 1); this.ik(p, LEG, far, f2, V(-s * 0.5 + s * 0.7 * at(0, 0.3), 0, 1));
    const dr = at(0.36, 0.66), se = at(0.66, 1); free(far, dir(lerp(0.35, 0.8, se), lerp(-0.05, -0.26, se), lerp(0.95, 0.42, se)), dir(lerp(0.8, 0.74, se), -0.12, lerp(-0.55, -0.68, se)), dr * wide);
    V().fromArray(p, LEG + far * 9 + 6).lerp(dir(0.8, 0, 0.55).normalize(), at(0.24, 0.5) * wide).normalize().toArray(p, LEG + far * 9 + 6);

    // nessuna gamba sotto il prato: ginocchio e caviglia si appoggiano
    this.fk(p); for (let i = 0; i < 2; i++) {
      const o = LEG + i * 9, hip = this.j.hip[i], kn = this.j.knee[i], an = this.j.ankle[i];
      const lift = (from, to, min, at0) => { if (to.y >= min) return to; const l = from.distanceTo(to), v = to.clone().sub(from).divideScalar(l), y = clamp((min - from.y) / l, -1, 1), hz = Math.hypot(v.x, v.z) || 1e-4, b2 = clamp((min - to.y) / 0.12, 0, 1); v.x += (-s * hz - v.x) * b2 * 0.6 - s * 0.25 * b2; v.z -= 0.12 * b2; const c = Math.sqrt(1 - y * y) / (Math.hypot(v.x, v.z) || 1e-4); v.set(v.x * c, y, v.z * c); v.toArray(p, at0); return from.clone().addScaledVector(v, l); };
      const shin = an.clone().sub(kn), k2 = lift(hip, kn, 0.075, o); lift(k2, k2.clone().add(shin), 0.085, o + 3);
      if (p[o + 7] < 0 && k2.clone().add(shin).y < 0.16) { const f = V().fromArray(p, o + 6); f.y *= ease((k2.y + shin.y) / 0.16); f.normalize().toArray(p, o + 6); }
    }

    // cosce e tibie non ruotano più in fretta di quelle di un atleta
    const el = Math.max(1e-3, t - (D.lt ?? t - 1 / 60)); D.lt = t; D.legs ??= [0, 3, 9, 12].map((o) => V().fromArray(D.p0, LEG + o));
    [0, 3, 9, 12].forEach((o, i) => { const a = D.legs[i], b = V().fromArray(p, LEG + o).lerp(a, Math.exp(-el * lerp(90, 34, at(0.25, 0.45)))).normalize(), ang = a.angleTo(b), max = (o % 9 ? 17 : 13) * el; if (ang > max) b.lerpVectors(a, b, max / ang).normalize(); a.copy(b); b.toArray(p, LEG + o); });

    // braccia: prima caricano verso il basso, poi frustano ad arco fino al punto d'incontro
    this.fk(p); const across = V(upC.y, -upC.x, 0), c = this.j.chest;
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1, lead = i === near, x = clamp((u - (lead ? 0.08 : 0.13)) / (lead ? 0.92 : 0.87), 0, 1), w = x ** 1.7 * (1 + 0.7 * (1 - x)), tgt = D.hand.clone().addScaledVector(across, sg * 0.105).addScaledVector(upC, lead ? -0.02 : -0.08);
      const mid = lead ? V(c.x + s * 0.55, c.y - 0.12, KEEPER_Z + 0.5) : V(c.x + s * 0.2 + upC.x * 0.42, c.y + upC.y * 0.42, KEEPER_Z + 0.66), m = 1 - w, from = D.w0[i].clone().add(V(s * (p[0] - D.x0) * s, (p[1] - D.y0) - 0.1 * Math.sin(Math.PI * clamp(u / 0.4, 0, 1)), 0));
      const hand = from.multiplyScalar(m * m).addScaledVector(mid, 2 * m * w).addScaledVector(tgt, w * w);
      this.ik(p, ARM, i, hand, V(sg * 0.7, -0.45, -0.5).lerp(across.clone().multiplyScalar(sg * 0.8).add(V(0, 0, -0.35)), at(0.35, 0.8)));
      const fo = V().fromArray(p, ARM + i * 9 + 3); fo.addScaledVector(Z, 0.35).add(V(0, 0.25 * (1 - w), 0)).normalize().toArray(p, ARM + i * 9 + 6);
      this.thumb[i].copy(across).multiplyScalar(-sg).add(V(0, 0.35 * (1 - w), 0.1));
    }
    this.pose.set(p); this.fresh = false;
  }

  mix(p, dt, rate) { if (this.fresh) { this.pose.set(p); this.fresh = false; } else blend(this.pose, p, 1 - Math.exp(-dt * rate)); }

  /** ctx: { phase, t, x, plan, shot, time, ball, caught } */
  update(ctx, dt) {
    const { t, plan, shot } = ctx; this.thumb ??= [V(1, 0.2, 0), V(-1, 0.2, 0)]; this.last = this.last ?? newPose(); this.last.set(this.pose);
    if (!plan) this.D = null; else this.D ??= this.plan3(plan, shot, ctx.outcome);
    const D = this.D;
    if (!D || t <= D.start) { this.thumb[0].set(1, 0.35, 0); this.thumb[1].set(-1, 0.35, 0); this.mix(this.ready(ctx.x, ctx.time, dt, plan ? t : null), dt, 26); }
    else {
      const big = D.wide > 0.7, end = D.end;
      if (t <= end || !big) {
        if (t <= end) this.dive(D, t, ctx.ball);
        else { // parata in piedi: si ricompone, con la palla al petto se l'ha presa
          if (!D.back) { D.back = true; this.feet.forEach((f, i) => { f.x = this.j.ankle[i].x; f.t = 1; }); this.x = this.pose[0]; }
          const k = ease((t - end) / 0.5), p = this.ready((this.feet[0].x + this.feet[1].x) / 2, ctx.time, dt, null); p[1] += 0.06 * k;
          if (ctx.caught) { this.fk(p); for (let i = 0; i < 2; i++) { const sg = i ? 1 : -1; this.ik(p, ARM, i, this.j.chest.clone().add(V(sg * 0.12, -0.02, 0.33)), V(sg, -0.8, -0.2)); setD(p, ARM + i * 9 + 6, V(-sg * 0.5, 0.2, 0.7)); } }
          this.mix(p, dt, 9);
        }
      } else { this.rag ??= new Ragdoll(this, this.last, dt, D, ctx.caught); this.rag.step(dt); this.rag.read(this.pose); }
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
    setD(p, l, n ? mix(-0.93, -0.05, 0.34) : mix(-0.7, -0.03, 0.7)); setD(p, l + 3, n ? mix(-0.8, -0.08, -0.58) : mix(-0.74, -0.2, -0.5)); setD(p, l + 6, mix(-0.75, 0, 0.5));
    setD(p, r, n ? mix(0.86, -0.1, 0.5) : mix(0.2, -0.05, 0.95)); setD(p, r + 3, n ? mix(0.8, 0, 0.6) : mix(0.55, -0.55, 0.6)); setD(p, r + 6, a);
  }
  if (caught) { const j = fig.fk(p), c = j.chest.clone().add(mix(0.1, 0, 0.36)); for (let i = 0; i < 2; i++) { const y = (i === near ? -1 : 1) * 0.1; fig.ik(p, ARM, i, c.clone().add(V(0, y, 0)), mix(-0.8, y > 0 ? 0.6 : 0.1, i === near ? 0.7 : 0.1)); } }
  return p;
}

/** In volo dopo il contatto: ancora disteso, gambe morbide che restano più alte. */
function airPose(fig, s) {
  const p = sidePose(fig, s, false), near = s > 0 ? 1 : 0, m = (x, y, z) => V(s * x, y, z);
  setQ(p, 3, m(1, -0.1, 0.02), V(s * 0.1, 0.05, 1)); setQ(p, 7, m(1, -0.16, 0.12), V(0, 0, 1)); setQ(p, 11, m(1, 0.3, 0.2), V(0, -0.1, 1));
  for (let i = 0; i < 2; i++) {
    const n = i === near, l = LEG + i * 9, r = ARM + i * 9;
    setD(p, l, n ? m(-0.95, 0.06, 0.12) : m(-0.8, 0.22, 0.42)); setD(p, l + 3, n ? m(-0.85, 0.05, -0.45) : m(-0.75, 0.05, -0.62));
    setD(p, r, n ? m(0.9, -0.1, 0.36) : m(0.86, 0.12, 0.42)); setD(p, r + 3, n ? m(0.95, 0.08, 0.26) : m(0.93, -0.26, 0.2)); setD(p, r + 6, m(0.9, 0, 0.35));
  }
  return p;
}

/** Dopo la scivolata si tira su: busto sollevato sull'avambraccio, ginocchia raccolte. */
function propPose(fig, s, caught) {
  const p = sidePose(fig, s, caught), near = s > 0 ? 1 : 0, far = 1 - near, m = (x, y, z) => V(s * x, y, z);
  setQ(p, 3, m(0.93, 0.32, 0.05), V(0, 0.1, 1)); setQ(p, 7, m(0.72, 0.68, 0.16), V(0, 0, 1)); setQ(p, 11, m(0.25, 1, 0.1), V(0, 0, 1));
  for (const [i, th, ca] of [[near, m(-0.72, -0.12, 0.68), m(-0.62, 0, -0.78)], [far, m(-0.55, 0.3, 0.78), m(-0.6, -0.62, -0.5)]]) { setD(p, LEG + i * 9, th); setD(p, LEG + i * 9 + 3, ca); }
  if (!caught) { setD(p, ARM + near * 9, m(0.35, -0.93, 0.1)); setD(p, ARM + near * 9 + 3, m(0.35, -0.1, 0.93)); setD(p, ARM + far * 9, m(0.1, -0.8, 0.6)); setD(p, ARM + far * 9 + 3, m(0.5, -0.75, 0.45)); }
  return p;
}

const POST_X = 3.72;

class Ragdoll {
  constructor(fig, last, dt, D, caught) {
    const { s } = D;
    const get = (p) => { const j = fig.fk(p); return [j.pelvis, j.neck, j.head, ...j.hip, ...j.sh, ...j.elbow, ...j.wrist, ...j.knee, ...j.ankle].map((v) => v.clone()); };
    const a = get(last), b = (this.p = get(fig.pose)), h = 1 / Math.max(dt, 0.004); this.scale = fig.scale;
    this.goals = [sidePose(fig, s, caught), propPose(fig, s, caught), airPose(fig, s)].map((p) => { const g = get(p), m = mean(g); return g.map((v) => v.sub(m)); });
    this.v = b.map((v, i) => { const u = v.clone().sub(a[i]).multiplyScalar(h); return u.clampLength(0, 8.5); });
    // evita scatti: le velocità dei singoli punti tendono a quella del bacino
    const m = V(clamp(D.vx, -4.4, 4.4), clamp(D.vy - G * D.Tf, -3, 1.4), 0.1); this.v.forEach((v) => v.lerp(m, 0.55));
    this.len = STICKS.map(([i, k]) => b[i].distanceTo(b[k])); this.acc = 0; this.age = 0; this.hq = fig.pose.slice(11, 15); this.feet = [0, 1].map((i) => fig.pose.slice(LEG + i * 9 + 6, LEG + i * 9 + 9));
  }

  front() { return V().subVectors(this.p[4], this.p[3]).cross(V().subVectors(this.p[1], this.p[0])).normalize(); }

  step(dt) {
    this.acc += Math.min(dt, 0.05); const h = 1 / 240, { p, v } = this, d = V(), old = p.map((q) => q.clone());
    while (this.acc >= h) {
      this.acc -= h; this.age += h;
      p.forEach((q, i) => { old[i].copy(q); v[i].y -= G * h; q.addScaledVector(v[i], h); });
      // controllo muscolare: ogni parte cerca la posa di caduta attorno al baricentro, senza spingere il corpo
      if (this.land === undefined && [0, 3, 4, 5, 6].some((i) => p[i].y < RAD[i] + 0.03)) this.land = this.age; // in volo resta disteso, si raccoglie solo a terra
      const down = this.land === undefined ? 0 : ease((this.age - this.land - 0.05) / 0.45), c = mean(p), up = ease((this.age - (this.land ?? 9) - 0.75) / 0.8), k = (0.003 + 0.017 * ease(this.age / 0.35)) * (1 - 0.8 * ease((this.age - 0.45) / 0.3) * (1 - up));
      p.forEach((q, i) => q.add(d.copy(this.goals[2][i]).lerp(this.goals[0][i], down).lerp(this.goals[1][i], up).add(c).sub(q).multiplyScalar(k)));
      for (let n = 0; n < 9; n++) {
        const pull = (i, k, l, w) => { d.subVectors(p[k], p[i]); const x = d.length() || 1e-5; d.multiplyScalar(((x - l) / x) * 0.5 * w); p[i].add(d); p[k].sub(d); };
        STICKS.forEach(([i, k], s) => pull(i, k, this.len[s], 1));
        for (const [i, k, l] of MIN) if (p[i].distanceTo(p[k]) < l) pull(i, k, l, 0.6);
        p.forEach((q, i) => {
          if (q.y < RAD[i]) q.y = RAD[i];
          const px = Math.sign(q.x) * POST_X, r = RAD[i] + 0.07, ex = q.x - px, m = Math.hypot(ex, q.z); // non attraversa il palo
          if (m < r) { q.x = px + (ex / (m || 1)) * r; q.z = (q.z / (m || 1)) * r; }
        });
      }
      p.forEach((q, i) => v[i].subVectors(q, old[i]).divideScalar(h)); const drift = mean(v);
      p.forEach((q, i) => {
        v[i].lerp(drift, 1 - Math.exp(-h * 5)); // il corpo assorbe i moti interni
        if (q.y <= RAD[i] + 0.004) { const k = Math.exp(-h * (this.age > 0.9 ? 12 : 7.5)); v[i].x *= k; v[i].z *= k; if (v[i].y > 0) v[i].y *= 0.5; }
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
