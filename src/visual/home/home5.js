// Round five: the shared homepage behind Homepages J, K and L.
// F's hero, transition, propositions, modes and ending screen; F's example debate, where each
// argument is written and then falls into the singularity; G's re-reading judge.
// Each page passes in how the debate ends (one continuous pull away into space), and may
// change how messages travel (choreo) and how scrolling is paced (pacing).

import { createSingularity } from '../singularity.js';
import { createTracker, seg, lerp, clamp, easeInOut, easeOut } from '../scroll.js';
import { motionAllowed, fmtClock, escapeHTML, mixStyle, mixHex, inviteCode, dotsHTML, fmtDelta } from '../util.js';
import { RAPID, RAPID_JUDGMENT as J, CRITERIA, LEADERBOARD, PROP_FIGURES_3 } from './content.js';
import { figureSVG, stageFigure, drawFigure } from '../figures.js';
import { buildSchedule, player, clockHTML } from '../playback.js';
import { beamSVG } from '../beam.js';

export const HERO = { ink: '#ECE6D8', tint: '#A7A9B6', base: '#000000', glow: 0.55, sky: 0.05, halftone: 0.75, dot: 4, lens: 0.25, warp: 0.018, core: 1, speed: 1, scale: 1, field: 1e6 };
export const FIELD = { ink: '#ECE6D8', tint: '#3A4FB8', base: '#02030F', glow: 0.75, sky: 0, halftone: 0.9, dot: 5, dust: 0.6, lens: 0.42, spread: 0.3, warp: 0.03, core: 1, speed: 1, scale: 1, field: 1e6 };

/**
 * mountHome5({ ending, choreo, pacing, scope })
 * ending: { duration, start(ctx), frame(te, ctx), reset(ctx) }, driven in real time from the
 *         moment the clock runs out, without pausing.
 * choreo: optional { place(s, sign, slots, G, I), slots(I) } to move the messages differently.
 * pacing: (api) => void, given the sections and the debate's state to shape scrolling.
 */
export function mountHome5({ ending, choreo, pacing, scope }) {
  const track = createTracker(scope);
  const cosmos = createSingularity(document.querySelector('.cosmos'), { ...HERO, dust: 0.035, spread: 0.1 });
  scope.add(() => cosmos.destroy());
  const W = () => window.innerWidth;
  const H = () => window.innerHeight;
  const M = () => Math.min(W(), H());
  const narrow = () => W() < 860;
  const isCurrent = r => r.top <= H() * 0.5 && r.bottom > H() * 0.5;

  /* ---------- 1. Hero, then the sentence out of the void (F) ---------- */
  const heroEl = document.getElementById('top');
  const heroStage = heroEl.querySelector('.stage');
  const emerge = document.getElementById('emerge');
  const heroEnd = () => ({ x: W() / 2, y: H() * 0.5, radius: M() * 0.19 });
  function hero(p, r) {
    heroStage.style.setProperty('--copy', (1 - seg(p, 0.02, 0.18)).toFixed(3));
    heroStage.style.setProperty('--lift', (seg(p, 0, 0.22) * 60).toFixed(1));
    const grow = easeInOut(seg(p, 0.46, 0.8));
    const leave = seg(p, 0.86, 1);
    emerge.style.setProperty('--es', (lerp(0.06, 1, grow) * (1 + leave * 0.12)).toFixed(4));
    emerge.style.setProperty('--eo', (seg(p, 0.45, 0.64) * (1 - leave)).toFixed(3));
    emerge.style.setProperty('--eb', (leave * 8).toFixed(2));
    emerge.setAttribute('aria-hidden', String(seg(p, 0.45, 0.64) * (1 - leave) < 0.5));
    if (!isCurrent(r) && p > 0) return;
    const w = W(), h = H();
    const startR = Math.max(w * 0.62, h * 0.8);
    const end = heroEnd();
    const t = easeInOut(seg(p, 0, 0.42));
    const rad = lerp(startR, end.radius, t);
    const dark = easeInOut(seg(p, 0.42, 0.7));
    const blue = seg(p, 0.5, 1);
    cosmos.setStyle({
      ...HERO,
      spread: Math.min(0.32, 48 / rad), dust: lerp(0.035, 0.45, t),
      glow: lerp(HERO.glow, 0.03, dark), core: lerp(1, 0.12, dark), halftone: lerp(0.75, 0.18, dark), sky: lerp(0.05, 0, dark),
      tint: mixHex(HERO.tint, FIELD.tint, blue), base: mixHex(HERO.base, FIELD.base, blue),
    });
    const out = seg(p, 0.6, 1);
    cosmos.set({ x: w / 2, y: lerp(h * 0.8 + startR, end.y, t), radius: rad, dissolve: out * 0.55, disperse: out * 1.1, fade: 1 });
  }
  emerge.style.setProperty('--ey', '50%');
  track(heroEl, hero);

  /* ---------- 2. Propositions above a horizon (F) ---------- */
  const panorama = document.getElementById('panorama');
  let panels = [];
  function buildPanels() {
    panorama.innerHTML = PROP_FIGURES_3.map(f => `
      <div class="panel">
        <p class="visually-hidden">${escapeHTML(f.text)}</p>
        ${figureSVG(f, { narrow: narrow(), charW: 0.43 })}
        <p class="panel-tension">${escapeHTML(f.tension)}</p>
      </div>`).join('');
    panels = [...panorama.children].map(el => ({ items: stageFigure(el.querySelector('svg')), foot: el.querySelector('.panel-tension') }));
  }
  buildPanels();
  let wasNarrow = narrow();
  scope.on(window, 'resize', () => { if (narrow() !== wasNarrow) { wasNarrow = narrow(); buildPanels(); } });
  const propsEl = document.getElementById('props');
  const horizon = () => { const R = Math.max(W() * 0.75, H() * 1.1); return { x: W() / 2, y: H() * 0.95 + R, radius: R }; };
  const HORIZON = R => ({ ...HERO, tint: FIELD.tint, base: FIELD.base, glow: 0.42, core: 0.55, halftone: 0.4, sky: 0.09, dust: 0.16, lens: 0.25, spread: Math.min(0.32, 40 / R) });
  function props(p, r) {
    const n = panels.length;
    const u = seg(p, 0.05, 0.93) * (n - 0.6);
    const i = Math.min(Math.floor(u), n - 2);
    const pos = Math.min(n - 1, i + easeInOut(seg(u - i, 0.55, 1)));
    panorama.style.setProperty('--tx', `${(-pos * W()).toFixed(1)}px`);
    panels.forEach((pn, j) => {
      const draw = j === 0 ? seg(p, 0.005, 0.13) : seg(u - (j - 0.42), 0, 0.62);
      drawFigure(pn.items, draw);
      pn.foot.style.opacity = seg(draw, 0.8, 1).toFixed(3);
    });
    if (!isCurrent(r)) return;
    const c = easeInOut(seg(p, 0, 0.1));
    const a = heroEnd(), b = horizon();
    cosmos.setStyle(mixStyle(
      { ...HERO, tint: FIELD.tint, base: FIELD.base, glow: 0.03, core: 0.12, halftone: 0.18, sky: 0, dust: 0.45, spread: 0.25 },
      HORIZON(b.radius), c));
    cosmos.set({ x: lerp(a.x, b.x, c), y: lerp(a.y, b.y, c), radius: lerp(a.radius, b.radius, c), dissolve: lerp(0.55, 0, c), disperse: lerp(1.1, 0, c), fade: 1 });
  }
  track(propsEl, props);

  /* ---------- 3. The debate: arguments fall into the singularity (F) ---------- */
  const debateEl = document.getElementById('debate');
  const acc = document.getElementById('acc');
  const plane = document.getElementById('plane');
  const hud = document.getElementById('hud');
  const stream = document.getElementById('stream');
  const deep = document.getElementById('deep');
  const replayBtn = document.getElementById('replay');
  const { affirm, negate } = RAPID;
  const turns = RAPID.turns;
  document.getElementById('a-prop').textContent = RAPID.proposition;
  const sides = {};
  for (const side of ['affirm', 'negate']) {
    const el = document.getElementById(`side-${side}`);
    el.innerHTML = clockHTML(side, RAPID[side]);
    sides[side] = { el, time: el.querySelector('.time'), ticks: [...el.querySelectorAll('.ticks span')], v: -1 };
  }
  document.getElementById('transcript').innerHTML = turns.map(t => `<li>${RAPID[t.side].name}: ${escapeHTML(t.text)}${t.unfinished ? ' (time ran out)' : ''}</li>`).join('');

  const S = buildSchedule(RAPID, { intro: 2.2, opening: 2.2, first: 5.8, decay: 0.78, min: 0.25, final: 1.6 });
  const firstSentence = s => (s.match(/^.*?[.?!”](?=\s|$)/) || [s])[0];
  const msgs = turns.map((t, i) => {
    const el = document.createElement('div');
    el.className = `m ${t.side}${t.unfinished ? ' last' : ''}`;
    const lead = firstSentence(t.text), rest = t.text.slice(lead.length);
    el.innerHTML = `
      <p class="m-by"><b>${RAPID[t.side].name}</b> &nbsp;Turn ${i + 1}</p>
      ${t.replyTo ? `<p class="m-reply">“${escapeHTML(t.replyTo)}”</p>` : ''}
      <p class="m-full">${t.unfinished ? '<span class="typed"></span><span class="caret"></span>' : `<span class="lead">${escapeHTML(lead)}</span><span class="rest">${escapeHTML(rest)}</span>`}</p>
      <p class="m-gist">${escapeHTML(lead)}</p>`;
    stream.appendChild(el);
    const ev = S.turns[i];
    // A finished turn arrives when it is sent; the unfinished one is seen being written.
    const at = t.unfinished ? ev.start : ev.end;
    const next = S.turns[i + 1];
    return {
      el, side: t.side, sign: t.side === 'affirm' ? -1 : 1, at, tau: t.unfinished ? 0.35 : Math.min(0.8, (next ? next.dur : 1) * 0.6),
      typed: el.querySelector('.typed'), text: t.text, unfinished: !!t.unfinished, shown: false, falling: false,
      q: null, alpha: 0,      // where it was last drawn, for the ending
    };
  });

  let G = {};
  function geometry() {
    const w = W(), h = H(), nar = narrow();
    G = {
      w, h, narrow: nar,
      cx: w / 2, yv: h * (nar ? 0.34 : 0.4), R: nar ? w * 0.15 : Math.min(M() * 0.115, 112),
      yb: h * (nar ? 0.58 : 0.62), y1: h * (nar ? 0.49 : 0.53),
      A0: nar ? 0 : Math.min(w * 0.06, 96), A1: nar ? w * 0.18 : Math.min(w * 0.17, 250),
    };
    acc.style.setProperty('--yv', `${G.yv.toFixed(0)}px`);
  }
  geometry();

  // F's path: a message arrives at the bottom (slot 0), shrinks to its first sentence and
  // falls in a spiral into the void, which it reaches at `slots`.
  function placeF(s, sign, slots) {
    const P0 = { x: G.cx + sign * G.A0, y: G.yb, sc: 1, o: 1 };
    const path = u => {
      const k = 1 - u;
      return {
        x: G.cx + sign * G.A1 * Math.pow(k, 1.15) * Math.cos(u * 2.7),
        y: lerp(G.y1, G.yv - 6, 1 - Math.pow(k, 1.7)),
        sc: 0.66 * Math.pow(k, 1.25) + 0.015,
        o: 0.9 * (1 - Math.pow(u, 2.4)),
      };
    };
    if (s < 0) return { ...P0, y: G.yb + -s * 70, o: 1 + s, z: 0 };
    if (s < 1) {
      const e = easeInOut(s), P1 = path(0);
      return { x: lerp(P0.x, P1.x, e), y: lerp(P0.y, P1.y, e), sc: lerp(1, P1.sc, e), o: lerp(1, P1.o, e), z: 0 };
    }
    return { ...path(Math.min(1, (s - 1) / Math.max(1, slots - 1))), z: 0 };
  }
  const place = choreo?.place ? (s, sign, slots, I) => choreo.place(s, sign, slots, G, I) : placeF;
  const slotsFor = choreo?.slots || (I => lerp(5, 12, I));

  let live = { R: 0, I: 0, pressure: 0 };
  let phase = 'idle';            // idle, playing, ending, done
  let debateT = 0;
  function frameDebate(t) {
    debateT = t;
    if (t > 0 && phase === 'idle') phase = 'playing';
    acc.style.setProperty('--in', seg(t, 0, 1.2).toFixed(3));
    const cl = S.clocks(t);
    const now = S.turnAt(t);
    for (const side of ['affirm', 'negate']) {
      const c = sides[side], v = cl[side];
      const shown = Math.ceil(v);
      if (shown !== c.v) {
        c.v = shown;
        c.time.textContent = fmtClock(shown);
        const lit = Math.round(v / 300 * c.ticks.length);
        c.ticks.forEach((tk, i) => tk.classList.toggle('on', i < lit));
      }
      c.el.classList.toggle('is-turn', now?.side === side);
      c.el.classList.toggle('out', side === 'affirm' && t >= S.end);
    }
    const I = S.intensity(t);
    const slots = slotsFor(I);
    // Arrival progress for each message, then its slot: how many have arrived after it.
    const arr = msgs.map(m => easeOut(clamp((t - m.at) / m.tau)));
    let after = 0, swallowed = 0;
    for (let k = msgs.length - 1; k >= 0; k--) {
      after += arr[k];
      const s = after - 1;
      const m = msgs[k];
      const vis = arr[k] > 0 && s < slots;
      if (s >= slots) swallowed++;
      if (vis !== m.shown) { m.el.style.visibility = vis ? 'visible' : 'hidden'; m.shown = vis; }
      if (!vis) { m.q = null; m.alpha = 0; continue; }
      const falling = s > 0.4;
      if (falling !== m.falling) { m.el.classList.toggle('falling', falling); m.falling = falling; }
      const q = place(s, m.sign, slots, I);
      // Swallowed at the horizon: a message fades as it crosses the edge of the void.
      const R = live.R || G.R;
      const edge = clamp((Math.hypot(q.x - G.cx, q.y - G.yv) - R * 0.82) / (R * 0.45));
      m.q = q;
      m.alpha = q.o * (s < 1 ? 1 : edge);
      m.el.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translateX(-50%) scale(${q.sc.toFixed(4)})`;
      m.el.style.opacity = m.alpha.toFixed(3);
      if (m.unfinished) {
        const ev = S.turns[k];
        m.typed.textContent = m.text.slice(0, Math.round(m.text.length * clamp((t - ev.start) / ev.dur)));
      }
    }
    live = { R: G.R * (1 + 0.22 * swallowed / msgs.length), I, pressure: seg(20 - cl.affirm, 0, 20) };
    if (phase === 'idle' || phase === 'playing') driveCosmos();
  }

  // The stage is sticky, but it can sit a little off the top (an elastic edge, a phone's bars);
  // the singularity's canvas is fixed, so it is told where the stage really is.
  const stageTop = () => acc.getBoundingClientRect().top;
  let cosStyle = {}, cosState = {};
  function driveCosmos() {
    const r = debateEl.getBoundingClientRect();
    if (!isCurrent(r)) return;
    const { R, I, pressure } = live;
    const c = easeInOut(clamp(1 - r.top / H()));
    const b = horizon();
    cosStyle = mixStyle(
      HORIZON(b.radius),
      { ...FIELD, glow: lerp(0.62, 0.95, I), dust: lerp(0.45, 0.7, I), halftone: 0.85, spread: Math.min(0.3, 46 / R), speed: lerp(1, 5.5, Math.pow(I, 1.4)) },
      c);
    cosStyle.scale = 1;
    cosState = { x: lerp(b.x, G.cx, c), y: lerp(b.y, G.yv + Math.min(0, stageTop()), c), radius: lerp(b.radius, R * (1 - pressure * 0.08), c), dissolve: 0, disperse: -0.3 * pressure * c, fade: 1 };
    cosmos.setStyle(cosStyle);
    cosmos.set(cosState);
    // Optional, used only by Homepage J: lets an ending begin before the clock runs out. It gets
    // the seconds left to the cut (negative) and the debate's current look, and may override it.
    if (phase === 'playing') ending.lead?.(debateT - S.end, ctx, { live, style: cosStyle, state: cosState });
  }

  /* The ending runs on its own clock from the moment the debate is cut off. Once it has begun it
     never pauses or restarts: if the visitor scrolls away it carries on, and coming back shows
     wherever it has got to. */
  const ctx = {
    cosmos, plane, hud, acc, deep, msgs, FIELD, W, H, M, narrow, stageTop,
    get G() { return G; },
    pivot: null,       // the void when the clock ran out: { x, y, R }, in the stage's pixels
    style: null,       // the singularity's look at that moment
    state: null,
    sizeDeep() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(W() * dpr), h = Math.round(H() * dpr);
      if (deep.width !== w || deep.height !== h) { deep.width = w; deep.height = h; }
      const g = deep.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      return g;
    },
  };
  let te = 0, endRaf = 0, endLast = 0;
  function endTick(now) {
    endRaf = 0;
    if (phase !== 'ending' || scope.dead) return;
    // Real time; a stalled frame delays the motion rather than letting it jump.
    const dt = endLast ? Math.min((now - endLast) / 1000, 0.07) : 1 / 60;
    endLast = now;
    te = Math.min(ending.duration, te + dt);
    if (isCurrent(debateEl.getBoundingClientRect())) ending.frame(te, ctx);
    if (te >= ending.duration) { finishEnding(); return; }
    endRaf = requestAnimationFrame(endTick);
  }
  scope.add(() => { cancelAnimationFrame(endRaf); endRaf = 0; });
  function finishEnding() {
    phase = 'done';
    replayBtn.hidden = false;
    requestAnimationFrame(() => replayBtn.classList.add('shown'));
  }
  track(debateEl, (p, r) => {
    if (phase === 'idle' || phase === 'playing') driveCosmos();
    else if (phase === 'ending' || phase === 'done') { if (isCurrent(r)) ending.frame(te, ctx); }
  });
  scope.on(window, 'resize', () => {
    geometry();
    if (phase === 'ending' || phase === 'done') { ctx.pivot = { ...ctx.pivot, x: G.cx, y: G.yv }; ending.frame(te, ctx); }
  });

  const play = player(debateEl, {
    end: S.end,
    frame: frameDebate,
    gate: r => r.top <= H() * 0.15 && r.bottom >= H() * 0.9,
    done(still) {
      acc.classList.add('stopped');
      if (still) { phase = 'done'; return; }
      // The clock runs out. Everything stops where it is, including time in the field, and in the
      // same frame the camera begins, imperceptibly at first, to pull away.
      phase = 'ending';
      ctx.pivot = { x: G.cx, y: G.yv, R: live.R * (1 - live.pressure * 0.08) };
      ctx.style = { ...cosStyle, speed: 0 };
      ctx.state = { ...cosState, x: G.cx, y: G.yv, radius: ctx.pivot.R };
      cosmos.setStyle({ speed: 0 });
      te = 0;
      ending.start?.(ctx);
      ending.frame(te, ctx);
      endLast = 0;
      endRaf = requestAnimationFrame(endTick);
    },
  }, scope);
  replayBtn.addEventListener('click', () => {
    cancelAnimationFrame(endRaf); endRaf = 0;
    ending.reset(ctx);
    te = 0;
    phase = 'idle';
    acc.classList.remove('stopped');
    replayBtn.classList.remove('shown');
    replayBtn.hidden = true;
    cosmos.setStyle({ speed: 1, scale: 1 });
    play.replay();
  });
  document.fonts.ready.then(() => { if (scope.dead) return; geometry(); frameDebate(0); });

  /* ---------- 4. Public and private (F) ---------- */
  const modesEl = document.getElementById('modes');
  // The singularity the debate left behind stays a point of dust behind the modes.
  track(modesEl, (p, r) => {
    if (!isCurrent(r)) return;
    cosmos.setStyle({ ...FIELD, speed: 1 });
    cosmos.set({ x: W() / 2, y: H() / 2, radius: 3, dissolve: 0.94, disperse: 2.7, fade: 0.45 });
  }, 'through');
  const ladder = document.getElementById('ladder');
  const ladderStatus = document.getElementById('ladder-status');
  function renderLadder() {
    ladder.innerHTML = LEADERBOARD.map(x => `
      <li class="${x.you ? 'you' : ''}" data-name="${x.name}"><span class="num rank">${x.rank}</span><span>${x.name}${x.you ? ' (you)' : ''}</span><span class="num elo">${x.elo}</span></li>`).join('');
  }
  renderLadder();
  if (motionAllowed()) {
    let visible = false, running = false;
    scope.observe(new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && !running) cycle(); })).observe(ladder);
    const wait = ms => new Promise(res => scope.timeout(res, ms));
    async function cycle() {
      running = true;
      while (visible && !scope.dead) {
        renderLadder();
        for (let s = 1; s <= 4; s++) { ladderStatus.innerHTML = `Searching near 1486 &nbsp;${fmtClock(s)}`; await wait(800); }
        ladderStatus.textContent = 'Matched with theo.v, 1502. Debating.';
        await wait(1800);
        ladderStatus.textContent = 'Won. Your rating rises by 16.';
        const h = ladder.children[0].getBoundingClientRect().height;
        const you = ladder.querySelector('.you');
        you.style.transform = `translateY(${-2 * h}px)`;
        you.querySelector('.elo').innerHTML = '1502<span class="gain">+16</span>';
        you.querySelector('.rank').textContent = '35';
        for (const name of ['oskar.l', 'sana.q']) {
          const row = ladder.querySelector(`[data-name="${name}"]`);
          row.style.transform = `translateY(${h}px)`;
          row.querySelector('.rank').textContent = String(Number(row.querySelector('.rank').textContent) + 1);
        }
        await wait(3600);
      }
      running = false;
    }
  }
  const minSeg = document.getElementById('inv-min');
  minSeg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    minSeg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  });
  // "Create invite link" asks a visitor to sign up first (handled by the page, see Index.tsx).

  /* ---------- 5. The judge reads every word again (G) ---------- */
  const judgeEl = document.getElementById('judge');
  const judgeStage = judgeEl.querySelector('.stage');
  const rrLines = document.getElementById('rr-lines');
  rrLines.innerHTML = turns.map((t, i) => `<li class="${t.side}"><span class="n">${i + 1}</span><p>${escapeHTML(t.text)}</p></li>`).join('');
  const lineEls = [...rrLines.children];
  const stepsEl = document.getElementById('rr-steps');
  stepsEl.innerHTML = CRITERIA.map(c => `<span>${c.name}</span>`).join('');
  const stepEls = [...stepsEl.children];
  const critEl = document.getElementById('rr-crit');
  const beamEl = document.getElementById('beam-svg');
  const fulcrum = document.getElementById('fulcrum');
  const names = [affirm.name, negate.name];
  document.getElementById('rr-verdict').innerHTML = `
    <h3>${negate.name} wins, arguing against.</h3>
    <p>${escapeHTML(J.summary)}</p>
    <p class="meta">${affirm.name} <span class="num">${affirm.elo} ${fmtDelta(-J.delta)}</span> &nbsp; ${negate.name} <span class="num">${negate.elo}</span> <span class="num up">${fmtDelta(J.delta)}</span></p>`;
  document.getElementById('ledger').insertAdjacentHTML('beforeend', `
    <thead><tr><th scope="col">Criterion</th><th scope="col">For: ${affirm.name}</th><th scope="col">Against: ${negate.name}</th><th scope="col">Finding</th></tr></thead>
    <tbody>${CRITERIA.map(c => `<tr><th scope="row">${c.name}</th><td>${c.levels[J.affirm[c.key] - 1]}</td><td>${c.levels[J.negate[c.key] - 1]}</td><td>${escapeHTML(J.findings[c.key].text)}</td></tr>`).join('')}</tbody>`);
  const A0 = i => 0.12 + i * 0.125;
  // Phones get one column without the transcript window: each criterion shows the lines it cites
  // under its finding, and slides in from the side the reader is scrolling towards.
  const phone = window.matchMedia('(max-width: 860px)');
  let shownCrit = -2;
  function quotesHTML(c) {
    return J.findings[c.key].turns.map(n => {
      const t = turns[n - 1];
      return `<li class="${t.side}"><span class="who">${RAPID[t.side].name}</span><p>${escapeHTML(t.text)}</p></li>`;
    }).join('');
  }
  // Keep only the quotes that fit above the bottom of the screen, and say how many are left out.
  function fitQuotes() {
    const list = critEl.querySelector('.quotes');
    const more = critEl.querySelector('.more');
    if (!list || !phone.matches) return;
    const limit = judgeStage.clientHeight - parseFloat(getComputedStyle(judgeStage).paddingBottom);
    const top = el => { let y = 0; for (let e = el; e && e !== judgeStage; e = e.offsetParent) y += e.offsetTop; return y; };
    const items = [...list.children];
    let hidden = 0;
    for (let k = items.length - 1; k > 0; k--) {
      const reserve = hidden ? 0 : more.offsetHeight || 20;
      if (top(items[k]) + items[k].offsetHeight + reserve <= limit) break;
      items[k].hidden = true; hidden++;
    }
    more.textContent = hidden ? `and ${hidden} more ${hidden === 1 ? 'line' : 'lines'}` : '';
    more.hidden = !hidden;
  }
  function renderCrit(i) {
    if (i === shownCrit) return;
    const dir = i > shownCrit ? 1 : -1;
    const slide = shownCrit >= 0 && i >= 0;
    shownCrit = i;
    const c = CRITERIA[Math.max(0, i)];
    const a = J.affirm[c.key], n = J.negate[c.key];
    critEl.innerHTML = `
      <h3>${c.name}<span class="of">${Math.max(0, i) + 1} of ${CRITERIA.length}</span></h3>
      <p class="test">${c.test}</p>
      <p class="lv"><span>${affirm.name} ${dotsHTML(a)} ${c.levels[a - 1]}</span><span class="n">${c.levels[n - 1]} ${dotsHTML(n)} ${negate.name}</span></p>
      <p class="finding">${escapeHTML(J.findings[c.key].text)}</p>
      <ol class="quotes" aria-hidden="true">${quotesHTML(c)}</ol>
      <p class="more" aria-hidden="true" hidden></p>`;
    critEl.style.opacity = i < 0 ? '0' : '1';
    fitQuotes();
    if (slide && phone.matches && motionAllowed()) {
      critEl.classList.remove('enter');
      critEl.style.setProperty('--dir', String(dir));
      void critEl.offsetWidth;
      critEl.classList.add('enter');
    }
    const cited = new Set(i < 0 ? [] : J.findings[c.key].turns);
    lineEls.forEach((li, k) => li.classList.toggle('cited', cited.has(k + 1)));
  }
  function readTarget(i) {
    const box = rrLines.parentElement.clientHeight;
    if (i < 0) return 0;
    const ts = J.findings[CRITERIA[i].key].turns;
    const mid = ts.reduce((s, n) => s + lineEls[n - 1].offsetTop + lineEls[n - 1].offsetHeight / 2, 0) / ts.length;
    return Math.min(0, box / 2 - mid);
  }
  function judge(p, r) {
    judgeStage.style.setProperty('--ro', seg(p, 0, 0.07).toFixed(3));
    let aff = 0, neg = 0, cur = -1;
    CRITERIA.forEach((c, i) => {
      const w = seg(p, A0(i) + 0.04, A0(i) + 0.1);
      aff += J.affirm[c.key] * w;
      neg += J.negate[c.key] * w;
      if (p >= A0(i)) cur = i;
      stepEls[i].className = p >= A0(i) + 0.125 ? 'done' : p >= A0(i) ? 'now' : '';
    });
    beamEl.innerHTML = beamSVG(aff, neg, names);
    renderCrit(cur);
    const k = cur < 0 ? -1 : cur;
    const nxt = Math.min(CRITERIA.length - 1, k + 1);
    const f = k < 0 ? seg(p, 0.06, A0(0)) : easeInOut(seg(p, A0(k) + 0.08, A0(k) + 0.125));
    const yA = readTarget(k), yB = readTarget(k < 0 ? 0 : nxt);
    rrLines.style.setProperty('--rr-y', `${lerp(yA, yB, k === CRITERIA.length - 1 ? 0 : f).toFixed(1)}px`);
    judgeStage.classList.toggle('decided', p > 0.88);
    if (p > 0.88) lineEls.forEach(li => li.classList.remove('cited'));
    if (!isCurrent(r)) return;
    const fr = fulcrum.getBoundingClientRect();
    const c = easeInOut(seg(p, 0, 0.1));
    const out = easeInOut(seg(p, 0.92, 1));
    cosmos.setStyle({ ...FIELD, glow: 0.65, dust: 0.45, speed: 1, spread: 0.3 });
    cosmos.set({
      x: lerp(W() / 2, fr.left + fr.width / 2, c), y: lerp(H() / 2, fr.top + fr.height / 2, c),
      radius: lerp(lerp(3, fr.width / 2, c), 3, out),
      dissolve: lerp(lerp(0.94, 0, c), 0.94, out), disperse: lerp(lerp(2.7, 0, c), 2.7, out), fade: lerp(lerp(0.45, 1, c), 0.45, out),
    });
  }
  track(judgeEl, judge);

  /* ---------- 6. The invitation: Sample B's zoom, back in the hero's palette (F) ---------- */
  const ctaEl = document.getElementById('begin');
  const ctaStage = ctaEl.querySelector('.stage');
  track(ctaEl, (p, r) => {
    const c = easeOut(seg(p, 0, 0.6));
    ctaStage.style.setProperty('--co', seg(p, 0.35, 0.65).toFixed(3));
    if (r.top > H() * 0.5) return;
    const sr = ctaStage.getBoundingClientRect();
    const R = lerp(3, Math.min(W() * 0.34, H() * 0.36), c);
    cosmos.setStyle(mixStyle({ ...FIELD, glow: 0.8, dust: 0.6 }, { ...HERO, glow: 0.58, dust: 0.45, halftone: 0.66 }, seg(p, 0, 0.5)));
    cosmos.setStyle({ spread: Math.min(0.3, 64 / Math.max(R, 1)), speed: 1 });
    cosmos.set({ x: W() / 2, y: sr.top + sr.height / 2, radius: R, dissolve: lerp(0.94, 0, c), disperse: lerp(2.7, 0, c), fade: lerp(0.45, 1, c) });
  });

  hero(0, heroEl.getBoundingClientRect());
  cosmos.set({}, true);

  pacing?.({
    sections: { hero: heroEl, props: propsEl, debate: debateEl, modes: modesEl, judge: judgeEl, begin: ctaEl },
    debate: {
      el: debateEl,
      get phase() { return phase; },
      // Where the debate's stage is pinned, in page coordinates.
      pinStart: () => debateEl.offsetTop,
      pinEnd: () => debateEl.offsetTop + debateEl.offsetHeight - H(),
    },
  });

  // Optional, used only by Homepage J's cursor light: the singularity, to know where its void is.
  return { cosmos };
}
