import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../vendor/three.min.js';
import { Net } from '../js/net.js';
import { BALL_R, G } from '../js/physics.js';

test('rete: si gonfia, ferma la palla in porta, la lascia cadere e torna a posto', () => {
  for (const [x, y, vx, vz] of [[1.5, 1.4, 2, -24], [-3.4, 0.4, -5, -28], [0, 2.2, 0, -18], [3, 2, 4, -30]]) {
    const net = new Net(), b = new Vector3(x, y, 0), v = new Vector3(vx, 0, vz); let bulge = 0, hit = 0;
    for (let k = 0; k < 60 * 5; k++) {
      for (let i = 0; i < 4; i++) { const h = 1 / 240; v.y -= G * h; hit = Math.max(hit, net.push(b, v, h, true)); b.addScaledVector(v, h); if (b.y < BALL_R) { b.y = BALL_R; v.y *= -0.5; v.x *= 0.99; v.z *= 0.99; } }
      net.update(1 / 60); for (let i = 2; i < net.p.length; i += 3) bulge = Math.max(bulge, net.base[i] - net.p[i]);
      assert.ok(b.z > -3 && Math.abs(b.x) < 4.5 && b.y < 3, `la palla buca la rete: ${b.toArray()}`);
    }
    assert.ok(hit > 10 && bulge > 0.15, `rete ferma: ${bulge}`);
    assert.ok(b.y < BALL_R + 0.02 && b.z < 0.3, `la palla non resta a terra in porta: ${b.toArray()}`);
    net.release(); for (let k = 0; k < 60 * 4; k++) net.update(1 / 60);
    assert.ok(net.p.every((p, i) => Math.abs(p - net.base[i]) < 0.03), 'la rete non torna a posto');
  }
});
