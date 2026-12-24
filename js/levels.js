import { clamp, lerp, createWall } from './physics.js';

export const SHOTS = 5;
export const LIVES = 3;

// d è la difficoltà (0-1) da cui dipendono portiere, distanza, barriera e vento.
export const LEVELS = [
  { name: 'Il campetto', kinds: ['penalty'], d: 0.0, need: 3, theme: 'day', tip: 'Rigori facili per scaldarsi.' },
  { name: "L'oratorio", kinds: ['freekick'], d: 0.05, need: 2, theme: 'day', tip: 'Prime punizioni: barriera a due.' },
  { name: 'Torneo di quartiere', kinds: ['penalty', 'freekick'], d: 0.16, need: 3, theme: 'day', tip: 'Rigori e punizioni alternati.' },
  { name: 'Derby di paese', kinds: ['penalty'], d: 0.32, need: 3, theme: 'sunset', tip: 'Il portiere si muove sulla linea.' },
  { name: 'Provinciali', kinds: ['freekick'], d: 0.3, need: 3, theme: 'sunset', tip: 'La barriera ora salta.' },
  { name: 'Regionali', kinds: ['penalty', 'freekick'], d: 0.42, need: 3, theme: 'sunset', tip: 'Arriva il vento: correggi la mira.' },
  { name: 'Finale regionale', kinds: ['penalty'], d: 0.56, need: 3, theme: 'night', tip: 'Il portiere intuisce più spesso.' },
  { name: 'Nazionali', kinds: ['freekick'], d: 0.54, need: 3, theme: 'night', tip: 'Più lontano e più defilato.' },
  { name: 'Quarti di finale', kinds: ['penalty', 'freekick'], d: 0.66, need: 3, theme: 'night', tip: 'Non sbagliare due volte.' },
  { name: 'Semifinale', kinds: ['penalty', 'freekick'], d: 0.78, need: 3, theme: 'night', tip: 'Portiere di altissimo livello.' },
  { name: 'La finale', kinds: ['penalty', 'freekick'], d: 0.9, need: 3, theme: 'night', tip: 'Barriera a cinque e vento forte.' },
  { name: 'Leggenda', kinds: ['freekick', 'penalty'], d: 1.0, need: 4, theme: 'night', tip: 'Quattro gol su cinque. Auguri.' },
];

/** Nelle serie infinite la difficoltà cresce a ogni gol. */
export const endlessDifficulty = (goals) => clamp(1 - Math.exp(-goals / 11), 0, 1);

export const stars = (goals, need) => (goals < need ? 0 : goals >= SHOTS ? 3 : goals > need ? 2 : 1);

export function keeperSkill(kind, d) {
  return kind === 'penalty'
    ? { reaction: lerp(0.55, 0.18, d), speed: lerp(4.2, 7.6, d), sigma: lerp(0.6, 0.16, d), read: lerp(0.3, 0.66, d) }
    : { reaction: lerp(0.62, 0.4, d), speed: lerp(3.4, 5.0, d), sigma: lerp(0.75, 0.42, d), read: 1 };
}

/** Crea la situazione di gioco: posizione, barriera, vento e portiere. */
export function setupShot(kind, d, rng = Math.random) {
  const skill = keeperSkill(kind, d);
  if (kind === 'penalty') {
    return { kind, d, ball: { x: 0, z: 11 }, dist: 11, wall: null, wind: 0, skill, keeperX: 0, sway: d < 0.2 ? 0 : 0.25 + d * 0.55 };
  }
  const dist = lerp(18.5, 25, d) + (rng() * 2 - 1) * 1.2;
  const angle = ((rng() * 2 - 1) * lerp(12, 34, d) * Math.PI) / 180;
  const ball = { x: Math.sin(angle) * dist, z: Math.max(17.4, Math.cos(angle) * dist) };
  const side = Math.abs(ball.x) < 1.5 ? (rng() < 0.5 ? -1 : 1) : Math.sign(ball.x);
  const wall = createWall(ball, side, 2 + Math.round(d * 3), d < 0.25 ? 0 : 0.2 + 0.35 * d);
  const wind = d < 0.35 ? 0 : (rng() < 0.5 ? -1 : 1) * lerp(0.5, 1.9, d) * (0.6 + 0.4 * rng());
  return { kind, d, ball, dist: Math.hypot(ball.x, ball.z), wall, wind, skill, keeperX: -side * 0.8, sway: d * 0.3 };
}
