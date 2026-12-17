import { mountHome5 } from '../shared/home5.js';
import { glide } from '../shared/pacing.js';
import { launchZoom } from '../shared/vastness.js';
import { passingStars, drawStars, drawPoint, horizonStyle } from '../shared/deepfield.js';
import { clamp, seg, lerp } from '../shared/scroll.js';
import { motionAllowed } from '../shared/lab.js';
import { mountCursorGlow } from '../shared/glow.js';

/* Homepage J, Faithful Refinement.
   Homepage F's debate, unchanged: each argument is written at the bottom, shrinks to its first
   sentence and falls in a spiral into the singularity, faster and faster, until a clock runs out
   mid-sentence and the clocks and words stop.

   The ending is a single camera move that begins before the clock runs out. When the first
   clock reaches its last twenty seconds, the dust around the singularity starts to be drawn in
   and, in the same moment, the camera starts to pull straight back, imperceptibly at first.
   At zero the debate stops, but the motion does not: the camera is already moving and keeps
   speeding up, while the pull of the dust and its swirl wind down over the next moment.
   One number, the camera's distance, places everything on every frame: the debate and its
   clocks shrink as one plane, the singularity's halftone and dust shrink with it, and stars
   that were behind the viewer enter from the edges and run in toward their places in the sky.
   The camera launches with the pull-in: within about a second it is at three quarters of its
   top speed, so it is already rushing back when the clock hits zero; the acceleration eases off
   as it nears that speed, and it rushes on until it settles in the last moments, leaving a still
   sky with one small singularity near the centre, at about a thirty-thousandth of the starting
   scale. */

const LEAD = 1.8;              // seconds before the cut that the camera starts (the clock's last ~20 s)
const PULL = 8.4;              // seconds from the cut to rest
const HOLD = 2.2;              // stillness before "Watch again" appears
const ZMAX = 30000;            // final distance, as a multiple of the starting one
const LMAX = Math.log(ZMAX);
// The zoom launches with the pull-in: about three quarters of its top speed within a second,
// near full speed at zero, then on to a settle over the last 1.6 s (see launchZoom).
const zoom = launchZoom(LEAD + PULL, LMAX);
const STARS = passingStars(5021, 700, { zmin: 1.04, zmax: ZMAX * 0.55 });

// The pull of the dust toward the hole: eased in as the clock runs down, then carried on past the
// cut at the speed it had, slowing to a stop over the next moment.
// It ends at -0.3, as strong as the debate's own pull-in was: beyond about -0.35 the shader's
// innermost dust layer turns inside out and draws square blocks.
const PULL_IN = 0.22;
const pullIn = p => -PULL_IN * p * p * (1.5 - 0.5 * p);
const PULL_RATE = 0.19, PULL_FADE = 0.42;    // continues at the speed it had, to -0.3
const pullAfter = te => -PULL_IN - PULL_RATE * PULL_FADE * (1 - Math.exp(-te / PULL_FADE));
// The swirl slows to a stop over this long after the cut instead of freezing.
const SWIRL_STOP = 1.4;

// What the debate looked like as the camera took over: the void's radius (without the old shrink
// of the last seconds, which the camera now does) and the swirl's speed.
let held = null;

// The drawing layer is sized from its real width on screen, not the window's: with a scrollbar
// the two differ, and a squeezed layer drew the small point beside the singularity, not on it.
function sizeDeep(deep) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = deep.clientWidth, h = deep.clientHeight;
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (deep.width !== bw || deep.height !== bh) { deep.width = bw; deep.height = bh; }
  const g = deep.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}

function render(tau, c, { base, state, speed, disperse }) {
  const { cosmos, plane } = c;
  const p = { x: c.G.cx, y: c.G.yv };
  const { g, w, h } = sizeDeep(c.deep);
  const Lz = zoom(tau), D = Math.exp(Lz), s = 1 / D;
  const u = Lz / LMAX;                       // how far through the change of scale
  // The point the camera flies away from moves to the centre of the frame, as part of the same move.
  const fin = { x: w / 2, y: h * 0.47 };
  const vp = { x: lerp(p.x, fin.x, u), y: lerp(p.y, fin.y, u) };

  plane.style.transformOrigin = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
  plane.style.transform = `translate(${(vp.x - p.x).toFixed(2)}px, ${(vp.y - p.y).toFixed(2)}px) scale(${s.toFixed(6)})`;
  plane.style.opacity = seg(s, 0.006, 0.05).toFixed(3);

  const Rv = held.R * s;
  const { webgl, style } = horizonStyle(base, Rv, s);
  style.speed = speed;
  cosmos.setStyle(style);
  cosmos.set({ ...state, x: vp.x, y: vp.y + c.stageTop(), radius: Math.max(Rv, 0.5), disperse }, true);

  g.clearRect(0, 0, w, h);
  drawStars(g, STARS, { D, D0: Math.exp(zoom(tau - 0.06)), Dmax: ZMAX, vp, fin, w, h });
  drawPoint(g, vp.x, vp.y, Rv, 1 - webgl);
}

const ending = {
  duration: PULL + HOLD,
  // Before the cut: called by the debate on every frame of play with the seconds left (negative).
  lead(tl, c, { live, style, state }) {
    if (tl < -LEAD || !motionAllowed()) return;   // reduced motion: no camera move at all
    if (!held) { held = { R: live.R, speed: style.speed }; c.plane.style.willChange = 'transform, opacity'; }
    // Follow the void's size smoothly (it grows a little as arguments are swallowed).
    held.R += (live.R - held.R) * 0.25;
    held.speed = style.speed;
    render(tl + LEAD, c, { base: style, state, speed: style.speed, disperse: pullIn(live.pressure) });
  },
  start({ plane, pivot }) {
    plane.style.willChange = 'transform, opacity';
    // Opened straight at the ending (?endseek): no lead-in was seen, so take the void as it was.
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

const page = mountHome5({ id: 'home-j', ending, pacing: api => glide(api, { twoStep: true }) });
mountCursorGlow(page?.cosmos);
