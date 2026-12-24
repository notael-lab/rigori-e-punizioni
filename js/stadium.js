// Stadio, prato, porta, pubblico e luci.
import * as T from '../vendor/three.min.js';
import { GOAL_W, GOAL_H, mulberry } from './physics.js';

export const THEMES = {
  day: {
    sky: ['#2f6fb8', '#a9cbe6', '#dfe9ee'], sun: '#fff3dc', sunI: 4.2, sunPos: [-26, 34, 16], fill: 0, hemi: 1.0, hemiC: ['#bcd9f5', '#4d6a3a'],
    env: 0.55, fog: '#c3d3dc', exposure: 0.82, lamps: 0, crowd: 0.8, clouds: 0.75,
  },
  sunset: {
    sky: ['#31406f', '#d98d63', '#f6c48a'], sun: '#ffc795', sunI: 4.6, sunPos: [-32, 22, 15], fill: 0, hemi: 1.7, hemiC: ['#b3b4d8', '#5a6a44'],
    env: 0.7, fog: '#b98f7d', exposure: 0.95, lamps: 0.55, crowd: 0.55, clouds: 0.9,
  },
  night: {
    sky: ['#04060d', '#0a1122', '#18223a'], sun: '#eef4ff', sunI: 3.7, sunPos: [-24, 30, 14], fill: 2.4, hemi: 0.6, hemiC: ['#8ea6d8', '#7d8c6c'],
    env: 0.3, fog: '#16233a', exposure: 0.95, lamps: 1, crowd: 0.4, clouds: 0.12,
  },
};

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new T.CanvasTexture(c); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; return t; };

// Righe del campo calcolate nello shader: nitide a ogni distanza.
const LINES = /* glsl */ `
float band(float d, float w){ float f = fwidth(d) + 1e-4; return 1.0 - smoothstep(w - f, w + f, abs(d)); }
float seg(float v, float a, float b){ return step(a, v) * step(v, b); }
float pitchLines(vec2 p){
  float ax = abs(p.x), w = 0.06, l = 0.0;
  l = max(l, band(p.y, w) * step(ax, 34.0));
  l = max(l, band(p.y - 5.5, w) * step(ax, 9.22));
  l = max(l, band(ax - 9.16, w) * seg(p.y, 0.0, 5.56));
  l = max(l, band(p.y - 16.5, w) * step(ax, 20.22));
  l = max(l, band(ax - 20.16, w) * seg(p.y, 0.0, 16.56));
  l = max(l, band(ax - 34.0, w) * step(0.0, p.y));
  float r = length(p - vec2(0.0, 11.0));
  l = max(l, 1.0 - smoothstep(0.10, 0.12, r));
  l = max(l, band(r - 9.15, w) * step(16.5, p.y));
  return l;
}`;

function grassTile() {
  const S = 1024, [c, g] = canvas(S, S), [b, h] = canvas(S, S), rng = mulberry(3);
  g.fillStyle = '#1d3410'; g.fillRect(0, 0, S, S); h.fillStyle = '#202020'; h.fillRect(0, 0, S, S);
  g.lineCap = h.lineCap = 'round';
  for (let i = 0; i < 26000; i++) {
    const x = rng() * S, y = rng() * S, a = rng() * 6.283, l = 9 + rng() * 20, k = i / 26000;
    const hue = 78 + rng() * 26, dry = rng() < 0.05;
    const col = dry ? `hsl(52 38% ${30 + rng() * 18}%)` : `hsl(${hue} ${38 + rng() * 22}% ${11 + k * 17 + rng() * 9}%)`;
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l, w = 1.3 + rng() * 1.7;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const X = x + ox, Y = y + oy;
      if (X < -40 || X > S + 40 || Y < -40 || Y > S + 40) continue;
      for (const [q, style] of [[g, col], [h, `rgb(${60 + k * 170},${60 + k * 170},${60 + k * 170})`]]) {
        q.strokeStyle = style; q.lineWidth = w; q.beginPath(); q.moveTo(X, Y);
        q.quadraticCurveTo(X + dx * 0.5 + dy * 0.15, Y + dy * 0.5 - dx * 0.15, X + dx, Y + dy); q.stroke();
      }
    }
  }
  return [tex(c), tex(b, false)];
}

function makePitch(aniso) {
  const [map, bump] = grassTile();
  for (const t of [map, bump]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = aniso; t.repeat.set(110, 90); }
  const m = new T.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.88, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position,1.0)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP;\n${LINES}
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `
      vec3 g1 = texture2D(map, vMapUv).rgb, g2 = texture2D(map, vMapUv.yx * 0.37 + 0.3).rgb;
      vec3 gr = mix(g1, g2, 0.38);
      float mow = smoothstep(-0.04, 0.04, sin(vP.y * 3.14159 / 5.5));
      float patchy = vn(vP * 0.35) * 0.6 + vn(vP * 1.7) * 0.4;
      gr *= mix(0.9, 1.14, mow) * mix(0.86, 1.12, patchy);
      float worn = smoothstep(2.6, 0.0, length((vP - vec2(0.0, 0.7)) * vec2(0.55, 1.5))) * vn(vP * 5.0);
      gr = mix(gr, vec3(0.16, 0.11, 0.055), worn * 0.45);
      float ln = pitchLines(vP) * (0.72 + 1.6 * g1.g) * (0.86 + 0.14 * vn(vP * 9.0));
      gr = mix(gr, vec3(0.80, 0.83, 0.78), clamp(ln, 0.0, 0.93));
      diffuseColor.rgb *= gr;`);
  };
  const p = new T.Mesh(new T.PlaneGeometry(110, 90), m);
  p.rotation.x = -Math.PI / 2; p.position.set(0, 0, 32); p.receiveShadow = true;
  return p;
}

/** Fili d'erba veri attorno alla palla. */
function makeBlades(count) {
  const pos = [], col = [], nor = [], rng = mulberry(9);
  for (let b = 0; b < 7; b++) {
    const a = rng() * 6.28, x = (rng() - 0.5) * 0.09, z = (rng() - 0.5) * 0.09, w = 0.0022 + rng() * 0.0016, h = 0.02 + rng() * 0.016, lx = (rng() - 0.5) * 0.026, lz = (rng() - 0.5) * 0.026;
    const cx = Math.cos(a) * w, cz = Math.sin(a) * w;
    pos.push(x - cx, 0, z - cz, x + cx, 0, z + cz, x + lx, h, z + lz);
    const s = 0.8 + rng() * 0.5;
    col.push(0.03, 0.065, 0.018, 0.03, 0.065, 0.018, 0.13 * s, 0.24 * s, 0.055 * s);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new T.BufferGeometry();
  for (const [n, a] of [['position', pos], ['color', col], ['normal', nor]]) g.setAttribute(n, new T.BufferAttribute(new Float32Array(a), 3));
  const m = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.75, envMapIntensity: 0.6 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP; varying float vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=(modelMatrix*instanceMatrix*vec4(position,1.0)).xz; vT=position.y/0.03;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP; varying float vT;\n${LINES}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= mix(0.9, 1.14, smoothstep(-0.04, 0.04, sin(vP.y * 3.14159 / 5.5)));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8,0.83,0.78), pitchLines(vP) * clamp(vT * 0.6 + 0.2, 0.0, 0.75));`);
  };
  const mesh = new T.InstancedMesh(g, m, count);
  mesh.receiveShadow = true; mesh.frustumCulled = false;
  const o = new T.Object3D();
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(rng()) , a = rng() * 6.283, q = r ** 1.25;
    o.position.set(Math.cos(a) * q * 3.6, 0, Math.sin(a) * q * 5);
    o.rotation.y = rng() * 6.28; o.scale.setScalar(1.15 - 0.75 * r * r); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
  }
  return mesh;
}

// --- porta e rete ---------------------------------------------------------
function makeGoal() {
  const grp = new T.Group();
  const white = new T.MeshPhysicalMaterial({ color: '#f1f3f3', roughness: 0.28, clearcoat: 0.6 });
  const grey = new T.MeshStandardMaterial({ color: '#7e858a', roughness: 0.4, metalness: 0.6 });
  const bar = (a, b, r, m) => {
    const d = new T.Vector3().subVectors(b, a), c = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 20), m);
    c.position.copy(a).addScaledVector(d, 0.5); c.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    c.castShadow = c.receiveShadow = true; grp.add(c);
  };
  const v = (x, y, z) => new T.Vector3(x, y, z), W = GOAL_W / 2 + 0.06, H = GOAL_H + 0.06, D = 1.9;
  for (const s of [-1, 1]) {
    bar(v(s * W, 0, 0), v(s * W, H + 0.06, 0), 0.06, white);
    bar(v(s * (W + 0.35), 0, -D - 0.8), v(s * (W + 0.35), 2.9, -D - 0.8), 0.04, grey);
    bar(v(s * W, H, 0), v(s * (W + 0.35), 2.9, -D - 0.8), 0.006, grey);
    bar(v(s * W, 0.02, 0), v(s * W, 0.02, -D), 0.025, white);
  }
  bar(v(-W, H, 0), v(W, H, 0), 0.06, white); bar(v(-W, 0.02, -D), v(W, 0.02, -D), 0.025, white);

  // Rete: griglie di segmenti; il fondo si gonfia all'impatto.
  const P = [];
  const grid = (nu, nv, f) => {
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      if (i < nu) P.push(...f(i / nu, j / nv), ...f((i + 1) / nu, j / nv));
      if (j < nv) P.push(...f(i / nu, j / nv), ...f(i / nu, (j + 1) / nv));
    }
  };
  const sag = (u) => -0.05 * Math.sin(u * Math.PI);
  grid(62, 21, (u, w) => [(u * 2 - 1) * W, w * H * 0.985, -D + 0.12 * Math.sin(w * Math.PI) * 0.5]);
  grid(62, 16, (u, w) => [(u * 2 - 1) * W, H - 0.015 * w * w + sag(w), -w * D]);
  for (const s of [-1, 1]) grid(16, 21, (u, w) => [s * W, w * H * 0.985, -u * D]);
  const base = new Float32Array(P), geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(base.slice(), 3).setUsage(T.DynamicDrawUsage));
  const mat = new T.LineBasicMaterial({ color: '#eef2f4', transparent: true, opacity: 0.55 });
  const net = new T.LineSegments(geo, mat); net.frustumCulled = false; grp.add(net);
  let hit = null;
  return {
    group: grp, netMaterial: mat,
    impact(p, power) { hit = { x: p.x, y: p.y, z: p.z, power, t: 0 }; },
    update(dt) {
      if (!hit) return;
      hit.t += dt;
      const a = geo.attributes.position.array, k = hit.power * Math.exp(-hit.t * 2.6) * (0.35 + 0.65 * Math.cos(hit.t * 13)) * Math.min(1, hit.t * 22);
      for (let i = 0; i < a.length; i += 3) {
        const dx = base[i] - hit.x, dy = base[i + 1] - hit.y, dz = base[i + 2] + 1.9;
        const w = Math.exp(-(dx * dx + dy * dy) / 0.85 - dz * dz * 1.2);
        a[i + 2] = base[i + 2] - k * w; a[i + 1] = base[i + 1] + k * w * 0.1;
      }
      geo.attributes.position.needsUpdate = true;
      if (hit.t > 2.2) hit = null;
    },
  };
}

// --- pubblico ---------------------------------------------------------------
const COLS = 8, ROWS = 4;
function crowdAtlas() {
  const cw = 128, ch = 192, [c, g] = canvas(COLS * cw, ROWS * ch), rng = mulberry(21);
  const skins = ['#d9a98a', '#c68f6c', '#e3bb9d', '#8c5a3c', '#5d3a27', '#cf9c7c'];
  const tops = ['#1b2335', '#6d1a24', '#1d2024', '#8f9192', '#2b3d53', '#45494f', '#14365f', '#7d6f55', '#8a2530', '#a8a49c', '#24382c', '#101216', '#2a2d33', '#5c4636'];
  const hairs = ['#1b1512', '#3a2618', '#5a4028', '#8d8781', '#0e0c0b', '#7a5530'];
  const pick = (a) => a[Math.floor(rng() * a.length)];
  for (let r = 0; r < ROWS; r++) for (let i = 0; i < COLS; i++) {
    const up = r >= 2, skin = pick(skins), top = pick(tops), cx = i * cw + 64, y0 = r * ch;
    g.save(); g.beginPath(); g.rect(i * cw, y0, cw, ch); g.clip(); g.filter = 'blur(1.1px)';
    const shade = (y1, y2, col) => { const q = g.createLinearGradient(0, y0 + y1, 0, y0 + y2); q.addColorStop(0, col); q.addColorStop(1, '#0b0c10'); return q; };
    const sk = shade(60, 260, skin), tp = shade(90, 260, top);
    g.lineCap = 'round'; g.lineWidth = 17;
    // seggiolino
    g.fillStyle = '#10243f'; g.fillRect(cx - 38, y0 + 118, 76, 74);
    for (const s of [-1, 1]) {
      const ex = cx + s * (up ? 42 : 36), ey = y0 + (up ? 78 : 146), hx = cx + s * (up ? 34 + rng() * 14 : 10 + rng() * 12), hy = y0 + (up ? 22 + rng() * 16 : 158);
      g.strokeStyle = tp; g.beginPath(); g.moveTo(cx + s * 26, y0 + 106); g.lineTo(ex, ey); g.lineTo((ex + hx) / 2, (ey + hy) / 2); g.stroke();
      g.strokeStyle = sk; g.lineWidth = 11; g.beginPath(); g.moveTo((ex + hx) / 2, (ey + hy) / 2); g.lineTo(hx, hy); g.stroke(); g.lineWidth = 17;
    }
    g.fillStyle = tp; g.beginPath(); g.moveTo(cx - 29, y0 + 192); g.bezierCurveTo(cx - 34, y0 + 140, cx - 40, y0 + 104, cx - 11, y0 + 91); g.lineTo(cx + 11, y0 + 91); g.bezierCurveTo(cx + 40, y0 + 104, cx + 34, y0 + 140, cx + 29, y0 + 192); g.fill();
    { const q = g.createLinearGradient(cx - 36, 0, cx + 36, 0); q.addColorStop(0, 'rgba(255,255,255,.10)'); q.addColorStop(0.45, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.5)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = q; g.fillRect(cx - 40, y0 + 88, 80, 104); g.globalCompositeOperation = 'source-over'; }
    if (rng() < 0.35) { g.fillStyle = pick(['#c9a227', '#b3202e', '#e8e8e8', '#0f4a8a']); g.fillRect(cx - 17, y0 + 86, 34, 9); g.fillRect(cx + 2, y0 + 92, 10, 44); }
    g.fillStyle = sk; g.fillRect(cx - 7, y0 + 78, 14, 16); g.beginPath(); g.ellipse(cx, y0 + 64, 15, 20, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(cx + 7, y0 + 67, 8, 16, 0, 0, 7); g.fill();
    g.fillStyle = pick(hairs); g.beginPath(); g.ellipse(cx, y0 + 55, 16.5, 14, 0, Math.PI, 0); g.fill(); g.fillRect(cx - 15, y0 + 52, 4, 12); g.fillRect(cx + 11, y0 + 52, 4, 12);
    g.fillStyle = 'rgba(20,10,8,.55)'; g.fillRect(cx - 8, y0 + 61, 5, 2.5); g.fillRect(cx + 3, y0 + 61, 5, 2.5); g.fillRect(cx - 4, y0 + 74, 8, up ? 4 : 1.6);
    g.restore();
  }
  const t = tex(c); t.anisotropy = 4; return t;
}

function makeStands() {
  const grp = new T.Group(), rng = mulberry(5), uni = { uTime: { value: 0 }, uCheer: { value: 0 }, uLight: { value: 1 } };
  const concrete = new T.MeshStandardMaterial({ color: '#565c64', roughness: 0.95 });
  const dark = new T.MeshStandardMaterial({ color: '#39414c', roughness: 0.8 });
  const seats = [];
  // tribune: [origine x, z, direzione lungo, lunghezza, rotazione]
  const add = (cx, cz, len, rot, tiers) => {
    const s = new T.Group(); s.position.set(cx, 0, cz); s.rotation.y = rot; grp.add(s);
    let y = 0.9, z = 0;
    for (const rows of tiers) {
      const rise = 0.46, dep = 0.82;
      const front = new T.Mesh(new T.BoxGeometry(len, 1.0, 0.18), dark); front.position.set(0, y + 0.1, -z + 0.45); s.add(front);
      for (let r = 0; r < rows; r++) {
        const step = new T.Mesh(new T.BoxGeometry(len, rise, dep), concrete); step.position.set(0, y + r * rise - rise / 2, -(z + r * dep) - dep / 2); s.add(step);
        for (let x = -len / 2 + 0.4; x < len / 2 - 0.3; x += 0.56) {
          if (Math.abs(((x + 400) % 13) - 6.5) < 0.6 || rng() < 0.06) continue;
          seats.push([cx + Math.cos(rot) * (x + rng() * 0.1) + Math.sin(rot) * -(z + r * dep + 0.3), y + r * rise, cz - Math.sin(rot) * x + Math.cos(rot) * -(z + r * dep + 0.3), rot]);
        }
      }
      y += rows * rise + 1.7; z += rows * dep - 1.6;
    }
    const back = new T.Mesh(new T.BoxGeometry(len, y + 3, 0.5), dark); back.position.set(0, (y + 3) / 2, -z - 3.2); s.add(back);
    const roof = new T.Mesh(new T.BoxGeometry(len + 2, 0.5, z * 0.92), dark); roof.position.set(0, y + 2.5, -z * 0.56 - 1); roof.rotation.x = 0.07; s.add(roof);
    for (let x = -len / 2 + 3; x < len / 2; x += 7) { const t = new T.Mesh(new T.BoxGeometry(0.22, 0.9, z * 0.9), concrete); t.position.set(x, y + 1.9, -z * 0.56 - 1); t.rotation.x = 0.07; s.add(t); }
    return { s, roofY: y + 1.9, roofZ: -z * 0.8 - 1 };
  };
  const main = add(0, -9.5, 78, 0, [14, 15]);
  add(-47, 24, 76, Math.PI / 2, [13, 13]); add(47, 24, 76, -Math.PI / 2, [13, 13]);

  const geo = new T.PlaneGeometry(0.66, 1.0); geo.translate(0, 0.54, 0);
  const mat = new T.MeshBasicMaterial({ map: crowdAtlas(), alphaTest: 0.42 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aP; uniform float uTime,uCheer; varying float vShade;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        float ex = step(aP.z, uCheer);
        float row = floor(aP.y * 2.0) + (ex > 0.5 ? 0.0 : 2.0);
        vMapUv = (uv * 0.9 + 0.05 + vec2(floor(aP.x * 8.0), row)) / vec2(8.0, 4.0); vShade = aP.w;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float e2 = step(aP.z, uCheer);
        transformed.y += e2 * (0.18 + 0.2 * abs(sin(uTime * (6.0 + aP.x * 3.0) + aP.y * 20.0)));
        transformed.x += 0.02 * sin(uTime * (0.8 + aP.y) + aP.x * 40.0);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLight; varying float vShade;').replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv, 1.1);\ndiffuseColor.rgb *= uLight * vShade;');
  };
  const n = seats.length, crowd = new T.InstancedMesh(geo, mat, n), o = new T.Object3D(), ap = new Float32Array(n * 4);
  seats.forEach(([x, y, z, rot], i) => {
    o.position.set(x, y - 0.1, z); o.rotation.y = rot; o.scale.set(rng() < 0.5 ? -1 : 1, 0.92 + rng() * 0.16, 1); o.updateMatrix(); crowd.setMatrixAt(i, o.matrix);
    ap.set([rng(), rng(), rng() * 0.95 + 0.04, 0.55 + rng() * 0.55], i * 4);
  });
  geo.setAttribute('aP', new T.InstancedBufferAttribute(ap, 4));
  mat.side = T.DoubleSide; crowd.frustumCulled = false; grp.add(crowd);

  // fari sul bordo della copertura
  const [gc, gg] = canvas(128, 128), q = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.12, 'rgba(235,243,255,.55)'); q.addColorStop(0.4, 'rgba(190,215,255,.12)'); q.addColorStop(1, 'rgba(160,190,255,0)');
  gg.fillStyle = q; gg.fillRect(0, 0, 128, 128);
  const glowM = new T.SpriteMaterial({ map: tex(gc), blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false });
  const lampM = new T.MeshBasicMaterial({ color: '#ffffff', fog: false });
  const lamps = new T.Group(); grp.add(lamps);
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 8.6;
    for (let k = 0; k < 4; k++) { const b = new T.Mesh(new T.PlaneGeometry(0.62, 0.42), lampM); b.position.set(x + (k - 1.5) * 0.8, main.roofY - 0.35, -9.5 + main.roofZ + 0.4); lamps.add(b); }
    const s = new T.Sprite(glowM); s.position.set(x, main.roofY - 0.35, -9.2 + main.roofZ + 0.6); s.scale.setScalar(7); lamps.add(s);
  }
  return { group: grp, uni, glowM, lampM, lamps };
}

function makeBoards() {
  const [c, g] = canvas(4096, 128);
  const ads = [['GAZZOSA FRIZZI', '#b3121d', '#fff'], ['BAR CENTRALE', '#0c2f6b', '#ffd34d'], ['PIZZERIA DA GINO', '#f2f2ee', '#0a6b3a'], ['FERRAMENTA BIANCHI', '#101418', '#ff7a1a'], ['GELATERIA AURORA', '#f6c21c', '#25190a'], ['OFFICINA ROSSI', '#0b5a52', '#fff']];
  let x = 0; const w = 4096 / ads.length;
  for (const [t, bg, fg] of ads) {
    g.fillStyle = bg; g.fillRect(x, 0, w + 1, 128); g.fillStyle = fg; g.font = '700 84px "Archivo Narrow"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + w / 2, 68, w - 50); x += w;
  }
  const t = tex(c); t.wrapS = T.RepeatWrapping; t.anisotropy = 8; t.repeat.x = 1.55;
  const mat = new T.MeshBasicMaterial({ map: t }), grp = new T.Group();
  const b = (len, x0, z, r) => {
    const m = new T.Mesh(new T.PlaneGeometry(len, 0.95), mat); m.position.set(x0, 0.5, z); m.rotation.y = r; grp.add(m);
    const k = new T.Mesh(new T.BoxGeometry(len, 1.0, 0.12), new T.MeshStandardMaterial({ color: '#0c0e11' })); k.position.set(x0 - Math.sin(r) * 0.08, 0.5, z - Math.cos(r) * 0.08); k.rotation.y = r; grp.add(k);
  };
  b(72, 0, -6.2, 0); b(64, -40, 26, Math.PI / 2); b(64, 40, 26, -Math.PI / 2);
  return { group: grp, tex: t, mat };
}

function makeSky() {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { a: { value: new T.Color() }, b: { value: new T.Color() }, c: { value: new T.Color() }, cl: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 a,b,c; uniform float cl;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fb(vec2 p){ float s=0.0,k=0.5; for(int i=0;i<5;i++){ s+=k*n(p); p=p*2.07+3.1; k*=0.5; } return s; }
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.0);
        vec3 s=mix(c,b,smoothstep(0.0,0.22,y)); s=mix(s,a,smoothstep(0.15,0.75,y));
        vec2 q=v.xz/(y+0.18)*1.6; float k=smoothstep(0.48,0.78,fb(q)+0.18*fb(q*3.0))*smoothstep(0.02,0.2,y);
        s=mix(s,mix(c,vec3(1.0),0.55),k*cl);
        gl_FragColor=vec4(s,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(new T.SphereGeometry(180, 32, 20), m);
}

export class Stadium {
  constructor(renderer, scene, quality) {
    this.renderer = renderer; this.scene = scene;
    this.sky = makeSky(); this.goal = makeGoal(); this.stands = makeStands(); this.boards = makeBoards();
    this.pitch = makePitch(renderer.capabilities.getMaxAnisotropy());
    this.blades = makeBlades(quality ? 26000 : 13000);
    scene.add(this.sky, this.pitch, this.blades, this.goal.group, this.stands.group, this.boards.group);
    this.hemi = new T.HemisphereLight(); scene.add(this.hemi);
    const light = (size) => {
      const l = new T.DirectionalLight(); l.castShadow = true; l.shadow.mapSize.set(size, size);
      Object.assign(l.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 90 });
      l.shadow.bias = -0.0004; l.shadow.normalBias = 0.05; l.shadow.radius = 4; l.shadow.intensity = 0.72; scene.add(l, l.target); return l;
    };
    this.sun = light(quality ? 2048 : 1024); this.fill = light(1024);
    this.cheer = 0;
  }

  setTheme(name) {
    if (this.theme === name) return;
    this.theme = name;
    const t = THEMES[name], u = this.sky.material.uniforms;
    u.a.value.set(t.sky[0]); u.b.value.set(t.sky[1]); u.c.value.set(t.sky[2]); u.cl.value = t.clouds;
    this.sun.color.set(t.sun); this.sun.intensity = t.sunI;
    this.fill.color.set('#dbe6ff'); this.fill.intensity = t.fill; this.fill.visible = t.fill > 0;
    this.hemi.color.set(t.hemiC[0]); this.hemi.groundColor.set(t.hemiC[1]); this.hemi.intensity = t.hemi;
    this.scene.fog = new T.Fog(t.fog, name === 'night' ? 22 : 45, name === 'night' ? 150 : 260);
    this.renderer.toneMappingExposure = t.exposure;
    this.stands.uni.uLight.value = t.crowd;
    this.stands.lamps.visible = t.lamps > 0; this.stands.glowM.opacity = t.lamps * 0.8;
    this.boards.mat.color.setScalar(name === 'night' ? 1.0 : 0.85);
    // riflessi: cattura il cielo e quattro pannelli luminosi
    const env = new T.Scene(), dome = this.sky.clone(); dome.scale.setScalar(0.5); env.add(dome);
    const floor = new T.Mesh(new T.PlaneGeometry(160, 160), new T.MeshBasicMaterial({ color: '#22381a' })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2; env.add(floor);
    const pm = new T.MeshBasicMaterial({ color: new T.Color(t.sun).multiplyScalar(name === 'night' ? 26 : 10) });
    for (const [x, z] of name === 'night' ? [[-30, 20], [30, 20], [-30, -30], [30, -30]] : [[t.sunPos[0], t.sunPos[2]]]) {
      const p = new T.Mesh(new T.PlaneGeometry(14, 7), pm); p.position.set(x, 26, z); p.lookAt(0, 0, 0); env.add(p);
    }
    const g = new T.PMREMGenerator(this.renderer); this.scene.environment?.dispose?.();
    this.scene.environment = g.fromScene(env, 0.02).texture; this.scene.environmentIntensity = t.env; g.dispose();
  }

  focus(ball) {
    this.blades.position.set(ball.x, 0, ball.z);
    const t = THEMES[this.theme], cz = ball.z * 0.45;
    this.sun.target.position.set(ball.x * 0.5, 0, cz); this.sun.position.set(ball.x * 0.5 + t.sunPos[0], t.sunPos[1], cz + t.sunPos[2]);
    this.fill.target.position.copy(this.sun.target.position); this.fill.position.set(ball.x * 0.5 + 27, 28, cz + 6);
  }

  update(dt, time) {
    this.cheer = Math.max(0.03, this.cheer - dt * 0.22);
    this.stands.uni.uTime.value = time; this.stands.uni.uCheer.value = Math.min(1, this.cheer);
    this.boards.tex.offset.x = (time * 0.012) % 1;
    this.goal.update(dt);
  }
}
