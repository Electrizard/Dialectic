import { createSingularity } from '../shared/singularity.js';
import { track, seg, lerp, easeInOut, easeOut } from '../shared/scroll.js';
import { mountSwitcher, fmtClock, ticksHTML, setTicks, dotsHTML, escapeHTML } from '../shared/lab.js';
import { HOME_PROPOSITIONS, SAMPLE, CRITERIA, VERDICT } from '../shared/data.js';

mountSwitcher('home-b');

const canvas = document.querySelector('.cosmos');
const cosmos = createSingularity(canvas, {
  tint: '#6178B5', base: '#02040D', glow: 0.75, halftone: 0.9, dot: 5, dust: 0.75, lens: 0.42, spread: 0.3, warp: 0.03,
});

const W = () => window.innerWidth;
const H = () => window.innerHeight;
const M = () => Math.min(W(), H());
const isCurrent = r => r.top <= H() * 0.5 && r.bottom > H() * 0.5;

/* ---------- Scene 1: the unknown ---------- */
const heroEl = document.getElementById('s-hero');
const heroStage = heroEl.querySelector('.stage');
function hero(p, r) {
  const e = easeInOut(seg(p, 0, 0.85));
  heroStage.style.setProperty('--ho', (1 - seg(p, 0, 0.28)).toFixed(3));
  heroStage.style.setProperty('--hy', (seg(p, 0, 0.35) * 90).toFixed(1));
  heroStage.style.setProperty('--hb', (seg(p, 0.05, 0.3) * 8).toFixed(2));
  if (!isCurrent(r) && p > 0) return;
  const R0 = Math.min(W() * 0.27, H() * 0.29);
  cosmos.set({
    x: W() / 2, y: lerp(H() * 0.8, H() * 0.5, e), radius: lerp(R0, M() * 0.09, e),
    dissolve: seg(p, 0.3, 0.95) * 0.86, disperse: seg(p, 0.22, 1) * 1.6, fade: 1,
  });
}
track(heroEl, hero);

/* ---------- Scene 2: propositions surface out of the dust ---------- */
const propsEl = document.getElementById('s-props');
const propsList = document.getElementById('props');
const propsTrack = document.getElementById('props-track');
propsList.innerHTML = HOME_PROPOSITIONS.map(p => `<li>${escapeHTML(p)}</li>`).join('');
propsTrack.innerHTML = HOME_PROPOSITIONS.map(() => '<li></li>').join('');
const propItems = [...propsList.children];
const trackItems = [...propsTrack.children];
function props(p, r) {
  const n = propItems.length;
  propItems.forEach((li, i) => {
    const local = p * n - i;                       // 0..1 while this proposition owns the stage
    const o = seg(local, 0.0, 0.28) * (1 - seg(local, 0.72, 1));
    li.style.opacity = o.toFixed(3);
    li.style.transform = `translate(-50%, calc(-50% + ${((0.5 - local) * 46).toFixed(1)}px))`;
    li.style.filter = `blur(${((1 - o) * 10).toFixed(2)}px)`;
    li.setAttribute('aria-hidden', o < 0.5 ? 'true' : 'false');
    trackItems[i].classList.toggle('on', local >= 0 && local < 1);
  });
  if (!isCurrent(r)) return;
  cosmos.set({ x: W() / 2, y: H() / 2, radius: M() * 0.09, dissolve: 0.86, disperse: lerp(1.6, 2.3, p), fade: 1 });
}
track(propsEl, props);

/* ---------- Scene 3: the arena ---------- */
const arenaEl = document.getElementById('s-arena');
const arenaStage = arenaEl.querySelector('.stage');
const pivot = document.getElementById('pivot');
const caption = document.getElementById('caption');
const linesEl = document.getElementById('lines');
document.getElementById('arena-prop').textContent = SAMPLE.proposition;

const sides = {};
for (const side of ['affirm', 'negate']) {
  const el = arenaEl.querySelector(`.side.${side}`);
  const pl = SAMPLE[side];
  el.innerHTML = `
    <span class="who">${side === 'affirm' ? 'Affirm' : 'Negate'} &nbsp;<b>${pl.name}</b> <span class="num">${pl.elo}</span></span>
    <span class="num time">05:00</span>
    <div class="ticks">${ticksHTML(40)}</div>
    <span class="turn-note"></span>`;
  sides[side] = { el, time: el.querySelector('.time'), ticks: el.querySelector('.ticks'), note: el.querySelector('.turn-note') };
}

linesEl.innerHTML = SAMPLE.turns.map(t => `
  <li class="${t.side}"><span class="speaker">${SAMPLE[t.side].name}</span><p>${escapeHTML(t.text)}</p></li>`).join('');
const lineItems = [...linesEl.children];

// Each turn lands at a point in the scene; the active clock runs down toward the time left when it was sent.
const T = [0.26, 0.4, 0.54, 0.68];
const segments = [];
{
  const prev = { affirm: 300, negate: 300 };
  let start = 0.14;
  SAMPLE.turns.forEach((t, i) => {
    segments.push({ side: t.side, from: prev[t.side], to: t.clock, a: start, b: T[i] });
    prev[t.side] = t.clock; start = T[i];
  });
  segments.push({ side: 'affirm', from: prev.affirm, to: 138, a: start, b: 0.98 });
}
const CAPTIONS = [
  [0, 'One proposition. Two sides. Five minutes each.'],
  [0.24, 'Only the player whose turn it is can write. Their clock runs until they send.'],
  [0.5, 'Answer the strongest point against you. The judge notices what goes unanswered.'],
  [0.8, 'When a clock runs out, or both players agree to stop, the transcript goes to the judge.'],
];

function arena(p, r) {
  arenaStage.style.setProperty('--ao', seg(p, 0.0, 0.08).toFixed(3));
  arenaStage.style.setProperty('--so', easeOut(seg(p, 0.06, 0.18)).toFixed(3));

  let active = null;
  for (const side of ['affirm', 'negate']) {
    let v = 300;
    for (const s of segments) {
      if (s.side !== side) continue;
      if (p >= s.b) v = s.to;
      else if (p > s.a) { v = lerp(s.from, s.to, (p - s.a) / (s.b - s.a)); active = side; }
    }
    sides[side].time.textContent = fmtClock(v);
    setTicks(sides[side].ticks, v / 300);
  }
  if (!active) active = p < 0.14 ? null : 'affirm';
  for (const side of ['affirm', 'negate']) {
    sides[side].el.classList.toggle('is-turn', active === side);
    sides[side].note.textContent = active === side ? 'Writing' : '';
  }

  lineItems.forEach((li, i) => {
    const shown = p >= T[i] - 0.001;
    li.classList.toggle('shown', shown);
    requestAnimationFrame(() => li.classList.toggle('on', shown));
  });
  const cap = CAPTIONS.filter(([at]) => p >= at).pop()[1];
  if (caption.textContent !== cap) caption.textContent = cap;

  if (!isCurrent(r)) return;
  const pr = pivot.getBoundingClientRect();
  const c = easeInOut(seg(p, 0.02, 0.2));
  cosmos.set({
    x: lerp(W() / 2, pr.left + pr.width / 2, c), y: lerp(H() / 2, pr.top + pr.height / 2, c),
    radius: lerp(M() * 0.09, pr.width * 0.34, c),
    dissolve: lerp(0.86, 0, c), disperse: lerp(2.3, 0, c), fade: 1 - seg(p, 0.92, 1) * 0.4,
  });
}
track(arenaEl, arena);

/* ---------- Modes: the singularity thins to dust behind the text ---------- */
const modesEl = document.getElementById('s-modes');
track(modesEl, (p, r) => {
  if (!isCurrent(r)) return;
  const k = seg(p, 0.2, 0.55);
  cosmos.set({ x: W() / 2, y: H() / 2, radius: lerp(M() * 0.1, 3, k), dissolve: lerp(0.4, 0.92, k), disperse: lerp(0.6, 2.6, k), fade: 0.6 });
}, 'through');

/* ---------- Scene 4: the judge ---------- */
const judgeEl = document.getElementById('s-judge');
const judgeStage = judgeEl.querySelector('.stage');
const critEl = document.getElementById('crit');
critEl.innerHTML = `
  <li class="crit-head" aria-hidden="true"><span>Criterion</span><span>${SAMPLE.affirm.name}</span><span>${SAMPLE.negate.name}</span></li>
  ${CRITERIA.map(c => `
    <li>
      <span class="name">${c.name}<small>${c.test}</small></span>
      ${['affirm', 'negate'].map(side => {
        const l = VERDICT[side][c.key];
        return `<span class="lvl">${dotsHTML(l)}<span>${c.levels[l - 1]}</span></span>`;
      }).join('')}
    </li>`).join('')}`;
const critItems = [...critEl.querySelectorAll('li:not(.crit-head)')];
const verdictEl = document.getElementById('verdict');
verdictEl.innerHTML = `
  <p class="result">Negate wins<span>${SAMPLE.negate.name} over ${SAMPLE.affirm.name}</span></p>
  <p>${escapeHTML(VERDICT.reasoning)}</p>`;

function judge(p, r) {
  judgeStage.style.setProperty('--jo', seg(p, 0, 0.1).toFixed(3));
  critItems.forEach((li, i) => li.classList.toggle('on', p >= 0.12 + i * 0.09));
  verdictEl.classList.toggle('on', p >= 0.7);
  if (!isCurrent(r)) return;
  cosmos.set({ x: W() * 0.5, y: H() * 0.5, radius: 3, dissolve: 0.94, disperse: 2.7, fade: 0.45 });
}
track(judgeEl, judge);

/* ---------- Scene 5: the invitation ---------- */
const ctaEl = document.getElementById('s-cta');
const ctaStage = ctaEl.querySelector('.stage');
function cta(p, r) {
  const c = easeOut(seg(p, 0, 0.6));
  ctaStage.style.setProperty('--co', seg(p, 0.35, 0.65).toFixed(3));
  if (r.top > H() * 0.5) return;
  // Follow the sticky stage, which the footer pushes up at the very end.
  const sr = ctaStage.getBoundingClientRect();
  cosmos.set({
    x: W() / 2, y: sr.top + sr.height / 2, radius: lerp(3, Math.min(W() * 0.34, H() * 0.36), c),
    dissolve: lerp(0.94, 0, c), disperse: lerp(2.7, 0, c), fade: lerp(0.45, 1, c),
  });
}
track(ctaEl, cta);

// Initial frame without easing.
hero(0, heroEl.getBoundingClientRect());
cosmos.set({}, true);
