// Fisica e regole del tiro. Nessuna dipendenza dal browser: si testa con Node.
// Unità: metri e secondi. Linea di porta su z = 0, campo verso +z, x a destra di chi tira.

export const G = 9.81;
export const BALL_R = 0.11;
export const GOAL_W = 7.32;
export const GOAL_H = 2.44;
export const WALL_DIST = 9.15;
export const KEEPER_Z = 0.35;
const POST = 0.12;
const PLAYER_H = 1.82;
/** Istante dello stacco della barriera dopo il calcio. */
export const JUMP_AT = 0.09;

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rng) {
  return Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
}

/** Dispersione del tiro in metri: calciare troppo forte costa precisione. */
export const spread = (power) => 0.05 + 2.8 * Math.max(0, power - 0.6) ** 2;

/**
 * Traiettoria analitica che porta la palla dal punto di battuta al bersaglio.
 * bend: curvatura del gesto (freccia / corda), positiva se l'arco passa a destra.
 */
export function createShot({ ball, target, power, bend = 0, kind, wind = 0 }, rng = Math.random) {
  const s = spread(power);
  const ground = target.y < 0.35;
  const tx = target.x + gauss(rng) * s;
  const ty = ground ? BALL_R : Math.max(BALL_R, target.y + gauss(rng) * s * 0.6 + (s - 0.05) * 0.4);

  const dx = tx - ball.x, dz = -ball.z;
  const dist = Math.hypot(dx, dz);
  const speed = kind === 'penalty' ? 14 + 16 * power : 17 + 14 * power;
  const T = dist / speed;
  const right = { x: -dz / dist, z: dx / dist };

  const b = Math.abs(bend) < 0.03 ? 0 : clamp(bend, -0.28, 0.28);
  const bulge = b * dist * 0.5;
  const ac = (-8 * bulge) / (T * T);
  const ax = right.x * ac, az = right.z * ac;
  const vx = dx / T - 0.5 * ax * T;
  const vz = dz / T - 0.5 * az * T;
  const vy = ground ? 0 : (ty - BALL_R) / T + 0.5 * G * T;

  const pos = (t) => ({
    x: ball.x + vx * t + 0.5 * (ax + wind) * t * t,
    y: ground ? BALL_R : BALL_R + vy * t - 0.5 * G * t * t,
    z: ball.z + vz * t + 0.5 * az * t * t,
  });
  const vel = (t) => ({
    x: vx + (ax + wind) * t,
    y: ground ? 0 : vy - G * t,
    z: vz + az * t,
  });
  return { ball, T, speed, bulge, ground, kind, pos, vel, end: pos(T) };
}

/** Istante in cui fn(t) cambia segno in [0, T]; fn deve essere monotona. */
function crossing(fn, T) {
  let a = 0, b = T;
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (fn(m) < 0) a = m; else b = m;
  }
  return (a + b) / 2;
}

export function createWall(ball, side, count, jump) {
  const ax = side * 1.9 - ball.x, az = -ball.z;
  const l = Math.hypot(ax, az);
  const f = { x: ax / l, z: az / l };
  const right = { x: -f.z, z: f.x };
  const offsets = Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * 0.54);
  return {
    f, right, offsets, jump, air: Math.sqrt((8 * jump) / G) || 1, // durata del salto con gravità reale
    center: { x: ball.x + f.x * WALL_DIST, z: ball.z + f.z * WALL_DIST },
    height(t) {
      const u = (t - JUMP_AT) / this.air;
      return u <= 0 || u >= 1 ? 0 : jump * 4 * u * (1 - u);
    },
  };
}

function wallHit(shot, wall) {
  const along = (t) => {
    const p = shot.pos(t);
    return (p.x - shot.ball.x) * wall.f.x + (p.z - shot.ball.z) * wall.f.z - WALL_DIST;
  };
  const t = crossing(along, shot.T);
  const p = shot.pos(t);
  const lat = (p.x - wall.center.x) * wall.right.x + (p.z - wall.center.z) * wall.right.z;
  const h = wall.height(t);
  const r = BALL_R * 0.7;
  const index = wall.offsets.findIndex((o) => Math.abs(lat - o) < 0.27 + r);
  if (index < 0 || p.y + r < h || p.y - r > h + PLAYER_H) return null;
  return { result: 'wall', t, point: p, index };
}

/**
 * Decide il tuffo. skill: { reaction, speed, sigma, read }.
 * read è la probabilità di intuire il lato su rigore.
 */
export function planKeeper(shot, startX, skill, rng = Math.random) {
  const end = shot.end;
  let aim, delay;
  if (shot.kind === 'penalty') {
    // Più il tiro è lento, più tempo ha il portiere per leggerlo.
    const read = clamp(skill.read + (shot.T - 0.5) * 1.1, 0.1, 0.96);
    if (rng() < read) {
      aim = { x: end.x + gauss(rng) * skill.sigma, y: end.y + gauss(rng) * skill.sigma * 0.6 };
      delay = skill.reaction * 0.3;
    } else {
      const side = Math.abs(end.x) < 1 ? (rng() < 0.5 ? -1 : 1) : -Math.sign(end.x);
      aim = { x: side * lerp(1.7, 2.9, rng()), y: lerp(0.3, 1.5, rng()) };
      delay = 0.02;
    }
  } else {
    // L'effetto inganna: il portiere parte verso la direzione iniziale della palla.
    aim = {
      x: end.x + shot.bulge * skill.sigma * 0.7 + gauss(rng) * skill.sigma,
      y: end.y + gauss(rng) * skill.sigma * 0.5,
    };
    delay = skill.reaction;
  }
  aim.x = clamp(aim.x, -3.6, 3.6);
  aim.y = clamp(aim.y, 0.15, 2.5);
  const from = { x: startX, y: 1.15 };
  const dx = aim.x - from.x, dy = aim.y - from.y;
  const D = Math.hypot(dx, dy) || 1e-6;
  return {
    from, aim, delay, speed: skill.speed,
    /** Mani, bacino e piedi nel piano di porta. */
    pose(t) {
      const s = Math.min(D, skill.speed * Math.max(0, t - delay));
      const hand = { x: from.x + (dx / D) * s, y: from.y + (dy / D) * s };
      return keeperPose(startX, hand);
    },
  };
}

export function keeperPose(startX, hand) {
  const d = hand.x - startX;
  const lean = clamp(Math.abs(d) / 2, 0, 1) * 1.4 * Math.sign(d);
  const k = clamp(Math.abs(d) / 0.8, 0, 1);
  const flying = { x: hand.x - Math.sin(lean) * 1.15, y: Math.max(0.28, hand.y - Math.cos(lean) * 1.15) };
  const jump = Math.max(0, hand.y - 2.05);
  const hip = { x: lerp(startX, flying.x, k), y: lerp(0.92 + jump, flying.y, k) };
  const foot = {
    x: hip.x - Math.sin(lean) * 0.85,
    y: Math.max(0.08, hip.y - Math.cos(lean) * 0.85),
  };
  return { hand, hip, foot, lean };
}

export function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p.x - a.x - dx * u, p.y - a.y - dy * u);
}

export function resolveShot(shot, wall, keeper, rng = Math.random) {
  if (wall) {
    const hit = wallHit(shot, wall);
    if (hit) return hit;
  }
  const { x, y } = shot.end;
  const ax = Math.abs(x);
  const inW = GOAL_W / 2, end = { t: shot.T, point: shot.end };
  if (ax > inW + POST + BALL_R || y > GOAL_H + POST + BALL_R) {
    return { result: y > GOAL_H + POST + BALL_R ? 'over' : 'wide', ...end };
  }

  const tk = crossing((t) => KEEPER_Z - shot.pos(t).z, shot.T);
  const p = shot.pos(tk);
  const pose = keeper.pose(tk);
  const toHand = Math.hypot(p.x - pose.hand.x, p.y - pose.hand.y);
  if (toHand < 0.36 || segDist(p, pose.hand, pose.hip) < 0.33 || segDist(p, pose.hip, pose.foot) < 0.25) {
    return { result: 'save', t: tk, point: p, caught: toHand < 0.2 && shot.speed < 24 };
  }

  if (ax > inW - BALL_R || y > GOAL_H - BALL_R) {
    const inside = ax < inW - 0.02 && y < GOAL_H - 0.02;
    if (!(inside && rng() < 0.6)) return { result: ax > inW - BALL_R ? 'post' : 'bar', ...end };
    return { result: 'goal', viaPost: true, ...end };
  }
  return { result: 'goal', viaPost: false, topCorner: ax > 2.75 && y > 1.7, ...end };
}

/** Punti di un gol: base, bonus di precisione, effetto e serie. */
export function scoreGoal(shot, outcome, streak) {
  let pts = 100;
  const bonus = [];
  if (outcome.topCorner) { pts += 100; bonus.push('sotto il sette'); }
  if (outcome.viaPost) { pts += 50; bonus.push('palo e gol'); }
  if (Math.abs(shot.bulge) > 1.1) { pts += 50; bonus.push('a giro'); }
  if (shot.kind === 'freekick' && shot.ground) { pts += 50; bonus.push('sotto la barriera'); }
  const mult = Math.min(5, 1 + Math.floor(streak / 3));
  return { points: pts * mult, bonus, mult };
}
