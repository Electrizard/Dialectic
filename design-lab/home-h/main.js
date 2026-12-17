import { mountHome } from '../shared/home-core.js';
import { resistance } from '../shared/pacing.js';
import { curveFrom, rng, drawSingularity, INK, COBALT, rgba } from '../shared/vastness.js';
import { clamp, seg, lerp, easeInOut } from '../shared/scroll.js';

/* The ending: recession.
   The clock runs out and nothing moves for a second. Then the camera pulls back along a
   straight line. The zoom is exponential: equal times give equal ratios of scale, and the
   rate itself accelerates, so the debate, then the black hole, then the space around them
   shrink faster and faster. Stars that were behind the viewer stream past and settle into a
   wide field. At about two-thousandth of the original scale the camera brakes hard, and
   what remains is a still sky with one small singularity near its centre. */

const SILENCE = 1.05;          // seconds of stillness after the cut
const PULL = 6.4;              // the pull back
const HOLD = 2.4;              // time with the final sky before "Watch again" appears
const ZMAX = 2400;             // final scale ratio
// Velocity in log-scale: slow at first, accelerating to a peak late, then a hard brake.
const curve = curveFrom(x => (x < 0.8 ? Math.pow(x / 0.8, 2.3) + 0.004 : Math.pow(Math.cos(((x - 0.8) / 0.2) * Math.PI / 2), 1.7)));
const logZ = te => curve(clamp((te - SILENCE) / PULL)) * Math.log(ZMAX);

/* Stars along the line of flight. Each star sits at depth Zs in front of the debate's plane
   (in units of the camera's starting distance) and is seen only once the camera has passed
   it. Depths are spread evenly in log scale, so there is always a fresh layer to stream in. */
const rand = rng(1709);
const STARS = Array.from({ length: 1100 }, () => {
  const Zs = Math.exp(lerp(Math.log(0.04), Math.log(ZMAX * 0.95), rand()));
  const b = 0.25 + 0.75 * Math.pow(rand(), 1.6);
  return { Zs, a: Math.sqrt(rand()) * 1.15, th: rand() * Math.PI * 2, b, c: rand() < 0.22 ? COBALT : INK };
});

function starAt(st, D, half) {
  if (D <= st.Zs * 1.0005) return null;
  const off = (st.a * half * st.Zs) / (D - st.Zs);
  return { x: Math.cos(st.th) * off, y: Math.sin(st.th) * off, q: st.Zs / (D - st.Zs) };
}

const ending = {
  duration: SILENCE + PULL + HOLD,
  start() {},
  reset({ plane, deep }) {
    plane.style.transform = ''; plane.style.opacity = '';
    deep.getContext('2d').clearRect(0, 0, deep.width, deep.height);
  },
  frame(te, c) {
    const { cosmos, plane, pivot: p, FIELD, W, H } = c;
    const w = W(), h = H();
    const x = clamp((te - SILENCE) / PULL);
    const L = logZ(te);
    const D = Math.exp(L);
    const s = 1 / D;
    // The vanishing point drifts from the void to the centre of the screen as we leave.
    const k = easeInOut(clamp(x * 1.8));
    const px = lerp(p.x, w / 2, k), py = lerp(p.y, h / 2, k);
    plane.style.transformOrigin = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
    plane.style.transform = `translate(${(px - p.x).toFixed(2)}px, ${(py - p.y).toFixed(2)}px) scale(${s.toFixed(6)})`;
    plane.style.opacity = clamp((s - 0.0016) / 0.006).toFixed(3);

    // The black hole shrinks with everything else. Below a dozen pixels the drawn glyph takes over.
    const Rv = p.R * s;
    const hand = seg(Rv, 3, 12);
    cosmos.setStyle({
      ...FIELD, speed: te >= SILENCE + PULL ? 0.12 : 0,
      glow: 0.85 * hand, core: hand, halftone: 0.82 * seg(Rv, 10, 46), spread: Math.min(0.3, 46 / Math.max(Rv, 1)),
      dust: lerp(0.62, 0.5, x), sky: 0,
    });
    cosmos.set({ x: px, y: py, radius: Math.max(Rv, 0.6), dissolve: 0, disperse: 0, fade: 1 }, true);

    const g = c.sizeDeep();
    g.clearRect(0, 0, w, h);
    if (x <= 0) return;
    // Stars, each drawn as a streak from where it was a moment ago.
    const half = Math.hypot(w, h) / 2;
    const D2 = Math.exp(logZ(te - 0.05));
    const fadeIn = seg(x, 0, 0.06);
    g.lineCap = 'round';
    for (const st of STARS) {
      const a = starAt(st, D, half);
      if (!a || Math.abs(a.x) > w || Math.abs(a.y) > h) continue;
      const size = 0.45 + Math.min(2.4, a.q * 0.9) * st.b;
      // Far stars stay faint; the space right around the singularity is kept clear.
      const alpha = fadeIn * st.b * Math.min(1, 0.16 + a.q * 0.9) * seg(Math.hypot(a.x, a.y), 14, 70);
      const b = starAt(st, D2, half);
      g.strokeStyle = rgba(st.c, alpha);
      g.lineWidth = size;
      g.beginPath();
      g.moveTo(px + (b ? b.x : a.x * 1.6), py + (b ? b.y : a.y * 1.6));
      g.lineTo(px + a.x + 0.01, py + a.y);
      g.stroke();
    }
    drawSingularity(g, px, py, Math.max(Rv, 1.8), 1 - hand);
  },
};

mountHome({ id: 'home-h', ending, pacing: resistance });
