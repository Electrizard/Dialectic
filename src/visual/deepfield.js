// Round five: what the camera passes on its way out, shared by the endings of J, K and L.
//
// One rule keeps the pull-back continuous: everything is placed by the camera's distance D
// (1 when the debate ends, Dmax at the end) and nothing else. The debate, the singularity and
// every star are projected from the same D on every frame, so they cannot drift apart or
// move on separate clocks.

import { rng } from './vastness.js';

const RUN = 0.55;       // how far a star travels after it is passed, relative to its resting place

export const INK = [236, 230, 216];
export const COBALT = [176, 190, 246];
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/**
 * Stars the camera passes. Each lies at a depth Zs behind where the camera started (in units
 * of that starting distance) and has a place (u, v) in the final sky, as a fraction of the
 * screen. While the camera is still in front of it a star is unseen; once passed, it enters from
 * the edge of the frame and runs in along its line of perspective, slowing as it recedes, until
 * it is nearly at its place in the sky. Depths are spread evenly in log scale, so a fresh layer
 * streams in at every moment of the journey, and the final sky is evenly spread.
 */
export function passingStars(seed, n, { zmin = 1.04, zmax = 40, spread = 0 } = {}) {
  const r = rng(seed);
  return Array.from({ length: n }, () => ({
    Zs: Math.exp(lerp(Math.log(zmin), Math.log(zmax), r())),
    u: lerp(-spread, 1 + spread, r()), v: lerp(-spread, 1 + spread, r()),
    b: 0.18 + 0.82 * Math.pow(r(), 2.4),
    c: r() < 0.24 ? COBALT : INK,
  }));
}

/** Where a star is when the camera is at D: its offset from the vanishing point, and how far it still has to travel. */
export function starAt(st, D, Dmax, fin, w, h) {
  if (D <= st.Zs * 1.0006) return null;
  const ox = st.u * w - fin.x, oy = st.v * h - fin.y;
  const m = 1 + RUN * st.Zs / (D - st.Zs);
  return { x: ox * m, y: oy * m, m, r0: Math.hypot(ox, oy) };
}

/**
 * Draws the stars for camera distance D, each as a streak from where it was at D0 (a moment
 * earlier), so their speed is visible. `vp` is the vanishing point now, `fin` its final place.
 * `rot` turns the whole sky about the vanishing point; `bokeh` (0..1) draws the closest
 * stars as soft out-of-focus discs.
 */
export function drawStars(g, stars, { D, D0, Dmax, vp, fin, w, h, alpha = 1, rot = 0, bokeh = 0, clear = [24, 84] }) {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  g.lineCap = 'round';
  for (const st of stars) {
    const a = starAt(st, D, Dmax, fin, w, h);
    if (!a) continue;
    const X = vp.x + a.x * cs - a.y * sn, Y = vp.y + a.x * sn + a.y * cs;
    if (X < -60 || X > w + 60 || Y < -60 || Y > h + 60) continue;
    // Close stars are brighter and larger; the sky keeps clear around the singularity.
    const near = Math.min(1, (a.m - 1) / 5);
    const A = alpha * st.b * seg(a.r0, clear[0], clear[1]) * (0.62 + 0.38 * near);
    if (A < 0.004) continue;
    if (bokeh > 0 && a.m > 7) {
      const rr = Math.min(22, 1.2 + a.m * 0.32) * bokeh + 1;
      const k = seg(a.m, 7, 16) * bokeh;
      const grad = g.createRadialGradient(X, Y, 0, X, Y, rr);
      grad.addColorStop(0, rgba(st.c, A * (0.35 - 0.2 * k)));
      grad.addColorStop(0.7, rgba(st.c, A * 0.12 * k));
      grad.addColorStop(1, rgba(st.c, 0));
      g.fillStyle = grad;
      g.beginPath(); g.arc(X, Y, rr, 0, Math.PI * 2); g.fill();
      continue;
    }
    const size = 0.55 + st.b * 1.05 + Math.min(1.5, (a.m - 1) * 0.07);
    const b = starAt(st, D0, Dmax, fin, w, h);
    const bx = b ? vp.x + b.x * cs - b.y * sn : X + (X - vp.x) * 0.6;
    const by = b ? vp.y + b.x * sn + b.y * cs : Y + (Y - vp.y) * 0.6;
    g.strokeStyle = rgba(st.c, A);
    g.lineWidth = size;
    g.beginPath();
    g.moveTo(bx, by);
    g.lineTo(X + 0.01, Y);
    g.stroke();
  }
}

/**
 * The singularity once it is only a few pixels across. The WebGL ring cannot be drawn that
 * small, so this takes over smoothly (`alpha` is the hand-over): a black core, a fine ivory
 * ring and a faint cobalt atmosphere that never shrinks below a readable size.
 */
export function drawPoint(g, x, y, R, alpha = 1, { flare = 0 } = {}) {
  if (alpha <= 0.003) return;
  const rr = Math.max(R, 1.7);
  const halo = Math.max(rr * 4.2, 17);
  const atm = g.createRadialGradient(x, y, rr, x, y, halo);
  atm.addColorStop(0, `rgba(176, 190, 246, ${0.3 * alpha})`);
  atm.addColorStop(0.38, `rgba(120, 140, 230, ${0.075 * alpha})`);
  atm.addColorStop(1, 'rgba(58, 79, 184, 0)');
  g.fillStyle = atm;
  g.beginPath(); g.arc(x, y, halo, 0, Math.PI * 2); g.fill();
  if (flare > 0) {
    const L = 46 + rr * 18;
    const f = g.createLinearGradient(x - L, y, x + L, y);
    f.addColorStop(0, 'rgba(176, 190, 246, 0)');
    f.addColorStop(0.5, `rgba(200, 210, 250, ${0.22 * flare * alpha})`);
    f.addColorStop(1, 'rgba(176, 190, 246, 0)');
    g.fillStyle = f;
    g.fillRect(x - L, y - 0.5, L * 2, 1);
  }
  g.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
  g.strokeStyle = `rgba(236, 230, 216, ${0.92 * alpha})`;
  g.lineWidth = Math.min(1.5, Math.max(0.85, rr * 0.14));
  g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.stroke();
}

/**
 * How the singularity is drawn at a radius of R pixels: by WebGL while it is large enough, by
 * drawPoint below that, crossing over between 22 and 7 pixels. The halftone dots shrink with the
 * zoom and give way to the smooth glow as they approach a pixel.
 */
export function horizonStyle(base, R, s) {
  const webgl = seg(R, 7, 22);
  const dot = (base.dot || 5) * s;
  return {
    webgl,
    style: {
      ...base, speed: 0, scale: s, dot: Math.max(dot, 1),
      glow: (base.glow ?? 0.8) * webgl, core: (base.core ?? 1) * webgl,
      halftone: (base.halftone ?? 0.85) * seg(dot, 1.4, 3.4),
      dust: (base.dust ?? 0.6) * seg(s, 0.04, 0.35),
      // The field that was on screen recedes as a whole, instead of more of it coming into view.
      field: Math.hypot(window.innerWidth, window.innerHeight) * 0.9 * s,
      spread: Math.min(0.3, 46 / Math.max(R, 1)),
      sky: 0,
    },
  };
}

export const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.max(0, a).toFixed(3)})`;
