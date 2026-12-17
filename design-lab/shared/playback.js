// Round three: the autonomous example debate.
// A choreographed timeline in seconds of animation time, independent of scrolling.
// Turns start slow enough to read and accelerate toward a cut-off; the clocks run in
// debate time, so they race faster as the animation accelerates.

import { motionAllowed } from './lab.js';

/**
 * buildSchedule(debate, opts) -> { turns: [{ i, side, start, end, dur, from, to, unfinished }], end, intensity(t), clocks(t), turnAt(t) }
 * Each turn occupies [start, end): the writing period, during which its side's clock runs
 * from `from` to `to`. A finished turn is sent at `end`.
 */
export function buildSchedule(debate, { intro = 2.4, first = 6, decay = 0.8, min = 0.26, final = 1.5, opening = null } = {}) {
  const last = { affirm: debate.minutes * 60, negate: debate.minutes * 60 };
  let at = intro;
  const turns = debate.turns.map((t, i) => {
    // `opening` shortens the first writing period when turns appear only once sent.
    const dur = t.unfinished ? final : i === 0 && opening ? opening : Math.max(min, first * Math.pow(decay, i - (opening ? 1 : 0)));
    const ev = { i, side: t.side, start: at, end: at + dur, dur, from: last[t.side], to: t.clock, unfinished: !!t.unfinished };
    last[t.side] = t.clock;
    at += dur;
    return ev;
  });
  const end = at;
  const total = debate.minutes * 60;

  function clocks(t) {
    const out = { affirm: total, negate: total };
    for (const ev of turns) {
      if (t >= ev.end) out[ev.side] = ev.to;
      else if (t > ev.start) out[ev.side] = ev.from + (ev.to - ev.from) * ((t - ev.start) / ev.dur);
    }
    return out;
  }
  function turnAt(t) {
    for (const ev of turns) if (t < ev.end) return t >= ev.start ? ev : null;
    return null;
  }
  // 0 while the opening turns are read, 1 at the climax.
  function intensity(t) {
    const ev = turnAt(t) || (t >= end ? turns[turns.length - 1] : turns[0]);
    if (ev.i === 0 || ev.unfinished) return ev.i === 0 ? 0 : 1;
    // Interpolate within the turn so the value rises smoothly rather than in steps.
    const k = d => Math.min(1, Math.max(0, 1 - (d - min) / (first - min)));
    const next = turns[ev.i + 1];
    const f = (t - ev.start) / ev.dur;
    return k(ev.dur) + (next && !next.unfinished ? k(next.dur) - k(ev.dur) : 0) * f;
  }
  return { turns, end, intensity, clocks, turnAt };
}

/**
 * player(el, { end, frame, done, gate })
 * Plays once the section is in view (gate(rect) decides), pauses while it is not,
 * and calls frame(t) every animation frame. Under reduced motion it renders the end state.
 * Returns { replay() }.
 */
// Review aid: ?seek=20 starts the debate 20 seconds in.
const seek = Number(new URLSearchParams(location.search).get('seek')) || 0;

export function player(el, { end, frame, done, gate }) {
  let t = 0, raf = 0, last = 0, started = false, finished = false;
  const H = () => window.innerHeight;
  const inView = () => gate ? gate(el.getBoundingClientRect()) : (() => {
    const r = el.getBoundingClientRect();
    return r.top <= H() * 0.2 && r.bottom >= H() * 0.8;
  })();

  function tick(now) {
    raf = 0;
    // Real time, so the choreography keeps its pace on slow machines; long gaps (a hidden tab) are capped.
    const dt = last ? Math.min((now - last) / 1000, 0.25) : 0;
    last = now;
    if (!inView()) { last = 0; return; }
    t = Math.min(end, t + dt);
    frame(t);
    if (t >= end) { finished = true; done?.(); return; }
    raf = requestAnimationFrame(tick);
  }
  function check() {
    if (finished || raf) return;
    if (inView()) { if (!started && seek) t = Math.min(seek, end); started = true; last = 0; raf = requestAnimationFrame(tick); }
  }

  if (!motionAllowed()) {
    // Reduced motion: no playback. Show the finished exchange at once.
    finished = true;
    queueMicrotask(() => { frame(end); done?.(true); });
    return { replay() {} };
  }
  frame(0);
  addEventListener('scroll', check, { passive: true });
  addEventListener('resize', check);
  check();
  return {
    get started() { return started; },
    replay() { cancelAnimationFrame(raf); raf = 0; t = 0; finished = false; frame(0); check(); },
  };
}

/** D's chess clocks: name, large time, a row of ticks for time left. */
export function clockHTML(side, pl, ticks = 50) {
  return `
    <span class="who">${side === 'affirm' ? 'For' : 'Against'} &nbsp;<b>${pl.name}</b> <span class="num">${pl.elo}</span></span>
    <span class="num time">05:00</span>
    <div class="ticks">${'<span></span>'.repeat(ticks)}</div>`;
}
