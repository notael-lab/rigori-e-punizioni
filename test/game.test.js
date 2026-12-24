import test from 'node:test';
import assert from 'node:assert/strict';
import { createShot, createWall, resolveShot, planKeeper, mulberry, BALL_R, clamp } from '../js/physics.js';
import { setupShot, keeperSkill, LEVELS, endlessDifficulty, stars } from '../js/levels.js';

const still = { pose: () => ({ hand: { x: 50, y: 1 }, hip: { x: 50, y: 1 }, foot: { x: 50, y: 0 } }) };
const quiet = () => 0; // rng = 0 annulla la dispersione gaussiana

test('la palla arriva dove si mira, anche con effetto', () => {
  for (const bend of [-0.2, 0, 0.2]) {
    const s = createShot({ ball: { x: 5, z: 20 }, target: { x: -3, y: 1.8 }, power: 0.5, bend, kind: 'freekick' }, quiet);
    assert.ok(Math.hypot(s.end.x + 3, s.end.y - 1.8, s.end.z) < 1e-6);
    const mid = s.pos(s.T / 2);
    assert.equal(Math.sign(Math.round((mid.x - 1) * 100)), Math.sign(bend));
  }
});

test('il vento sposta la palla', () => {
  const s = createShot({ ball: { x: 0, z: 20 }, target: { x: 0, y: 1 }, power: 0.4, kind: 'freekick', wind: 2 }, quiet);
  assert.ok(s.end.x > 0.5);
});

test('porta, palo, alto e fuori', () => {
  const r = (x, y) => resolveShot(createShot({ ball: { x: 0, z: 11 }, target: { x, y }, power: 0.5, kind: 'penalty' }, quiet), null, still, () => 0.99).result;
  assert.equal(r(3, 1), 'goal');
  assert.equal(r(3.7, 1), 'post');
  assert.equal(r(0, 2.5), 'bar');
  assert.equal(r(0, 3.2), 'over');
  assert.equal(r(5, 1), 'wide');
});

test('barriera: blocca al centro, si aggira, si passa sotto se salta', () => {
  const ball = { x: 0, z: 20 };
  const go = (power, y, bend, jump, x = 1.9) =>
    resolveShot(createShot({ ball, target: { x, y }, power, bend, kind: 'freekick' }, quiet), createWall(ball, 1, 4, jump), still, () => 0.99).result;
  assert.equal(go(0.6, 1, 0, 0), 'wall');
  assert.equal(go(0.6, 1, 0.25, 0, 3), 'goal');
  assert.equal(go(0.05, 2.1, 0, 0), 'goal');
  assert.equal(go(0.6, BALL_R, 0, 0), 'wall');
  assert.equal(go(0.6, BALL_R, 0, 0.5), 'goal');
});

// Giocatore simulato: mira agli angoli con un errore umano della mano.
function conversion(kind, d, n = 4000) {
  const rng = mulberry(42);
  let goals = 0;
  for (let i = 0; i < n; i++) {
    const s = setupShot(kind, d, rng);
    const side = kind === 'penalty' ? (rng() < 0.5 ? -1 : 1) : (s.wall ? -Math.sign(s.keeperX) : 1);
    const err = () => (rng() + rng() + rng() - 1.5) * 0.9;
    const over = kind === 'freekick' && rng() < 0.5;
    const target = { x: side * 2.85 + err() - s.wind * 0.35, y: Math.max(0.36, (over ? 1.9 : 1.2) + err() * 0.7) };
    const power = clamp((over ? 0.2 : 0.6) + err() * 0.2, 0, 1);
    const shot = createShot({ ball: s.ball, target, power, bend: over ? 0 : side * 0.2, kind, wind: s.wind }, rng);
    const k = planKeeper(shot, s.keeperX, s.skill, rng);
    if (resolveShot(shot, s.wall, k, rng).result === 'goal') goals++;
  }
  return goals / n;
}

test('la difficoltà è progressiva ma mai impossibile', () => {
  for (const kind of ['penalty', 'freekick']) {
    const c = [0, 0.25, 0.5, 0.75, 1].map((d) => conversion(kind, d));
    console.log(kind, c.map((v) => (v * 100).toFixed(0) + '%').join(' '));
    for (let i = 1; i < c.length; i++) assert.ok(c[i] < c[i - 1] + 0.01, `${kind}: ${c}`);
    assert.ok(c[0] > 0.6, `inizio troppo duro: ${c[0]}`);
    assert.ok(c.at(-1) > 0.2 && c.at(-1) < 0.6, `finale sbilanciato: ${c.at(-1)}`);
  }
});

test('un tiro centrale lento viene parato dai portieri forti', () => {
  const rng = mulberry(7);
  let saved = 0;
  for (let i = 0; i < 500; i++) {
    const shot = createShot({ ball: { x: 0, z: 11 }, target: { x: 0.8, y: 1 }, power: 0.1, kind: 'penalty' }, rng);
    if (resolveShot(shot, null, planKeeper(shot, 0, keeperSkill('penalty', 1), rng), rng).result === 'save') saved++;
  }
  assert.ok(saved > 400, `parate: ${saved}`);
});

test('livelli e stelle', () => {
  assert.equal(LEVELS.length, 12);
  assert.ok(endlessDifficulty(0) === 0 && endlessDifficulty(40) > 0.9);
  assert.deepEqual([2, 3, 4, 5].map((g) => stars(g, 3)), [0, 1, 2, 3]);
  for (let i = 0; i < 300; i++) assert.ok(setupShot('freekick', i / 300).ball.z > 17);
});
