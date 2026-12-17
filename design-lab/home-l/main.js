import { mountHome5 } from '../shared/home5.js';
import { glide } from '../shared/pacing.js';
import { launchZoom } from '../shared/vastness.js';
import { passingStars, drawStars, drawPoint, horizonStyle, INK, COBALT, rgba } from '../shared/deepfield.js';
import { clamp, seg, lerp, easeInOut } from '../shared/scroll.js';
import { motionAllowed } from '../shared/lab.js';
import { mountCursorGlow } from '../shared/glow.js';

/* Homepage L, Creative Exploration.
   Homepage F's debate, with the messages choreographed in depth. Each argument is still written
   at the bottom and still shrinks to its first sentence, but instead of spiralling it is sent
   back along the line of sight: affirmations down a left wall, objections down a right one,
   both converging on the singularity at the vanishing point. As the pace rises the corridor
   grows longer and faster, until the oldest arguments are specks at the horizon and the newest
   are already leaving.

   The ending is the camera backing out of that corridor, in one continuous move. Because the
   arguments sit at different depths they part at different speeds: the nearest collapse
   toward the singularity first, the singularity itself follows. As each argument becomes too
   small to read it turns into a short line of light where it was, so the corridor becomes two
   converging rows of lights, which run together into the point. Then open space.
   As in J, the move begins before the clock runs out: in the first clock's last ~20 seconds
   the dust starts to be drawn in and the camera launches with it, reaching about three quarters
   of its top speed within a second, so at zero (where the clocks and words still stop) it is
   already rushing back, and the pull-in and swirl wind down. */

const P = 1000;                       // the eye's distance from the screen, in pixels
const geomL = G => ({
  A: G.narrow ? G.w * 0.26 : Math.min(G.w * 0.31, 470),     // the walls' distance from the centre, at the front
  floor: G.yb - (G.narrow ? 8 : 12),                        // the corridor's floor: just above where arguments are written
  ZG: G.narrow ? 260 : 300,                                 // depth between one argument and the next
});
const SLOTS_MAX = 14;

// Where an argument is: s is how many have arrived since it (negative while it arrives).
// It is written where F writes it, at the bottom; once sent it joins its side's wall and is
// carried back along it, one place further for each argument that follows.
function wall(s, sign, G) {
  const { A, floor, ZG } = geomL(G);
  const z = ZG * Math.pow(s, 1.12);
  const k = P / (P + z);
  return { x: G.cx + sign * A * k, y: G.yv + (floor - G.yv) * k, k, z };
}
const choreo = {
  slots: I => lerp(6, SLOTS_MAX, I),
  place(s, sign, slots, G) {
    const front = { x: G.cx + sign * G.A0, y: G.yb };
    if (s < 0) return { x: front.x, y: G.yb + -s * 70, sc: 1, o: 1 + s, z: 0 };
    const fog = (z, ZG) => Math.exp(-z / (ZG * 10));
    const { ZG } = geomL(G);
    if (s < 1) {
      const e = easeInOut(s), W1 = wall(1, sign, G);
      return { x: lerp(front.x, W1.x, e), y: lerp(front.y, W1.y, e), sc: lerp(1, W1.k * 0.82, e), o: lerp(1, 0.95 * fog(W1.z, ZG), e), z: W1.z * e };
    }
    const q = wall(s, sign, G);
    // Near the singularity an argument fades into its light before it can cross the black.
    const near = seg(Math.hypot(q.x - G.cx, q.y - G.yv), G.R * 1.25, G.R * 1.7);
    return { x: q.x, y: q.y, sc: q.k * 0.82, o: 0.95 * fog(q.z, ZG) * near * (1 - seg(s, slots - 1.4, slots)), z: q.z };
  },
};

const LEAD = 1.8;              // seconds before the cut that the camera starts (the clock's last ~20 s)
const PULL = 9.4;
const HOLD = 2.2;
const ZMAX = 2600;
const LMAX = Math.log(ZMAX);
// The zoom launches with the pull-in (see launchZoom).
const zoom = launchZoom(LEAD + PULL, LMAX);
const STARS = passingStars(3313, 560, { zmin: 1.04, zmax: ZMAX * 0.55 });

// The pull of the dust toward the hole: eased in as the clock runs down, carried on past the
// cut at the speed it had, slowing to a stop. The swirl slows to a stop instead of freezing.
// It ends at -0.3, as strong as the debate's own pull-in was: beyond about -0.35 the shader's
// innermost dust layer turns inside out and draws square blocks.
const PULL_IN = 0.22;
const pullIn = p => -PULL_IN * p * p * (1.5 - 0.5 * p);
const PULL_RATE = 0.19, PULL_FADE = 0.42;    // continues at the speed it had, to -0.3
const pullAfter = te => -PULL_IN - PULL_RATE * PULL_FADE * (1 - Math.exp(-te / PULL_FADE));
const SWIRL_STOP = 1.4;
let held = null;               // the void's radius and the swirl's speed as the camera took over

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

// Each argument's place in depth, from where the debate has put it. Before the cut this is
// taken afresh on every frame, since the debate is still moving them; at the cut it is kept.
function placeInDepth(c) {
  const { G, msgs } = c;
  const { ZG } = geomL(G);
  // The singularity sits where the corridor meets it, about seven arguments deep.
  const ZH = ZG * Math.pow(7.5, 1.12);
  return {
    dist0: P + ZH,
    args: msgs.map(m => {
      if (!m.shown || !m.q || m.alpha < 0.01) return null;
      const k0 = P / (P + m.q.z);
      return { m, z: m.q.z, X: (m.q.x - G.cx) / k0, Y: (m.q.y - G.yv) / k0, sc0: m.q.sc / k0, a0: m.alpha, wd: m.el.offsetWidth, c: m.side === 'affirm' ? INK : COBALT };
    }).filter(Boolean),
  };
}

let world = null;         // each argument's place in depth when the clock ran out
const ending = {
  duration: PULL + HOLD,
  // Before the cut: called by the debate on every frame of play with the seconds left (negative).
  lead(tl, c, { live, style, state }) {
    if (tl < -LEAD || !motionAllowed()) return;
    if (!held) { held = { R: live.R, speed: style.speed }; c.hud.style.willChange = 'transform, opacity'; }
    held.R += (live.R - held.R) * 0.25;
    held.speed = style.speed;
    render(tl + LEAD, c, placeInDepth(c), { base: style, state, speed: style.speed, disperse: pullIn(live.pressure) });
  },
  start(c) {
    world = placeInDepth(c);
    if (!held) held = { R: c.pivot.R / 0.92, speed: 5.5 };
    c.hud.style.willChange = 'transform, opacity';
  },
  reset({ hud, deep }) {
    hud.style.transform = ''; hud.style.opacity = ''; hud.style.willChange = '';
    deep.getContext('2d').clearRect(0, 0, deep.width, deep.height);
    world = null; held = null;
  },
  frame(te, c) {
    if (!world) ending.start(c);
    const k = 1 - clamp(te / SWIRL_STOP);
    render(te + LEAD, c, world, { base: c.style, state: c.state, speed: held.speed * k * k, disperse: pullAfter(te) });
  },
};

function render(tau, c, place, { base, state, speed, disperse }) {
  const { cosmos, hud } = c;
  const p = { x: c.G.cx, y: c.G.yv };
  const { g, w, h } = sizeDeep(c.deep);
  const Lz = zoom(tau), D = Math.exp(Lz), s = 1 / D;
  const u = Lz / LMAX;
  const fin = { x: w / 2, y: h * 0.47 };
  const vp = { x: lerp(p.x, fin.x, u), y: lerp(p.y, fin.y, u) };
  const back = place.dist0 * (D - 1);          // how far the camera has moved back
  const Rv = held.R * s;
  // Far arguments were shown faded by the debate; they become lights gradually as the camera
  // gets going, rather than all at once.
  const into = easeInOut(seg(D, 1, 1.4));

  // The clocks and the proposition are at the front, so they leave first.
  const k0 = P / (P + back);
  hud.style.transformOrigin = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
  hud.style.transform = `translate(${(vp.x - p.x).toFixed(2)}px, ${(vp.y - p.y).toFixed(2)}px) scale(${k0.toFixed(6)})`;
  // Nearer than the singularity, they would pass in front of it; they dim as they fall away.
  hud.style.opacity = seg(k0, 0.2, 0.55).toFixed(3);

  const { webgl, style } = horizonStyle(base, Rv, s);
  style.speed = speed;
  cosmos.setStyle(style);
  cosmos.set({ ...state, x: vp.x, y: vp.y + c.stageTop(), radius: Math.max(Rv, 0.5), disperse }, true);

  g.clearRect(0, 0, w, h);
  drawStars(g, STARS, { D, D0: Math.exp(zoom(tau - 0.06)), Dmax: ZMAX, vp, fin, w, h });

  // Each argument, projected from the same camera; too small to read, it becomes a line of light.
  g.lineCap = 'round';
  for (const a of place.args) {
    const k = P / (P + a.z + back);
    const x = vp.x + a.X * k, y = vp.y + a.Y * k, sc = a.sc0 * k;
    const read = lerp(1, seg(sc, 0.05, 0.11), into);
    // Arguments that reach the singularity's edge are taken in.
    const dist = Math.hypot(x - vp.x, y - vp.y);
    const taken = lerp(1, seg(dist, Math.max(Rv, 1.5) * 1.22, Math.max(Rv, 1.5) * 1.22 + 14), into);
    a.m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateX(-50%) scale(${sc.toFixed(5)})`;
    a.m.el.style.opacity = (a.a0 * read * taken).toFixed(3);
    const light = (1 - read) * a.a0 * taken;
    if (light < 0.01) continue;
    const half = Math.max(0.4, a.wd * sc * 0.36);
    const ly = y + 9 * sc;
    g.strokeStyle = rgba(a.c, Math.min(1, light * 1.7));
    g.lineWidth = lerp(1.6, 1, seg(sc, 0, 0.08));
    g.beginPath(); g.moveTo(x - half, ly); g.lineTo(x + half, ly); g.stroke();
  }

  drawPoint(g, vp.x, vp.y, Rv, 1 - webgl);
}

const page = mountHome5({ id: 'home-l', ending, choreo, pacing: api => glide(api, { twoStep: true }) });
mountCursorGlow(page?.cosmos);
