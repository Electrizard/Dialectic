import { createSingularity } from '../shared/singularity.js';
import { track, seg, lerp, clamp, easeInOut, easeOut } from '../shared/scroll.js';
import { mountSwitcher, motionAllowed, fmtClock, escapeHTML, mixStyle, mixHex, inviteCode, dotsHTML, fmtDelta } from '../shared/lab.js';
import { RAPID, RAPID_JUDGMENT as J, CRITERIA, LEADERBOARD, PROP_FIGURES_3 } from '../shared/data.js';
import { figureSVG, stageFigure, drawFigure } from '../shared/figures.js';
import { buildSchedule, player, clockHTML } from '../shared/playback.js';
import { beamSVG } from '../shared/beam.js';

mountSwitcher('home-f');

/* The hero's monochrome light, the cobalt field of the middle sections. */
const HERO = { ink: '#ECE6D8', tint: '#A7A9B6', base: '#000000', glow: 0.55, sky: 0.05, halftone: 0.75, dot: 4, lens: 0.25, warp: 0.018, core: 1, speed: 1 };
const FIELD = { ink: '#ECE6D8', tint: '#3A4FB8', base: '#02030F', glow: 0.75, sky: 0, halftone: 0.9, dot: 5, dust: 0.6, lens: 0.42, spread: 0.3, warp: 0.03, core: 1, speed: 1 };
const cosmos = createSingularity(document.querySelector('.cosmos'), { ...HERO, dust: 0.035, spread: 0.1 });

const W = () => window.innerWidth;
const H = () => window.innerHeight;
const M = () => Math.min(W(), H());
const narrow = () => W() < 860;
const isCurrent = r => r.top <= H() * 0.5 && r.bottom > H() * 0.5;

/* ---------- 1. Hero (Sample A), then the sentence out of the void ---------- */
const heroEl = document.getElementById('top');
const heroStage = heroEl.querySelector('.stage');
const emerge = document.getElementById('emerge');
const heroEnd = () => ({ x: W() / 2, y: H() * 0.5, radius: M() * 0.19 });
function hero(p, r) {
  heroStage.style.setProperty('--copy', (1 - seg(p, 0.02, 0.18)).toFixed(3));
  heroStage.style.setProperty('--lift', (seg(p, 0, 0.22) * 60).toFixed(1));
  // The sentence grows out of the centre of the void as the ring's light goes out,
  // holds, then passes and fades as the propositions begin.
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
  const dark = easeInOut(seg(p, 0.42, 0.7));    // the light goes out
  const blue = seg(p, 0.5, 1);                  // and the palette turns toward cobalt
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

/* ---------- 2. Propositions: one figure each, above a horizon ---------- */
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
addEventListener('resize', () => { if (narrow() !== wasNarrow) { wasNarrow = narrow(); buildPanels(); } });

const propsEl = document.getElementById('props');
const horizon = () => { const R = Math.max(W() * 0.75, H() * 1.1); return { x: W() / 2, y: H() * 0.95 + R, radius: R }; };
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
  // The dissolved hero ring settles into a horizon at the foot of the chart, lit like the hero.
  const c = easeInOut(seg(p, 0, 0.1));
  const a = heroEnd(), b = horizon();
  cosmos.setStyle(mixStyle(
    { ...HERO, tint: FIELD.tint, base: FIELD.base, glow: 0.03, core: 0.12, halftone: 0.18, sky: 0, dust: 0.45, spread: 0.25 },
    { ...HERO, tint: FIELD.tint, base: FIELD.base, glow: 0.42, core: 0.55, halftone: 0.4, sky: 0.09, dust: 0.16, lens: 0.25, spread: Math.min(0.32, 40 / b.radius) },
    c));
  cosmos.set({ x: lerp(a.x, b.x, c), y: lerp(a.y, b.y, c), radius: lerp(a.radius, b.radius, c), dissolve: lerp(0.55, 0, c), disperse: lerp(1.1, 0, c), fade: 1 });
}
track(propsEl, props);

/* ---------- 3. The debate: arguments fall into the singularity ---------- */
const debateEl = document.getElementById('debate');
const acc = document.getElementById('acc');
const stream = document.getElementById('stream');
const replayBtn = document.getElementById('replay');
const { affirm, negate } = RAPID;
document.getElementById('a-prop').textContent = RAPID.proposition;
const sides = {};
for (const side of ['affirm', 'negate']) {
  const el = document.getElementById(`side-${side}`);
  el.innerHTML = clockHTML(side, RAPID[side]);
  sides[side] = { el, time: el.querySelector('.time'), ticks: [...el.querySelectorAll('.ticks span')], v: -1 };
}
document.getElementById('transcript').innerHTML = RAPID.turns.map(t => `<li>${RAPID[t.side].name}: ${escapeHTML(t.text)}${t.unfinished ? ' (time ran out)' : ''}</li>`).join('');

const S = buildSchedule(RAPID, { intro: 2.2, opening: 2.2, first: 5.8, decay: 0.78, min: 0.25, final: 1.6 });
const firstSentence = s => (s.match(/^.*?[.?!”](?=\s|$)/) || [s])[0];
const msgs = RAPID.turns.map((t, i) => {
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
  return { el, side: t.side, at, tau: t.unfinished ? 0.35 : Math.min(0.8, (next ? next.dur : 1) * 0.6), typed: el.querySelector('.typed'), text: t.text, unfinished: !!t.unfinished, shown: false, falling: false };
});

let G = {};
function geometry() {
  const w = W(), h = H(), nar = narrow();
  G = {
    cx: w / 2, yv: h * (nar ? 0.34 : 0.4), R: nar ? w * 0.15 : Math.min(M() * 0.115, 112),
    yb: h * (nar ? 0.58 : 0.62), y1: h * (nar ? 0.49 : 0.53),
    A0: nar ? 0 : Math.min(w * 0.06, 96), A1: nar ? w * 0.18 : Math.min(w * 0.17, 250),
  };
  acc.style.setProperty('--yv', `${G.yv.toFixed(0)}px`);
}
geometry();
addEventListener('resize', geometry);

// Where a message sits for a given slot: 0 is the newest, at the bottom; it falls in at `slots`.
function place(s, sign, slots) {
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
  if (s < 0) return { ...P0, y: G.yb + -s * 70, o: 1 + s };
  if (s < 1) {
    const e = easeInOut(s), P1 = path(0);
    return { x: lerp(P0.x, P1.x, e), y: lerp(P0.y, P1.y, e), sc: lerp(1, P1.sc, e), o: lerp(1, P1.o, e) };
  }
  return path(Math.min(1, (s - 1) / Math.max(1, slots - 1)));
}

let live = { R: 0, I: 0, pressure: 0 };
function frame(t) {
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
  const slots = lerp(5, 12, I);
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
    if (!vis) continue;
    const falling = s > 0.4;
    if (falling !== m.falling) { m.el.classList.toggle('falling', falling); m.falling = falling; }
    const q = place(s, m.side === 'affirm' ? -1 : 1, slots);
    // Swallowed at the horizon: a message fades as it crosses the edge of the void.
    const R = live.R || G.R;
    const edge = clamp((Math.hypot(q.x - G.cx, q.y - G.yv) - R * 0.82) / (R * 0.45));
    m.el.style.transform = `translate(${(q.x).toFixed(1)}px, ${q.y.toFixed(1)}px) translateX(-50%) scale(${q.sc.toFixed(4)})`;
    m.el.style.opacity = (q.o * (s < 1 ? 1 : edge)).toFixed(3);
    if (m.unfinished) {
      const ev = S.turns[k];
      m.typed.textContent = m.text.slice(0, Math.round(m.text.length * clamp((t - ev.start) / ev.dur)));
    }
  }
  live = { R: G.R * (1 + 0.22 * swallowed / msgs.length), I, pressure: seg(20 - cl.affirm, 0, 20) };
  if (!stopped) driveCosmos();
}
let stopped = false;
function driveCosmos(blend = 1) {
  const r = debateEl.getBoundingClientRect();
  if (!isCurrent(r)) return;
  const { R, I, pressure } = live;
  const c = easeInOut(clamp(1 - r.top / H()));
  const b = horizon();
  cosmos.setStyle(mixStyle(
    { ...HERO, tint: FIELD.tint, base: FIELD.base, glow: 0.42, core: 0.55, halftone: 0.4, sky: 0.09, dust: 0.16, lens: 0.25, spread: Math.min(0.32, 40 / b.radius) },
    { ...FIELD, glow: lerp(0.62, 0.95, I), dust: lerp(0.45, 0.7, I), halftone: 0.85, spread: Math.min(0.3, 46 / R), speed: lerp(1, 5.5, Math.pow(I, 1.4)) },
    c * blend));
  cosmos.set({
    x: lerp(b.x, G.cx, c), y: lerp(b.y, G.yv, c), radius: lerp(b.radius, R * (1 - pressure * 0.08), c),
    dissolve: 0, disperse: -0.3 * pressure * c, fade: 1,
  });
}
track(debateEl, () => { if (!stopped) driveCosmos(); });

let timers = [];
const play = player(debateEl, {
  end: S.end,
  frame,
  gate: r => r.top <= H() * 0.06 && r.bottom >= H() * 0.9,
  done(still) {
    if (still) { acc.classList.add('stopped'); replayBtn.hidden = true; return; }
    // The clock runs out: everything stops where it is, including time in the field.
    stopped = true;
    acc.classList.add('stopped');
    cosmos.setStyle({ speed: 0 });
    timers.push(setTimeout(() => acc.classList.add('silent'), 1300));
    timers.push(setTimeout(() => { cosmos.setStyle({ speed: 0.22 }); replayBtn.hidden = false; }, 4200));
  },
});
replayBtn.addEventListener('click', () => {
  timers.forEach(clearTimeout); timers = [];
  acc.classList.remove('stopped', 'silent');
  replayBtn.hidden = true;
  stopped = false;
  cosmos.setStyle({ speed: 1 });
  play.replay();
});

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
      const rows = [...ladder.children];
      const h = rows[0].getBoundingClientRect().height;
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

/* ---------- 5a. The judge weighs (Sample D) ---------- */
const judgeEl = document.getElementById('judge');
const judgeStage = judgeEl.querySelector('.stage');
const fulcrum = document.getElementById('fulcrum');
const beamEl = document.getElementById('beam-svg');
const ledger = document.getElementById('ledger');
document.getElementById('w-verdict').textContent = `${negate.name} wins, arguing against.`;
ledger.insertAdjacentHTML('beforeend', `
  <thead><tr><th scope="col" style="text-align:right">For: ${affirm.name}</th><th scope="col">Criterion</th><th scope="col" style="text-align:left">Against: ${negate.name}</th></tr></thead>
  <tbody>${CRITERIA.map(c => {
    const a = J.affirm[c.key], n = J.negate[c.key];
    return `<tr>
      <td class="a"><span class="lvl"><span>${c.levels[a - 1]}</span>${dotsHTML(a)}</span></td>
      <th scope="row"><b>${c.name}</b><small>${c.test}</small></th>
      <td class="n"><span class="lvl">${dotsHTML(n)}<span>${c.levels[n - 1]}</span></span></td>
    </tr>`;
  }).join('')}</tbody>`);
const rows = [...ledger.querySelectorAll('tbody tr')];
const names = [affirm.name, negate.name];
beamEl.innerHTML = beamSVG(0, 0, names);
function judge(p, r) {
  judgeStage.style.setProperty('--wo', seg(p, 0, 0.08).toFixed(3));
  let aff = 0, neg = 0;
  CRITERIA.forEach((c, i) => {
    const a0 = 0.14 + i * 0.105;
    const w = seg(p, a0, a0 + 0.08);
    rows[i].classList.toggle('on', w > 0.5);
    aff += J.affirm[c.key] * w;
    neg += J.negate[c.key] * w;
  });
  beamEl.innerHTML = beamSVG(aff, neg, names);
  judgeStage.classList.toggle('decided', p > 0.82);
  if (!isCurrent(r)) return;
  const fr = fulcrum.getBoundingClientRect();
  const c = easeInOut(seg(p, 0, 0.12));
  const out = easeInOut(seg(p, 0.9, 1));
  cosmos.setStyle({ ...FIELD, glow: 0.65, dust: 0.45, speed: 1, spread: 0.3 });
  cosmos.set({
    x: lerp(W() / 2, fr.left + fr.width / 2, c), y: lerp(H() / 2, fr.top + fr.height / 2, c),
    radius: lerp(lerp(3, fr.width / 2, c), 3, out),
    dissolve: lerp(lerp(0.94, 0, c), 0.94, out), disperse: lerp(lerp(2.7, 0, c), 2.7, out), fade: lerp(lerp(0.45, 1, c), 0.45, out),
  });
}
track(judgeEl, judge);

/* ---------- 5b. The written judgment ---------- */
document.getElementById('why-title').textContent = `Why ${negate.name} won.`;
document.getElementById('j-summary').textContent = J.summary;
document.getElementById('j-meta').innerHTML = `${affirm.name} <span class="num">${affirm.elo} ${fmtDelta(-J.delta)}</span> &nbsp; ${negate.name} <span class="num">${negate.elo}</span> <span class="num up">${fmtDelta(J.delta)}</span> &nbsp; ${RAPID.turns.length} turns. ${affirm.name}’s clock ran out.`;
document.getElementById('r-prose').innerHTML = J.paragraphs.map(x => `<p>${escapeHTML(x.text)}${x.turns.length ? `<span class="refs">Turn${x.turns.length > 1 ? 's' : ''} ${x.turns.join(', ')}</span>` : ''}</p>`).join('');
const critName = Object.fromEntries(CRITERIA.map(c => [c.key, c.name]));
document.getElementById('r-notes').innerHTML = J.notes.map(nt => `
  <li class="${nt.side}">
    <p class="q">“${escapeHTML(nt.quote)}”</p>
    <p class="src">Turn ${nt.turn}, ${RAPID[nt.side].name}</p>
    <p class="note"><b>${critName[nt.criterion]}.</b> ${escapeHTML(nt.note)}</p>
  </li>`).join('');
track(document.querySelector('.judgment'), (p, r) => {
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
  const home = seg(p, 0, 0.5);
  cosmos.setStyle(mixStyle({ ...FIELD, glow: 0.8, dust: 0.6 }, { ...HERO, glow: 0.58, dust: 0.45, halftone: 0.66 }, home));
  cosmos.setStyle({ spread: Math.min(0.3, 64 / Math.max(R, 1)), speed: 1 });
  cosmos.set({
    x: W() / 2, y: sr.top + sr.height / 2, radius: R,
    dissolve: lerp(0.94, 0, c), disperse: lerp(2.7, 0, c), fade: lerp(0.45, 1, c),
  });
});

hero(0, heroEl.getBoundingClientRect());
cosmos.set({}, true);
