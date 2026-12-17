import { mountHome5 } from './home5.js';
import { glide } from '../pacing.js';
import { launchZoom, rng } from '../vastness.js';
import { passingStars, drawStars, drawPoint, horizonStyle, rgba } from '../deepfield.js';
import { clamp, seg, lerp, easeInOut } from '../scroll.js';
import { motionAllowed } from '../util.js';
import { mountCursorGlow } from '../glow.js';

/* Homepage K, Cinematic Exploration.
   Homepage F's debate, unchanged, then the same single, continuous pull-back as J, shot as a
   film would shoot it.
   - A camera, not a zoom: as it pulls away it tilts, so the debate leans back into depth, and
     it rolls a few degrees about the line of flight. Both are driven by the same distance as
     the pull-back, so they start, peak and settle with it.
   - Atmosphere: the camera backs out through a cloud of cobalt dust around the singularity.
     Veils of it pass close to the lens, out of focus, then fall behind; stars nearest the lens
     are soft discs until they recede into points.
   - Magnitude: the move is longer and goes further, to about one twenty-four-thousandth of the
     starting scale. Beyond the cloud is open space: a faint sky, a few distant galaxies, and
     the singularity, with a fine line of light across it, alone near the centre.
   As in J, the move begins before the clock runs out: in the first clock's last ~20 seconds
   the dust starts to be drawn in and the camera launches with it, reaching about three quarters
   of its top speed within a second, so at zero (where the clocks and words still stop) it is
   already rushing back, and the pull-in and swirl wind down. */

const LEAD = 1.8;              // seconds before the cut that the camera starts (the clock's last ~20 s)
// The app's retiming (2026-12-16): the pull-back takes 7 s instead of 11, launches harder (a 0.42 s
// time constant instead of 0.72) and settles over 1.5 s instead of 2. It covers the same distance
// (ZMAX) in one unbroken curve, so its top speed is about half as fast again; nothing is cut.
const PULL = 7;
const HOLD = 2.6;
const ZMAX = 24000;
const LMAX = Math.log(ZMAX);
const ROLL = -9 * Math.PI / 180;     // the roll about the line of flight, at rest
const TILT = 34;                     // degrees the debate leans back
// The zoom launches with the pull-in (see launchZoom) and settles over its last second and a half.
const zoom = launchZoom(LEAD + PULL, LMAX, { launch: 0.42, settle: 1.5 });

// The pull of the dust toward the hole: eased in as the clock runs down, carried on past the
// cut at the speed it had, slowing to a stop. The swirl slows to a stop instead of freezing.
// It ends at -0.3, as strong as the debate's own pull-in was: beyond about -0.35 the shader's
// innermost dust layer turns inside out and draws square blocks.
const PULL_IN = 0.22;
const pullIn = p => -PULL_IN * p * p * (1.5 - 0.5 * p);
const PULL_RATE = 0.19, PULL_FADE = 0.42;    // continues at the speed it had, to -0.3
const pullAfter = te => -PULL_IN - PULL_RATE * PULL_FADE * (1 - Math.exp(-te / PULL_FADE));
const SWIRL_STOP = 1.4;

// Sized from the layer's real width on screen: with a scrollbar the window is wider, and a
// squeezed layer drew the small point beside the singularity instead of on it.
function sizeDeep(deep) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = deep.clientWidth, h = deep.clientHeight;
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (deep.width !== bw || deep.height !== bh) { deep.width = bw; deep.height = bh; }
  const g = deep.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}

const STARS = passingStars(7717, 640, { zmin: 1.05, zmax: ZMAX * 0.5, spread: 0.12 });

// Veils of dust the camera backs out through: close ones are large and soft, and all of them
// end as faint smudges far from the singularity.
const rand = rng(404);
const VEILS = Array.from({ length: 34 }, () => {
  let u, v;
  do { u = rand(); v = rand(); } while (Math.hypot(u - 0.5, (v - 0.5) * 0.62) < 0.16);
  return {
    Zs: Math.exp(lerp(Math.log(1.12), Math.log(900), Math.pow(rand(), 0.8))),
    u, v, rf: lerp(5, 18, rand()), a: lerp(0.07, 0.15, rand()),
    c: rand() < 0.65 ? [58, 79, 184] : rand() < 0.5 ? [118, 96, 196] : [150, 160, 210],
  };
});
// What is revealed at the end: a far sky that does not move, and a handful of galaxies.
const FAR = Array.from({ length: 300 }, () => ({ u: rand() * 1.3 - 0.15, v: rand() * 1.3 - 0.15, b: 0.06 + 0.26 * Math.pow(rand(), 2) }));
const GALAXIES = Array.from({ length: 11 }, () => {
  let u, v;
  do { u = rand(); v = rand(); } while (Math.hypot(u - 0.5, (v - 0.5) * 0.62) < 0.18);
  return { u, v, r: lerp(2.5, 8, rand()), e: lerp(0.25, 0.7, rand()), th: rand() * Math.PI, a: lerp(0.18, 0.4, rand()) };
});

function rotAbout(vp, x, y, cs, sn) {
  const dx = x - vp.x, dy = y - vp.y;
  return { x: vp.x + dx * cs - dy * sn, y: vp.y + dx * sn + dy * cs };
}

export function mountHomeK(scope) {
  let held = null;               // the void's radius and the swirl's speed as the camera took over

  const ending = {
    duration: PULL + HOLD,
    // Before the cut: called by the debate on every frame of play with the seconds left (negative).
    lead(tl, c, { live, style, state }) {
      if (tl < -LEAD || !motionAllowed()) return;
      if (!held) { held = { R: live.R, speed: style.speed }; c.plane.style.willChange = 'transform, opacity'; }
      held.R += (live.R - held.R) * 0.25;
      held.speed = style.speed;
      render(tl + LEAD, c, { base: style, state, speed: style.speed, disperse: pullIn(live.pressure) });
    },
    start({ plane, pivot }) {
      plane.style.willChange = 'transform, opacity';
      if (!held) held = { R: pivot.R / 0.92, speed: 5.5 };
    },
    reset({ plane, deep }) {
      held = null;
      plane.style.transform = ''; plane.style.opacity = ''; plane.style.willChange = '';
      deep.getContext('2d').clearRect(0, 0, deep.width, deep.height);
    },
    frame(te, c) {
      const k = 1 - clamp(te / SWIRL_STOP);
      render(te + LEAD, c, { base: c.style, state: c.state, speed: held.speed * k * k, disperse: pullAfter(te) });
    },
  };

  function render(tau, c, { base, state, speed, disperse }) {
    const { cosmos, plane } = c;
    const p = { x: c.G.cx, y: c.G.yv };
    const { g, w, h } = sizeDeep(c.deep);
    const Lz = zoom(tau), D = Math.exp(Lz), s = 1 / D;
    const u = Lz / LMAX;
    const fin = { x: w / 2, y: h * 0.5 };
    const vp = { x: lerp(p.x, fin.x, u), y: lerp(p.y, fin.y, u) };
    const roll = ROLL * easeInOut(u);
    // The lean happens while the debate is still large enough to see it happen.
    const tilt = TILT * easeInOut(seg(u, 0, 0.17));

    plane.style.transformOrigin = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
    plane.style.transform = `translate(${(vp.x - p.x).toFixed(2)}px, ${(vp.y - p.y).toFixed(2)}px) rotate(${roll.toFixed(5)}rad) scale(${s.toFixed(6)}) perspective(1100px) rotateX(${tilt.toFixed(3)}deg)`;
    plane.style.opacity = seg(s, 0.006, 0.05).toFixed(3);

    const Rv = held.R * s;
    const { webgl, style } = horizonStyle(base, Rv, s);
    style.speed = speed;
    cosmos.setStyle(style);
    cosmos.set({ ...state, x: vp.x, y: vp.y + c.stageTop(), radius: Math.max(Rv, 0.5), disperse }, true);

    g.clearRect(0, 0, w, h);
    const cs = Math.cos(roll), sn = Math.sin(roll);
    const big = Math.max(w, h);

    // The far sky and the galaxies surface as the dust thins.
    const far = seg(u, 0.4, 0.92);
    if (far > 0) {
      for (const st of FAR) {
        const q = rotAbout(vp, st.u * w, st.v * h, cs, sn);
        g.fillStyle = `rgba(214, 220, 240, ${(st.b * far).toFixed(3)})`;
        g.fillRect(q.x, q.y, 1, 1);
      }
      for (const gx of GALAXIES) {
        const q = rotAbout(vp, gx.u * w, gx.v * h, cs, sn);
        g.save();
        g.translate(q.x, q.y); g.rotate(gx.th + roll); g.scale(1, gx.e);
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, gx.r);
        grad.addColorStop(0, `rgba(226, 228, 245, ${(gx.a * seg(u, 0.55, 0.97)).toFixed(3)})`);
        grad.addColorStop(0.35, `rgba(150, 165, 230, ${(gx.a * 0.35 * seg(u, 0.55, 0.97)).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(58, 79, 184, 0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(0, 0, gx.r, 0, Math.PI * 2); g.fill();
        g.restore();
      }
    }

    // Veils of dust, passed close to the lens and left behind.
    g.globalCompositeOperation = 'lighter';
    for (const vl of VEILS) {
      if (D <= vl.Zs * 1.001) continue;
      // A veil passes close to the lens, then falls far behind and thins away.
      const m = 1 + 7 * vl.Zs / (D - vl.Zs);
      const a = { x: (vl.u * w - fin.x) * m, y: (vl.v * h - fin.y) * m };
      const r = vl.rf * m * 3;
      const A = vl.a * (1 - seg(r, big * 0.7, big * 2)) * (1 - seg(D / vl.Zs, 4, 40));
      if (A < 0.003) continue;
      const X = vp.x + a.x * cs - a.y * sn, Y = vp.y + a.x * sn + a.y * cs;
      if (X < -r || X > w + r || Y < -r || Y > h + r) continue;
      const grad = g.createRadialGradient(X, Y, 0, X, Y, r);
      grad.addColorStop(0, rgba(vl.c, A));
      grad.addColorStop(0.45, rgba(vl.c, A * 0.42));
      grad.addColorStop(1, rgba(vl.c, 0));
      g.fillStyle = grad;
      g.beginPath(); g.arc(X, Y, r, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'source-over';

    drawStars(g, STARS, { D, D0: Math.exp(zoom(tau - 0.06)), Dmax: ZMAX, vp, fin, w, h, rot: roll, bokeh: 1 });

    drawPoint(g, vp.x, vp.y, Rv, 1 - webgl, { flare: easeInOut(seg(u, 0.7, 1)) });
  }

  const page = mountHome5({ ending, pacing: api => glide(api, { twoStep: true }, scope), scope });
  mountCursorGlow(page?.cosmos, scope);
  return page;
}
