import { mountHome } from '../shared/home-core.js';
import { momentum } from '../shared/pacing.js';
import { curveFrom, rng, drawSingularity, INK, COBALT, rgba } from '../shared/vastness.js';
import { clamp, seg, lerp, easeInOut, easeOut } from '../shared/scroll.js';
import { RAPID } from '../shared/data.js';

/* The ending: the accretion disc.
   The clock runs out and nothing moves. Then the page tips back in perspective, and the words
   of the debate condense around the black hole into a disc, ring inside ring, the inner rings
   turning faster, one side brighter where its matter turns toward us. The exchange has
   become what the singularity feeds on. The disc and the hole then drift away together, fast
   at first and decelerating for a long time, while the darkness fills with fainter and fainter
   stars and distant galaxies. At the end the disc is a glint of light across a point. */

const SILENCE = 1.2;
const TILT = 2.2;                         // the page tips back, from the end of the silence
const DISC_AT = 1.7;                      // words begin to condense into the disc
const PULL_AT = 3.9;                      // the drift away starts as the disc completes
const PULL = 7.8;
const HOLD = 2.4;
const ZMAX = 1800;
const TILT_DEG = 76;
const COS = Math.cos(TILT_DEG * Math.PI / 180);
// Velocity in log-scale: quick to leave, then a long deceleration into stillness.
const curve = curveFrom(x => Math.pow(x, 1.5) * Math.pow(1 - x, 2.1) + 0.002);
// The disc's own time: it turns, and comes to rest as the drift ends.
const discTime = te => 7.5 * (1 - Math.pow(1 - seg(te, DISC_AT, PULL_AT + PULL + 0.4), 2));

/* The deep field: stars by magnitude, brightest first, then fainter and fainter as the scale
   grows; a few galaxies appear last. Positions are fractions of the screen. */
const rand = rng(4471);
const FIELD_STARS = Array.from({ length: 1500 }, () => ({ u: rand(), v: rand(), m: Math.pow(rand(), 0.7), c: rand() < 0.18 ? COBALT : INK }));
const GALAXIES = Array.from({ length: 16 }, () => ({ u: 0.06 + rand() * 0.88, v: 0.06 + rand() * 0.88, r: 3 + rand() * 9, k: 0.25 + rand() * 0.45, a: rand() * Math.PI, m: 0.55 + rand() * 0.4 }));

/* The disc: the transcript's words, in order, laid around concentric rings. Built once the
   size of the black hole at the cut is known. */
const WORDS = RAPID.turns.flatMap(t => t.text.split(/\s+/).map(w => ({ w, side: t.side })));
let disc = null;
function buildDisc(g, R, outer) {
  const rings = [];
  const N = 15;
  let k = 0;
  for (let i = 0; i < N; i++) {
    const r = R * 1.32 * Math.pow(outer / (R * 1.32), i / (N - 1));
    const fs = clamp(r * 0.034, 10, 19);
    g.font = `400 ${fs}px "Cormorant Garamond", Georgia, serif`;
    const gap = fs * 0.42;
    const words = [];
    let arc = 0;
    const circ = 2 * Math.PI * r;
    while (arc < circ - fs * 2) {
      const wd = WORDS[k % WORDS.length]; k++;
      const ww = g.measureText(wd.w).width;
      if (arc + ww > circ) break;
      words.push({ ...wd, ww, a: (arc + ww / 2) / r });
      arc += ww + gap;
    }
    rings.push({ r, fs, words, phase: rand() * Math.PI * 2, omega: 0.5 * Math.pow(r / (R * 1.32), -1.5), at: DISC_AT + (1 - i / (N - 1)) * 0.9 });
  }
  return { rings, outer };
}

const ending = {
  duration: PULL_AT + PULL + HOLD,
  start(c) {
    disc = buildDisc(c.deep.getContext('2d'), c.pivot.R, Math.max(c.W(), c.H()) * 0.56);
  },
  reset({ plane, xf, head, deep }) {
    for (const p of ['transform', 'opacity', 'maskImage', 'webkitMaskImage', 'transformOrigin']) plane.style[p] = '';
    xf.style.perspective = ''; xf.style.perspectiveOrigin = '';
    head.style.opacity = '';
    deep.getContext('2d').clearRect(0, 0, deep.width, deep.height);
  },
  frame(te, c) {
    const { cosmos, plane, xf, head, deep, pivot: p, FIELD, W, H } = c;
    if (!disc) this.start(c);
    const w = W(), h = H();
    const m = easeInOut(seg(te, SILENCE, SILENCE + TILT));
    const x = clamp((te - PULL_AT) / PULL);
    const f = curve(x);
    const s = Math.exp(-f * Math.log(ZMAX));
    const k = easeInOut(clamp(x * 1.6));
    const px = lerp(p.x, w / 2, k), py = lerp(p.y, h / 2, k);

    // The page tips back and gives way to the disc its words become.
    head.style.opacity = (1 - seg(te, SILENCE, SILENCE + 1)).toFixed(3);
    const inner = p.R * 1.03, Rd = Math.max(w, h) * 0.5;
    const r1 = lerp(Math.hypot(w, h) * 1.3, Rd, m), r2 = r1 + lerp(60, Rd * 0.5, m);
    const mask = `radial-gradient(circle at ${p.x.toFixed(1)}px ${p.y.toFixed(1)}px, rgba(0,0,0,${(1 - m).toFixed(3)}) ${(inner * 0.97).toFixed(1)}px, #000 ${(inner * 1.2).toFixed(1)}px, #000 ${r1.toFixed(1)}px, transparent ${r2.toFixed(1)}px)`;
    plane.style.maskImage = mask;
    plane.style.webkitMaskImage = mask;
    xf.style.perspective = `${lerp(2600, 1150, m).toFixed(0)}px`;
    xf.style.perspectiveOrigin = `${px.toFixed(1)}px ${py.toFixed(1)}px`;
    plane.style.transformOrigin = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
    plane.style.transform = `translate(${(px - p.x).toFixed(2)}px, ${(py - p.y).toFixed(2)}px) scale3d(${s.toFixed(6)}, ${s.toFixed(6)}, ${s.toFixed(6)}) rotateX(${(TILT_DEG * m).toFixed(2)}deg)`;
    plane.style.opacity = (1 - seg(te, SILENCE + 0.9, SILENCE + 2.4)).toFixed(3);

    const Rv = p.R * s;
    const hand = seg(Rv, 3, 12);
    cosmos.setStyle({
      ...FIELD, speed: te >= PULL_AT + PULL ? 0.1 : 0,
      // The halo steps back while the disc forms, so the disc can be read against the dark.
      glow: lerp(0.85, 0.55, m) * hand, core: hand, halftone: lerp(0.82, 0.3, m) * seg(Rv, 10, 46), spread: Math.min(0.3, 46 / Math.max(Rv, 1)),
      dust: lerp(0.62, 0.28, f), sky: 0,
    });
    cosmos.set({ x: px, y: py, radius: Math.max(Rv, 0.6), dissolve: 0, disperse: 0, fade: 1 }, true);

    const g = c.sizeDeep();
    const dpr = deep.width / w;
    g.clearRect(0, 0, w, h);

    // The deep field fills in: brightest stars first, faintest last.
    if (x > 0) {
      const reveal = Math.pow(f, 0.8) * 1.12;
      for (const st of FIELD_STARS) {
        const a = clamp((reveal - st.m) / 0.1) * (0.16 + 0.84 * Math.pow(1 - st.m, 1.6));
        if (a <= 0.01) continue;
        const sx = st.u * w, sy = st.v * h;
        const clear = seg(Math.hypot(sx - px, sy - py), 20, 90);
        if (clear <= 0) continue;
        g.fillStyle = rgba(st.c, a * clear);
        g.beginPath(); g.arc(sx, sy, 0.35 + (1 - st.m) * 0.95, 0, Math.PI * 2); g.fill();
      }
      for (const gx of GALAXIES) {
        const a = clamp((reveal - gx.m) / 0.18) * 0.32;
        if (a <= 0.01) continue;
        const sx = gx.u * w, sy = gx.v * h;
        if (Math.hypot(sx - px, sy - py) < 110) continue;
        g.save();
        g.translate(sx, sy); g.rotate(gx.a); g.scale(1, gx.k);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, gx.r);
        gr.addColorStop(0, `rgba(226, 222, 236, ${a})`);
        gr.addColorStop(0.3, `rgba(170, 184, 245, ${a * 0.4})`);
        gr.addColorStop(1, 'rgba(58, 79, 184, 0)');
        g.fillStyle = gr;
        g.beginPath(); g.arc(0, 0, gx.r, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }

    // The disc. Each word condenses inward onto its ring, then orbits; the far half passes
    // behind the hole; the side turning toward us is brighter.
    const tilt = lerp(1, COS, m);
    const tau = discTime(te);
    const ringPx = disc.outer * s;
    if (te > DISC_AT && ringPx > 3) {
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      g.lineCap = 'round';
      for (let i = 0; i < disc.rings.length; i++) {
        const ring = disc.rings[i];
        const ap = easeOut(seg(te, ring.at, ring.at + 1.6));
        if (ap <= 0) continue;
        const R = ring.r * lerp(1.9, 1, ap);
        const asText = ring.fs * s >= 3.4;
        const colour = i < 5 ? INK : i < 10 ? [214, 214, 236] : COBALT;
        if (asText) g.font = `400 ${ring.fs}px "Cormorant Garamond", Georgia, serif`;
        for (const wd of ring.words) {
          const a = wd.a + ring.phase + ring.omega * tau;
          const ca = Math.cos(a), sa = Math.sin(a);
          const X = px + s * R * ca, Y = py + s * R * sa * tilt;
          if (sa < 0 && Math.hypot(X - px, Y - py) < Rv * 1.02) continue;          // behind the hole
          if (X < -60 || X > w + 60 || Y < -60 || Y > h + 60) continue;
          const beam = 0.42 + 0.58 * (0.5 + 0.5 * Math.cos(a - 0.4));
          const alpha = ap * beam * (sa < 0 ? 0.78 : 1) * (1.15 - 0.35 * i / disc.rings.length);
          if (alpha < 0.02) continue;
          const col = wd.side === 'negate' ? COBALT : colour;
          if (asText) {
            // Text runs along the ring (x on the tangent, y toward the hole), squashed by the tilt,
            // and turned so that it always reads left to right.
            const d = -sa >= 0 ? 1 : -1;
            g.setTransform(dpr * s * -sa * d, dpr * s * ca * tilt * d, dpr * s * -ca * d, dpr * s * -sa * tilt * d, dpr * X, dpr * Y);
            g.fillStyle = rgba(col, alpha);
            g.fillText(wd.w, 0, 0);
          } else {
            const hw = (wd.ww / 2) * s;
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.strokeStyle = rgba(col, alpha * 0.8);
            g.lineWidth = Math.max(0.5, ring.fs * s * 0.4);
            g.beginPath();
            g.moveTo(X + sa * hw, Y - ca * hw * tilt);
            g.lineTo(X - sa * hw, Y + ca * hw * tilt);
            g.stroke();
          }
        }
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // When the disc is too small to resolve, it is a glint across the point.
    const glint = (1 - seg(ringPx, 10, 26)) * lerp(0.6, 0.32, seg(x, 0.7, 1));
    if (glint > 0.01 && te > PULL_AT) {
      const ex = Math.max(ringPx, 7), ey = Math.max(0.6, ex * COS);
      const gr = g.createLinearGradient(px - ex, py, px + ex, py);
      gr.addColorStop(0, 'rgba(176, 190, 246, 0)');
      gr.addColorStop(0.5, `rgba(236, 230, 216, ${glint})`);
      gr.addColorStop(1, 'rgba(176, 190, 246, 0)');
      g.strokeStyle = gr;
      g.lineWidth = 0.8;
      g.beginPath(); g.ellipse(px, py, ex, ey, 0, 0, Math.PI * 2); g.stroke();
    }
    drawSingularity(g, px, py, Math.max(Rv, 1.8), 1 - hand);
  },
};

mountHome({ id: 'home-i', ending, pacing: momentum });
