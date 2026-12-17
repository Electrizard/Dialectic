import { createSingularity } from '../shared/singularity.js';
import { track, seg, lerp, clamp, easeInOut, easeOut } from '../shared/scroll.js';
import { mountSwitcher, motionAllowed, fmtClock, escapeHTML, mixStyle, mixHex, inviteCode, dotsHTML, fmtDelta } from '../shared/lab.js';
import { RAPID, RAPID_JUDGMENT as J, CRITERIA, LEADERBOARD, PROP_FIGURES_3 } from '../shared/data.js';
import { figureSVG, stageFigure, drawFigure } from '../shared/figures.js';
import { buildSchedule, player, clockHTML } from '../shared/playback.js';
import { beamSVG } from '../shared/beam.js';

mountSwitcher('home-g');

const HERO = { ink: '#ECE6D8', tint: '#A7A9B6', base: '#000000', glow: 0.55, sky: 0.05, halftone: 0.75, dot: 4, lens: 0.25, warp: 0.018, core: 1, speed: 1 };
const FIELD = { ink: '#ECE6D8', tint: '#3A4FB8', base: '#02030F', glow: 0.75, sky: 0, halftone: 0.9, dot: 5, dust: 0.6, lens: 0.42, spread: 0.3, warp: 0.03, core: 1, speed: 1 };
// The void the propositions are drawn in: the hero's soft light, in cobalt.
const WITHIN = { ...HERO, tint: FIELD.tint, base: FIELD.base, glow: 0.4, core: 0.5, halftone: 0.36, dust: 0.22, sky: 0.08, lens: 0.3, warp: 0.02 };
const cosmos = createSingularity(document.querySelector('.cosmos'), { ...HERO, dust: 0.035, spread: 0.1 });

const W = () => window.innerWidth;
const H = () => window.innerHeight;
const M = () => Math.min(W(), H());
const narrow = () => W() < 860;
const isCurrent = r => r.top <= H() * 0.5 && r.bottom > H() * 0.5;
const easeIn = t => t * t * t;

/* ---------- 1. Hero, the sentence, and the passage into the void ---------- */
const heroEl = document.getElementById('top');
const heroStage = heroEl.querySelector('.stage');
const emerge = document.getElementById('emerge');
const innerR = () => (narrow() ? W() * 0.47 : Math.min(M() * 0.45, W() * 0.34));
function hero(p, r) {
  heroStage.style.setProperty('--copy', (1 - seg(p, 0.02, 0.17)).toFixed(3));
  heroStage.style.setProperty('--lift', (seg(p, 0, 0.2) * 60).toFixed(1));
  // The sentence grows out of the void; then we pass through it.
  const grow = easeInOut(seg(p, 0.44, 0.74));
  const pass = easeIn(seg(p, 0.8, 1));
  emerge.style.setProperty('--es', (lerp(0.05, 1, grow) * lerp(1, 3.6, pass)).toFixed(4));
  const op = seg(p, 0.45, 0.63) * (1 - seg(p, 0.84, 0.97));
  emerge.style.setProperty('--eo', op.toFixed(3));
  emerge.setAttribute('aria-hidden', String(op < 0.5));

  if (!isCurrent(r) && p > 0) return;
  const w = W(), h = H();
  const startR = Math.max(w * 0.62, h * 0.8);
  const endR = M() * 0.19;
  const t = easeInOut(seg(p, 0, 0.4));
  const dark = easeInOut(seg(p, 0.4, 0.62));
  const open = easeInOut(seg(p, 0.78, 1));       // the void opens around us
  const light = seg(p, 0.84, 1);                 // and its light comes back, softer and blue
  const blue = seg(p, 0.5, 1);
  const rad = p < 0.78 ? lerp(startR, endR, t) : lerp(endR, innerR(), open);
  const base = {
    ...HERO, spread: Math.min(0.32, 48 / rad), dust: lerp(0.035, 0.3, t),
    glow: lerp(HERO.glow, 0.03, dark), core: lerp(1, 0.12, dark), halftone: lerp(0.75, 0.16, dark), sky: lerp(0.05, 0, dark),
    tint: mixHex(HERO.tint, FIELD.tint, blue), base: mixHex(HERO.base, FIELD.base, blue),
  };
  cosmos.setStyle(mixStyle(base, { ...WITHIN, spread: Math.min(0.3, 44 / rad) }, light));
  cosmos.set({ x: w / 2, y: p < 0.78 ? lerp(h * 0.8 + startR, h * 0.5, t) : h * 0.5, radius: rad, dissolve: 0, disperse: 0, fade: 1 });
}
track(heroEl, hero);

/* ---------- 2. Propositions, drawn one at a time inside the void ---------- */
const frame = document.getElementById('frame');
let figs = [];
function buildFigs() {
  frame.innerHTML = PROP_FIGURES_3.map(f => `
    <div class="fig">
      <p class="visually-hidden">${escapeHTML(f.text)}</p>
      ${figureSVG(f, { narrow: narrow(), charW: 0.47 })}
      <p class="fig-tension">${escapeHTML(f.tension)}</p>
    </div>`).join('');
  figs = [...frame.children].map(el => ({ el, items: stageFigure(el.querySelector('svg')), foot: el.querySelector('.fig-tension'), on: true }));
}
function sizeFrame() {
  const R = innerR();
  frame.style.setProperty('--fw', `${(R * (narrow() ? 1.86 : 1.7)).toFixed(0)}px`);
  frame.style.setProperty('--fh', `${(R * (narrow() ? 1.9 : 1.5)).toFixed(0)}px`);
}
buildFigs(); sizeFrame();
let wasNarrow = narrow();
addEventListener('resize', () => { sizeFrame(); if (narrow() !== wasNarrow) { wasNarrow = narrow(); buildFigs(); } });

const propsEl = document.getElementById('props');
function props(p, r) {
  const n = figs.length;
  const u = seg(p, 0.03, 0.97) * n;
  figs.forEach((f, j) => {
    const l = u - j;
    const draw = seg(l, 0, 0.5);
    const erase = j < n - 1 ? seg(l, 0.74, 0.98) : 0;
    // Each figure is drawn, held, then taken back in the order it was drawn.
    const prog = erase > 0 ? 1 - erase : draw;
    drawFigure(f.items, prog);
    f.foot.style.opacity = seg(prog, 0.82, 1).toFixed(3);
    const on = prog > 0;
    if (on !== f.on) { f.el.style.visibility = on ? 'visible' : 'hidden'; f.on = on; }
  });
  if (!isCurrent(r)) return;
  const R = innerR();
  cosmos.setStyle({ ...WITHIN, spread: Math.min(0.3, 44 / R) });
  cosmos.set({ x: W() / 2, y: H() / 2, radius: R, dissolve: 0, disperse: 0, fade: 1 });
}
track(propsEl, props);

/* ---------- 3. The debate: crossfire ---------- */
const debateEl = document.getElementById('debate');
const xf = document.getElementById('xf');
const view = document.getElementById('view');
const world = document.getElementById('world');
const threadsSvg = document.getElementById('threads');
const head = xf.querySelector('.xf-head');
const replayBtn = document.getElementById('replay');
const { affirm, negate } = RAPID;
const turns = RAPID.turns;
document.getElementById('xf-prop').textContent = RAPID.proposition;
const sides = {};
for (const side of ['affirm', 'negate']) {
  const el = document.getElementById(`side-${side}`);
  el.innerHTML = clockHTML(side, RAPID[side]);
  sides[side] = { el, time: el.querySelector('.time'), ticks: [...el.querySelectorAll('.ticks span')], v: -1 };
}
document.getElementById('transcript').innerHTML = turns.map(t => `<li>${RAPID[t.side].name}: ${escapeHTML(t.text)}${t.unfinished ? ' (time ran out)' : ''}</li>`).join('');

// Typing is visible here, so the first turn is written slowly enough to read along.
const S = buildSchedule(RAPID, { intro: 1.8, first: 6.2, decay: 0.79, min: 0.24, final: 1.7 });
const lanes = { affirm: document.getElementById('lane-affirm'), negate: document.getElementById('lane-negate') };
const msgs = turns.map((t, k) => {
  const next = turns[k + 1];
  let body = escapeHTML(t.text);
  if (next?.replyTo && t.text.includes(next.replyTo)) body = body.replace(escapeHTML(next.replyTo), `<mark>${escapeHTML(next.replyTo)}</mark>`);
  const el = document.createElement('div');
  el.className = `msg${t.unfinished ? ' last' : ''}`;
  el.innerHTML = `
    <p class="msg-by"><b>${RAPID[t.side].name}</b> &nbsp;Turn ${k + 1}</p>
    ${t.replyTo ? `<p class="msg-quote"><span>“${escapeHTML(t.replyTo)}”</span></p>` : ''}
    <div class="msg-body"><span class="full">${body}${t.unfinished ? '<span class="caret"></span>' : ''}</span><span class="typing"></span></div>`;
  lanes[t.side].appendChild(el);
  return { el, side: t.side, text: t.text, typing: el.querySelector('.typing'), mark: el.querySelector('mark'), quote: el.querySelector('.msg-quote span'), unfinished: !!t.unfinished, chars: -1, state: '' };
});
const paths = turns.map((t, k) => {
  if (!k || !t.replyTo) return null;
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('class', t.side);
  p.setAttribute('pathLength', '1');
  threadsSvg.appendChild(p);
  return p;
});

let L = null;   // layout, in world coordinates at scale 1
function layout() {
  const vw = view.clientWidth;
  const nar = narrow();
  const LW = nar ? vw * 0.8 : Math.min(vw * 0.34, 560);
  const pad = nar ? 14 : Math.max(24, vw * 0.025);
  Object.values(lanes).forEach(l => { l.style.width = `${LW}px`; l.style.left = '0px'; l.style.transform = 'none'; });
  world.style.transform = 'none';
  const y = [], h = [];
  const bottom = { affirm: 0, negate: 0 };
  msgs.forEach((m, k) => {
    m.el.style.top = '0px';
    h[k] = m.el.offsetHeight;
    // A reply begins partway down the turn it answers, so the exchange reads as a stair.
    y[k] = k === 0 ? 0 : Math.max(nar ? y[k - 1] + h[k - 1] + 18 : y[k - 1] + h[k - 1] * 0.5, bottom[m.side] + 22);
    bottom[m.side] = y[k] + h[k];
    m.el.style.top = `${y[k].toFixed(0)}px`;
  });
  // Thread ends: x from each lane's left edge, y in world coordinates.
  const ends = msgs.map((m, k) => {
    const lr = lanes[m.side].getBoundingClientRect();
    const out = {};
    if (m.mark) {
      const r = m.mark.getClientRects()[0];
      out.src = { x: (m.side === 'affirm' ? r.right : r.left) - lr.left, y: r.top - lr.top + r.height / 2 };
    }
    if (m.quote) {
      const r = m.quote.getBoundingClientRect();
      out.tgt = { x: (m.side === 'affirm' ? r.right : r.left) - lr.left, y: r.top - lr.top + r.height / 2 };
    }
    return out;
  });
  L = { LW, pad, y, h, ends, height: Math.max(...msgs.map((_, k) => y[k] + h[k])) + 200 };
  cam.snap = true;
}
const cam = { sc: 1, y: 0, snap: true, lastT: 0, override: null };

function applyCamera(t, I, activeK) {
  const vw = view.clientWidth, vh = view.clientHeight;
  const top = 8;
  view.style.top = `${head.offsetHeight}px`;
  let sc, camY, camX = 0;
  if (cam.override) ({ sc, y: camY, x: camX = 0 } = cam.override);
  else {
    const scMin = narrow() ? 0.56 : 0.4;
    sc = lerp(1, scMin, easeInOut(seg(I, 0.28, 0.92)));
    const k = Math.max(0, activeK);
    const target = Math.max(0, L.y[k] + L.h[k] - (vh - top - 48) / sc);
    const dt = Math.max(0, t - cam.lastT);
    cam.y = cam.snap || dt > 0.4 ? target : cam.y + (target - cam.y) * (1 - Math.exp(-dt * 6));
    cam.sc = sc;
    camY = cam.y;
  }
  cam.snap = false;
  cam.lastT = t;
  const ww = vw / sc;
  world.style.width = `${ww.toFixed(0)}px`;
  world.style.transform = `translate(${camX.toFixed(1)}px, ${top}px) scale(${sc.toFixed(4)}) translate(0px, ${(-camY).toFixed(1)}px)`;
  const lx = { affirm: L.pad, negate: ww - L.LW - L.pad };
  lanes.affirm.style.transform = `translateX(${lx.affirm.toFixed(1)}px)`;
  lanes.negate.style.transform = `translateX(${lx.negate.toFixed(1)}px)`;
  threadsSvg.setAttribute('width', ww.toFixed(0));
  threadsSvg.setAttribute('height', String(L.height));
  return { lx, sc, top, vw, vh };
}

let live = { R: 100, y: 0, I: 0, pressure: 0 };
let stopped = false;
function frameDebate(t) {
  if (!L) return;
  xf.style.setProperty('--in', seg(t, 0, 1).toFixed(3));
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
  // Which turn is being written, and how much of it.
  let activeK = -1;
  msgs.forEach((m, k) => {
    const ev = S.turns[k];
    let state;
    if (t < ev.start) state = 'off';
    else if (m.unfinished) state = 'typing';
    else if (t < ev.end) state = 'typing';
    else state = 'done';
    if (state !== 'off') activeK = k;
    if (state === 'typing') {
      const f = m.unfinished ? clamp((t - ev.start) / ev.dur) : clamp((t - ev.start) / (ev.dur * 0.9));
      const n = Math.round(m.text.length * f);
      if (n !== m.chars) {
        m.chars = n;
        m.typing.innerHTML = escapeHTML(m.text.slice(0, n)) + (m.unfinished ? '<span class="caret"></span>' : '');
      }
    }
    const aged = activeK >= 0 && k < activeK - 3;
    const key = `${state}${aged ? 'a' : ''}`;
    if (key !== m.state) {
      m.el.classList.toggle('on', state !== 'off');
      m.el.classList.toggle('done', state === 'done');
      m.el.classList.toggle('aged', aged);
      if (state !== 'typing') { m.chars = -1; m.typing.textContent = ''; }
      m.state = key;
    }
    if (m.mark) m.mark.classList.toggle('lit', t >= S.turns[k + 1].start);
  });
  const I = S.intensity(t);
  const g = applyCamera(t, I, activeK);
  // Threads: from the phrase answered to the quote that answers it.
  paths.forEach((p, k) => {
    if (!p) return;
    const ev = S.turns[k];
    if (t < ev.start) { p.style.display = 'none'; return; }
    const a = L.ends[k - 1].src, b = L.ends[k].tgt;
    if (!a || !b) return;
    const x1 = g.lx[msgs[k - 1].side] + a.x, y1 = a.y;
    const x2 = g.lx[msgs[k].side] + b.x, y2 = b.y;
    const dx = (x2 - x1) * 0.55;
    p.style.display = '';
    p.setAttribute('d', `M${x1.toFixed(1)} ${y1.toFixed(1)}C${(x1 + dx).toFixed(1)} ${y1.toFixed(1)} ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`);
    p.style.strokeDashoffset = (1 - easeOut(clamp((t - ev.start) / Math.min(0.55, ev.dur * 0.5)))).toFixed(3);
    p.style.opacity = Math.max(0.3, 1 - (activeK - k) * 0.05).toFixed(3);
  });
  // The void sits between the columns and widens as the view pulls back. On a phone the
  // columns stack, so it waits between the two clocks instead, clear of the text.
  const gap = g.vw - 2 * (L.pad + L.LW) * g.sc;
  live = {
    R: narrow() ? lerp(26, 40, I) : clamp(gap * 0.4, 90, M() * 0.37), y: narrow() ? clockRowY() : head.offsetHeight + g.vh * 0.5, I,
    pressure: seg(20 - cl.affirm, 0, 20),
  };
  if (!stopped) driveCosmos();
}
function clockRowY() {
  const r = sides.affirm.el.getBoundingClientRect();
  return r.top + r.height / 2;
}
function driveCosmos() {
  const r = debateEl.getBoundingClientRect();
  if (!isCurrent(r)) return;
  const { R, y, I, pressure } = live;
  const c = easeInOut(clamp(1 - r.top / H()));
  const R0 = innerR();
  cosmos.setStyle(mixStyle(
    { ...WITHIN, spread: Math.min(0.3, 44 / R0) },
    { ...FIELD, glow: lerp(0.6, 0.92, I), dust: lerp(0.45, 0.7, I), halftone: 0.82, spread: Math.min(0.3, 46 / R), speed: lerp(1, 5, Math.pow(I, 1.4)) },
    c));
  cosmos.set({ x: W() / 2, y: lerp(H() / 2, y, c), radius: lerp(R0, R * (1 - pressure * 0.06), c), dissolve: 0, disperse: -0.3 * pressure * c, fade: 1 });
}
track(debateEl, () => { if (!stopped) driveCosmos(); });

let timers = [], post = 0;
function settleOnLast() {
  // After the cut the view returns to full size, on the one unfinished sentence.
  const k = msgs.length - 1;
  const vh = view.clientHeight, top = 8;
  const from = { sc: cam.sc, y: cam.y };
  const to = { sc: 1, y: Math.max(0, L.y[k] + L.h[k] / 2 - (vh - top) * 0.68), x: narrow() ? 0 : view.clientWidth / 2 - (L.pad + L.LW / 2) };
  const t0 = performance.now();
  const fromR = live.R, fromY = live.y;
  const step = now => {
    const e = easeInOut(clamp((now - t0) / 2600));
    cam.override = { sc: lerp(from.sc, to.sc, e), y: lerp(from.y, to.y, e), x: lerp(0, to.x, e) };
    applyCamera(0, 0, k);
    // The void draws back above the sentence it has just interrupted.
    cosmos.set(narrow() ? { radius: lerp(fromR, 32, e), y: clockRowY() } : { radius: lerp(fromR, M() * 0.12, e), y: lerp(fromY, head.offsetHeight + vh * 0.3, e) });
    if (e < 1) post = requestAnimationFrame(step);
  };
  post = requestAnimationFrame(step);
}
const play = player(debateEl, {
  end: S.end,
  frame: frameDebate,
  gate: r => r.top <= H() * 0.06 && r.bottom >= H() * 0.9,
  done(still) {
    xf.classList.add('stopped');
    if (still) return;
    stopped = true;
    cosmos.setStyle({ speed: 0 });
    timers.push(setTimeout(() => { xf.classList.add('cut'); settleOnLast(); }, 900));
    timers.push(setTimeout(() => { cosmos.setStyle({ speed: 0.2 }); replayBtn.hidden = false; }, 4200));
  },
});
replayBtn.addEventListener('click', () => {
  timers.forEach(clearTimeout); timers = [];
  cancelAnimationFrame(post);
  cam.override = null; cam.snap = true;
  xf.classList.remove('stopped', 'cut');
  replayBtn.hidden = true;
  stopped = false;
  cosmos.setStyle({ speed: 1 });
  play.replay();
});
document.fonts.ready.then(() => { layout(); frameDebate(0); });
addEventListener('resize', () => { layout(); });

/* ---------- 4. Public and private (Sample E) ---------- */
const modesEl = document.getElementById('modes');
track(modesEl, (p, r) => {
  if (!isCurrent(r)) return;
  const k = seg(p, 0.05, 0.35);
  cosmos.setStyle({ ...FIELD, speed: 1 });
  cosmos.set({ x: W() / 2, y: H() / 2, radius: lerp(M() * 0.1, 3, k), dissolve: lerp(0.3, 0.94, k), disperse: lerp(0.4, 2.7, k), fade: lerp(0.5, 0.45, k) });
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
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible && !running) cycle(); }).observe(ladder);
  const wait = ms => new Promise(res => setTimeout(res, ms));
  async function cycle() {
    running = true;
    while (visible) {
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
const invOut = document.getElementById('invite-out');
document.getElementById('inv-create').addEventListener('click', () => {
  invOut.innerHTML = `<code>${location.host}/custom-game/${inviteCode()}</code><small>Works for 24 hours. The debate starts when they join.</small>`;
});

/* ---------- 5a. The judge reads every word again ---------- */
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
let shownCrit = -2;
function renderCrit(i) {
  if (i === shownCrit) return;
  shownCrit = i;
  const c = CRITERIA[Math.max(0, i)];
  const a = J.affirm[c.key], n = J.negate[c.key];
  critEl.innerHTML = `
    <h3>${c.name}</h3>
    <p class="test">${c.test}</p>
    <p class="lv"><span>${affirm.name} ${dotsHTML(a)} ${c.levels[a - 1]}</span><span class="n">${c.levels[n - 1]} ${dotsHTML(n)} ${negate.name}</span></p>
    <p class="finding">${escapeHTML(J.findings[c.key].text)}</p>`;
  critEl.style.opacity = i < 0 ? '0' : '1';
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
  // The reading column travels to the passages each criterion rests on.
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

/* ---------- 5b. The written judgment ---------- */
document.getElementById('op-paras').innerHTML = J.paragraphs.map(x => `
  <li><p>${escapeHTML(x.text)}</p>${x.turns.length ? `<span class="refs">Turn${x.turns.length > 1 ? 's' : ''} ${x.turns.join(', ')}</span>` : ''}</li>`).join('');
track(document.querySelector('.opinion'), (p, r) => {
  if (!isCurrent(r)) return;
  cosmos.setStyle({ ...FIELD, speed: 1 });
  cosmos.set({ x: W() / 2, y: H() / 2, radius: 3, dissolve: 0.94, disperse: 2.7, fade: 0.45 });
}, 'through');

/* ---------- 6. The invitation: Sample B's zoom, back in the hero's palette ---------- */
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
