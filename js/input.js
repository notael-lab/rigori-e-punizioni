// Tiro con uno swipe: fine del gesto = bersaglio, velocità = potenza, curva = effetto.
import { clamp } from './physics.js';

/** Analizza i punti {x, y, t} (px, ms). Restituisce null se il gesto è troppo corto. */
export function readSwipe(pts, height) {
  if (pts.length < 2) return null;
  const a = pts[0], b = pts.at(-1), dx = b.x - a.x, dy = b.y - a.y, chord = Math.hypot(dx, dy);
  if (chord < height * 0.09 || dy > -height * 0.04) return null;
  let bow = 0, len = 0;
  pts.forEach((p, i) => {
    const o = (-dy * (p.x - a.x) + dx * (p.y - a.y)) / chord; // > 0: l'arco passa a destra
    if (Math.abs(o) > Math.abs(bow)) bow = o;
    if (i) len += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y);
  });
  const speed = len / height / (Math.max(30, b.t - a.t) / 1000);
  return { end: b, bend: bow / chord, power: clamp((speed - 0.45) / 2.6, 0, 1) };
}

export function bindSwipe(canvas, { enabled, onShot, onWeak }) {
  const g = canvas.getContext('2d'); let pts = null, id = null, fade = 0;
  const size = () => { const d = Math.min(devicePixelRatio || 1, 2); canvas.width = innerWidth * d; canvas.height = innerHeight * d; g.setTransform(d, 0, 0, d, 0, 0); };
  addEventListener('resize', size); size();
  const pt = (e) => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  canvas.addEventListener('pointerdown', (e) => { if (!enabled() || id !== null) return; id = e.pointerId; canvas.setPointerCapture(id); pts = [pt(e)]; fade = 1; });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const list = e.getCoalescedEvents?.(); for (const q of list?.length ? list : [e]) pts.push(pt(q));
    // la potenza conta da quando il dito parte davvero
    if (Math.hypot(pts.at(-1).x - pts[0].x, pts.at(-1).y - pts[0].y) < 10) pts = [pts[0], pts.at(-1)].map((p, i, a) => ({ ...p, t: a[1].t }));
  });
  const end = (e) => {
    if (e.pointerId !== id) return; id = null;
    if (e.type === 'pointercancel') { pts = null; return; }
    pts.push(pt(e)); const s = readSwipe(pts, innerHeight); if (!enabled()) return; if (s) onShot(s); else onWeak();
  };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  return (dt) => {
    g.clearRect(0, 0, innerWidth, innerHeight); if (!pts || fade <= 0) return;
    if (id === null) fade -= dt * 3.2;
    g.lineCap = 'round'; const n = pts.length;
    for (let i = 1; i < n; i++) { const k = i / n; g.strokeStyle = `rgba(255,255,255,${Math.max(0, fade) * k * 0.85})`; g.lineWidth = 1 + k * 5; g.beginPath(); g.moveTo(pts[i - 1].x, pts[i - 1].y); g.lineTo(pts[i].x, pts[i].y); g.stroke(); }
  };
}
