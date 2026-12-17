// Round four: scrolling as part of the pacing. Two approaches, one per homepage.
// Both change only what a mouse wheel or trackpad does. Touch, keyboard, the scrollbar and
// links scroll natively, and under reduced motion nothing here runs at all.

import { motionAllowed } from './lab.js';

const H = () => window.innerHeight;
const unit = e => (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? H() : 1);
const middleOf = (els, fallback) => {
  const mid = H() / 2;
  for (const [el, v] of els) { const r = el.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) return v; }
  return fallback;
};
const isWheelScroll = e => !e.ctrlKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX);

/**
 * Homepage H: resistance. Each section turns wheel movement into a different amount of
 * scrolling: contemplative scenes a little less, the modes a little more. Approaching the
 * debate the page tightens, and while the debate plays or recedes it becomes a gravity well:
 * about a fifth of a wheel movement gets through. If you stop just short of the debate, the
 * page settles you onto it so that it begins.
 */
export function resistance({ sections: s, debate }) {
  if (!motionAllowed()) return;
  const SECTION = [[s.hero, 0.85], [s.props, 0.9], [s.modes, 1.35], [s.judge, 1], [s.begin, 0.82]];
  function factor() {
    const r = debate.el.getBoundingClientRect();
    const ph = debate.phase;
    const mid = H() / 2;
    if (ph !== 'done') {
      if (r.top <= 2 && r.bottom > mid) return 0.2;                       // pinned: the well
      if (r.top > 2 && r.top < H() * 0.9) return 0.9 - 0.45 * (1 - r.top / (H() * 0.9));   // closing in
    }
    return middleOf(SECTION, 1);
  }
  let rem = 0, idle = 0;
  addEventListener('wheel', e => {
    if (!isWheelScroll(e)) return;
    const f = factor();
    if (Math.abs(f - 1) < 0.02) return;
    e.preventDefault();
    rem += e.deltaY * unit(e) * f;
    const step = Math.trunc(rem);
    rem -= step;
    if (step) window.scrollBy(0, step);
    clearTimeout(idle);
    idle = setTimeout(settle, 220);
  }, { passive: false });
  function settle() {
    if (debate.phase !== 'idle') return;
    const d = debate.pinStart() - window.scrollY;
    if (d > 0 && d < H() * 0.3) window.scrollTo({ top: debate.pinStart() + 1, behavior: 'smooth' });
  }
}

/**
 * Homepage I: momentum and an elastic horizon. The wheel sets a target and the page glides
 * to it, with more inertia in contemplative sections and less in informational ones. While the
 * debate plays or recedes, its end is an elastic barrier: scrolling past it stretches and
 * springs back, unless you keep pushing well beyond it, which lets you through.
 */
export function momentum({ sections: s, debate }) {
  if (!motionAllowed()) return;
  // gain: wheel movement to distance; k: how quickly the page catches up (higher is snappier).
  const ZONES = [[s.hero, { gain: 0.95, k: 6 }], [s.props, { gain: 0.95, k: 6 }], [s.debate, { gain: 0.7, k: 3.4 }],
    [s.modes, { gain: 1.25, k: 11 }], [s.judge, { gain: 1, k: 7.5 }], [s.begin, { gain: 0.9, k: 5 }]];
  const DEFAULT = { gain: 1, k: 8 };
  const maxY = () => document.documentElement.scrollHeight - H();
  let raw = window.scrollY, target = raw, cur = raw, raf = 0, last = 0, idle = 0, released = false, lastPhase = debate.phase;

  function barrier() {
    if (released || debate.phase === 'done' || debate.phase === 'idle' && window.scrollY < debate.pinStart() - 4) return Infinity;
    return debate.pinEnd() - H() * 0.04;
  }
  function resolve() {
    const by = barrier();
    if (raw <= by) { target = raw; return; }
    const over = raw - by;
    if (over > H() * 1.1) { released = true; target = raw; return; }
    target = by + (over * 0.42) / (1 + over / (H() * 0.45));     // stretches, never far
  }
  function loop(now) {
    raf = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    const { k } = middleOf(ZONES, DEFAULT);
    cur += (target - cur) * (1 - Math.exp(-dt * k));
    if (Math.abs(target - cur) < 0.4) cur = target;
    window.scrollTo(0, cur);
    if (cur !== target) raf = requestAnimationFrame(loop);
    else last = 0;
  }
  const run = () => { if (!raf) raf = requestAnimationFrame(loop); };

  addEventListener('wheel', e => {
    if (!isWheelScroll(e)) return;
    e.preventDefault();
    if (debate.phase !== lastPhase) { if (debate.phase === 'idle') released = false; lastPhase = debate.phase; }
    const { gain } = middleOf(ZONES, DEFAULT);
    raw = Math.min(maxY(), Math.max(0, raw + e.deltaY * unit(e) * gain));
    resolve();
    run();
    clearTimeout(idle);
    idle = setTimeout(() => {
      // Let go short of breaking through, and the horizon pulls the page back.
      const by = barrier();
      if (raw > by) { raw = by; resolve(); run(); }
    }, 240);
  }, { passive: false });
  // Anything else that scrolls (keys, touch, the scrollbar, links) takes over from here.
  addEventListener('scroll', () => {
    if (!raf && Math.abs(window.scrollY - cur) > 2) { raw = target = cur = window.scrollY; }
  }, { passive: true });
}

/**
 * Round five (J, K and L): glide. Homepage I's momentum, refined so that it never fights the
 * animations or the visitor.
 * - Weight changes are continuous. Each section has its own weight (how far a wheel movement
 *   goes) and response (how quickly the page catches up); near a boundary the two sections'
 *   values blend, and the values in use ease toward them, so there is never a step in speed.
 * - The debate cannot be skipped by accident. Until it has finished, a wheel journey downward
 *   comes to rest on it, wherever it started, and the debate begins. An elastic edge then holds
 *   the page while it plays and pulls away; pushing on well past the edge goes through.
 * - Arriving just short of the debate, the page settles onto it as part of the same glide.
 * - Keys, touch, the scrollbar and links stay native; a click or key press stops any glide.
 *
 * With { twoStep: true } (Homepage J) no single gesture can carry past the debate, however long or
 * fast: a fling or a long spin of the wheel only stretches the edge. Meeting the edge shows a
 * quiet hint, and a second, separate scroll within a few seconds goes through.
 */
export function glide({ sections: s, debate }, { twoStep = false } = {}) {
  if (!motionAllowed()) return;
  // Two-step skipping: wheel events form one gesture until they pause (trackpad inertia keeps
  // arriving without a pause, so a fling is a single gesture however long it runs). The second
  // gesture counts only once the hint has been up for a moment (SEEN), so re-gripping the wheel
  // in the middle of one fast spin does not go through.
  const GAP = 320, SEEN = 700, ARM = H() * 0.06, WINDOW = 6000;
  let gesture = 0, lastWheel = 0, armedIn = -1, armedAt = 0, armStart = 0, hintTimer = 0;
  const hint = twoStep ? document.createElement('p') : null;
  if (hint) {
    hint.className = 'skip-hint'; hint.setAttribute('role', 'status');
    hint.textContent = 'Scroll again to skip the debate';
    document.body.append(hint);
  }
  const showHint = on => {
    if (!hint) return;
    hint.classList.toggle('shown', on);
    clearTimeout(hintTimer);
    if (on) hintTimer = setTimeout(() => hint.classList.remove('shown'), WINDOW);
  };
  // Pressing against the edge by more than ARM: the first gesture arms, a later one goes through.
  function pressed(over) {
    if (over < ARM) return false;
    const now = performance.now();
    if (armedIn >= 0 && gesture > armedIn && now - armStart > SEEN && now - armedAt < WINDOW) { armedIn = -1; showHint(false); return true; }
    if (armedIn < 0 || now - armedAt >= WINDOW) armStart = now;
    if (armedIn !== gesture) { armedIn = gesture; showHint(true); }
    armedAt = now;
    return false;
  }
  const ZONES = [[s.hero, { gain: 0.95, k: 7.5 }], [s.props, { gain: 0.92, k: 7 }], [s.debate, { gain: 0.72, k: 5.2 }],
    [s.modes, { gain: 1.18, k: 10 }], [s.judge, { gain: 1, k: 8.5 }], [s.begin, { gain: 0.9, k: 6.5 }]];
  const maxY = () => document.documentElement.scrollHeight - H();
  const lerp = (a, b, t) => a + (b - a) * t;
  // The weight for the band of page at the middle of the screen, blended across boundaries.
  function wanted() {
    const mid = H() / 2, band = H() * 0.35;
    let gain = 0, k = 0, wsum = 0;
    for (const [el, v] of ZONES) {
      const r = el.getBoundingClientRect();
      const w = Math.max(0, Math.min(r.bottom, mid + band) - Math.max(r.top, mid - band));
      gain += v.gain * w; k += v.k * w; wsum += w;
    }
    if (!wsum) return { gain: 1, k: 8 };
    const out = { gain: gain / wsum, k: k / wsum };
    // Approaching an unfinished debate, the page grows heavier as it comes into view.
    if (debate.phase !== 'done') {
      const top = debate.el.getBoundingClientRect().top;
      if (top > 0 && top < H()) out.gain = lerp(out.gain, 0.78, 1 - top / H());
    }
    return out;
  }
  let raw = window.scrollY, target = raw, cur = raw, vel = 0, raf = 0, last = 0, idle = 0, released = false, dir = 0, fromBelow = false;
  let used = { gain: 1, k: 8 }, lastPhase = debate.phase;

  // Until the debate has finished, its end is a horizon for anything travelling downward.
  function barrier() {
    if (released || debate.phase === 'done') return Infinity;
    if (fromBelow) return Infinity;    // this journey began beyond it (arrived by another route)
    return debate.pinEnd() - H() * 0.02;
  }
  function resolve() {
    const by = barrier();
    // A journey downward that would pass over an unplayed debate stops at its start instead, so
    // it plays. Only a long, deliberate push carries on through.
    if (debate.phase === 'idle' && dir > 0 && cur <= debate.pinStart() + H() * 0.2 && raw > debate.pinStart()) {
      const over = raw - debate.pinStart();
      if (!twoStep && over > H() * 3.2) { released = true; target = raw; return; }
      target = debate.pinStart() + (over * 0.3) / (1 + over / (H() * 0.5));
      return;
    }
    if (raw <= by) { target = raw; return; }
    const over = raw - by;
    if (twoStep ? pressed(over) : over > H() * 1.1) { released = true; target = raw; return; }
    target = by + (over * 0.42) / (1 + over / (H() * 0.45));     // stretches, never far
  }
  function loop(now) {
    raf = 0;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    const w = wanted();
    const ease = 1 - Math.exp(-dt * 5);
    used = { gain: lerp(used.gain, w.gain, ease), k: lerp(used.k, w.k, ease) };
    // A critically damped spring toward the target: the page's speed changes continuously, never
    // in a step, so starting, stopping and the change between sections are all smooth.
    const om = used.k * 1.45;
    for (let t = dt; t > 0; t -= 1 / 120) {
      const h = Math.min(t, 1 / 120);
      vel += (om * om * (target - cur) - 2 * om * vel) * h;
      cur += vel * h;
    }
    if (Math.abs(target - cur) < 0.35 && Math.abs(vel) < 6) { cur = target; vel = 0; }
    window.scrollTo(0, cur);
    if (cur !== target) raf = requestAnimationFrame(loop);
    else last = 0;
  }
  // Review aid: the glide's state, readable from the console.
  window.__glide = () => ({ raw: Math.round(raw), target: Math.round(target), cur: Math.round(cur), released, dir, phase: debate.phase, gesture, armedIn });
  const run = () => { if (!raf) raf = requestAnimationFrame(loop); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; vel = 0; raw = target = cur = window.scrollY; };

  addEventListener('wheel', e => {
    if (!isWheelScroll(e)) return;
    e.preventDefault();
    if (!raf) { raw = target = cur = window.scrollY; vel = 0; used = wanted(); fromBelow = window.scrollY > debate.pinEnd() + 4; }
    const d = e.deltaY * unit(e);
    const now = performance.now();
    if (now - lastWheel > GAP) gesture++;
    lastWheel = now;
    dir = Math.sign(d) || dir;
    // When the debate starts or finishes, wheel movement already spent against it is forgotten.
    if (debate.phase !== lastPhase) { lastPhase = debate.phase; raw = target; if (debate.phase === 'done') showHint(false); }
    // Well above an unfinished debate, the horizon is armed again.
    if (released && debate.phase !== 'done' && window.scrollY < debate.pinStart() - H()) released = false;
    raw = Math.min(maxY(), Math.max(0, raw + d * used.gain));
    if (dir < 0) raw = Math.min(raw, Math.max(target, cur));   // reversing undoes any stretch at once
    resolve();
    run();
    clearTimeout(idle);
    idle = setTimeout(rest, 200);
  }, { passive: false });

  function rest() {
    if (released) return;
    // A fling that was stopped at the start of an unplayed debate springs back onto it.
    if (debate.phase === 'idle' && raw > debate.pinStart() && cur > debate.pinStart() - H()) { raw = target = debate.pinStart(); run(); return; }
    const by = barrier();
    // Let go short of breaking through, and the horizon pulls the page back.
    if (raw > by) { raw = by; resolve(); run(); return; }
    // Coming to rest just above an unplayed debate, the page settles onto it.
    const gap = debate.pinStart() - target;
    if (debate.phase === 'idle' && dir > 0 && gap > 0 && gap < H() * 0.45) { raw = target = debate.pinStart(); run(); }
  }
  addEventListener('scroll', () => {
    if (!raf && Math.abs(window.scrollY - cur) > 2) { raw = target = cur = window.scrollY; vel = 0; }
  }, { passive: true });
  addEventListener('pointerdown', () => { if (raf) stop(); });
  addEventListener('keydown', () => { if (raf) stop(); });
}
