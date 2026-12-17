import { createSingularity } from '../shared/singularity.js';
import { track, seg, lerp, easeInOut, easeOut } from '../shared/scroll.js';
import { mountSwitcher, motionAllowed, fmtClock, escapeHTML, mixStyle, countWords, inviteCode } from '../shared/lab.js';
import { PROP_FIGURES, DEBATE, JUDGMENT, CRITERIA, LEADERBOARD } from '../shared/data.js';

mountSwitcher('home-e');

const HERO = { ink: '#ECE6D8', tint: '#A7A9B6', base: '#000000', glow: 0.55, sky: 0.05, halftone: 0.75, dot: 4, lens: 0.25, warp: 0.018 };
const FIELD = { ink: '#ECE6D8', tint: '#3A4FB8', base: '#02030F', glow: 0.75, sky: 0, halftone: 0.9, dot: 5, dust: 0.6, lens: 0.42, spread: 0.3, warp: 0.03 };
const cosmos = createSingularity(document.querySelector('.cosmos'), { ...HERO, dust: 0.035, spread: 0.1 });

const W = () => window.innerWidth;
const H = () => window.innerHeight;
const M = () => Math.min(W(), H());
const narrow = () => W() < 860;
const isCurrent = r => r.top <= H() * 0.5 && r.bottom > H() * 0.5;

/* ---------- 1. Hero (Sample A) ---------- */
const heroEl = document.getElementById('top');
const heroStage = heroEl.querySelector('.stage');
function hero(p, r) {
  heroStage.style.setProperty('--copy', (1 - seg(p, 0.02, 0.24)).toFixed(3));
  heroStage.style.setProperty('--lift', (seg(p, 0, 0.3) * 60).toFixed(1));
  if (!isCurrent(r) && p > 0) return;
  const w = W(), h = H();
  const startR = Math.max(w * 0.62, h * 0.8);
  const endR = Math.min(w, h) * 0.17;
  const t = easeInOut(seg(p, 0, 0.6));
  const rad = lerp(startR, endR, t);
  cosmos.setStyle(mixStyle({ ...HERO, spread: Math.min(0.32, 48 / rad), dust: lerp(0.035, 0.45, t) }, FIELD, seg(p, 0.55, 1)));
  // Then, as in Sample A, it scatters: here into the star field the propositions are drawn in.
  const out = seg(p, 0.62, 1);
  cosmos.set({ x: w / 2, y: lerp(h * 0.8 + startR, h * 0.52, t), radius: rad, dissolve: out * 0.7, disperse: out * 1.4, fade: 1 });
}
track(heroEl, hero);

/* ---------- 2. Propositions as constellations ---------- */
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function constellation(text, seed) {
  // Phones get a taller chart with fewer words per line, so the words stay large.
  const small = narrow();
  const VB = small ? { w: 520, h: 720 } : { w: 1000, h: 520 };
  const perLine = small ? 2 : 4;
  const words = text.split(' ');
  const rand = rng(seed * 977 + 13);
  const nLines = words.length <= perLine ? 1 : Math.ceil(words.length / (small ? 2 : Math.ceil(words.length / 2)));
  const per = Math.ceil(words.length / nLines);
  const lines = Array.from({ length: nLines }, (_, i) => words.slice(i * per, (i + 1) * per)).filter(l => l.length);
  const est = ws => ws.join('').length * 0.43;
  const gap = small ? 30 : 46;
  const fs = Math.min(small ? 58 : 64, ...lines.map(ws => (VB.w * 0.9 - gap * (ws.length - 1)) / est(ws)));
  const stars = [];
  lines.forEach((ws, li) => {
    const total = est(ws) * fs + gap * (ws.length - 1);
    let x = (VB.w - total) / 2;
    const baseY = small ? VB.h * ((li + 1) / (lines.length + 1)) + fs * 0.4 : (lines.length === 1 ? 300 : [200, 440][li]);
    ws.forEach((wd, i) => {
      const wdW = wd.length * 0.43 * fs;
      const y = baseY + (rand() - 0.5) * (small ? 40 : 70) + (i % 2 ? 1 : -1) * (small ? 14 : 26);
      stars.push({ word: wd, x: x + wdW / 2, y, r: 2.6 + rand() * 2.2 });
      x += wdW + gap;
    });
  });
  const d = stars.map((s, i) => `${i ? 'L' : 'M'}${s.x.toFixed(1)} ${s.y.toFixed(1)}`).join(' ');
  let bg = '';
  for (let i = 0; i < 70; i++) bg += `<circle class="c-bg" cx="${(rand() * VB.w).toFixed(0)}" cy="${(rand() * VB.h).toFixed(0)}" r="${(0.5 + rand() * 1.1).toFixed(1)}" opacity="${(0.15 + rand() * 0.45).toFixed(2)}"/>`;
  return `
    <svg class="constellation" viewBox="0 0 ${VB.w} ${VB.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      ${bg}
      <path class="c-line" d="${d}" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/>
      ${stars.map(s => `<circle class="c-halo" cx="${s.x}" cy="${s.y}" r="${s.r * 3.2}"/><circle class="c-star" cx="${s.x}" cy="${s.y}" r="${s.r}"/>`).join('')}
      ${stars.map(s => `<text class="c-word off" x="${s.x}" y="${s.y - 20}" text-anchor="middle" style="font-size:${fs.toFixed(1)}px">${escapeHTML(s.word)}</text>`).join('')}
    </svg>`;
}
const panorama = document.getElementById('panorama');
panorama.innerHTML = PROP_FIGURES.map((f, i) => `
  <div class="panel">
    <p class="visually-hidden">${escapeHTML(f.text)}</p>
    ${constellation(f.text, i + 3)}
    <div class="panel-foot">
      <p class="panel-n">${i + 1} / ${PROP_FIGURES.length}</p>
      <p class="panel-tension">${escapeHTML(f.tension)}</p>
    </div>
  </div>`).join('');
const panels = [...panorama.children].map(el => ({
  el, line: el.querySelector('.c-line'), words: [...el.querySelectorAll('.c-word')], foot: el.querySelector('.panel-foot'),
}));

const propsEl = document.getElementById('props');
const propsStage = propsEl.querySelector('.stage');
function props(p, r) {
  const n = panels.length;
  const u = seg(p, 0.08, 0.95) * (n - 1);
  const i = Math.min(Math.floor(u), n - 2);
  const pos = i + easeInOut(seg(u - i, 0.55, 1));
  panorama.style.setProperty('--tx', `${(-pos * W()).toFixed(1)}px`);
  propsStage.style.setProperty('--ch', (1 - seg(p, 0.04, 0.12)).toFixed(3));
  panels.forEach((pn, j) => {
    const draw = j === 0 ? seg(p, 0.0, 0.09) : seg(u - (j - 0.35), 0, 0.5);
    pn.line.setAttribute('stroke-dashoffset', (1 - draw).toFixed(3));
    const k = pn.words.length;
    pn.words.forEach((w, wi) => w.classList.toggle('off', draw < (k === 1 ? 0 : wi / (k - 1)) * 0.98 - 0.02 || draw === 0));
    pn.foot.style.opacity = seg(draw, 0.7, 1).toFixed(3);
  });
  if (!isCurrent(r)) return;
  // The singularity recedes to a small, distant ring; its scattered dust becomes the sky.
  const c = easeInOut(seg(p, 0, 0.1));
  cosmos.setStyle({ ...FIELD, dust: 0.75, glow: 0.6, spread: lerp(0.3, 0.2, c) });
  const far = narrow() ? { x: W() * 0.84, y: H() * 0.12 } : { x: W() * (0.9 - u * 0.03), y: H() * 0.16 };
  cosmos.set({
    x: lerp(W() / 2, far.x, c), y: lerp(H() * 0.52, far.y, c), radius: lerp(M() * 0.17, M() * 0.03, c),
    dissolve: lerp(0.7, 0.5, c), disperse: lerp(1.4, 1.0, c), fade: 0.9,
  });
}
track(propsEl, props);

/* ---------- 3. The debate accumulates ---------- */
const debateEl = document.getElementById('debate');
const debateStage = debateEl.querySelector('.stage');
const exchange = document.getElementById('exchange');
const { affirm, negate, turns } = DEBATE;
document.getElementById('c-prop').textContent = DEBATE.proposition;
const clocks = {};
for (const side of ['affirm', 'negate']) {
  const el = document.getElementById(`clock-${side}`);
  const pl = DEBATE[side];
  el.innerHTML = `
    <span class="who">${side === 'affirm' ? 'For' : 'Against'}<b>${pl.name}</b><span class="num">${pl.elo}</span></span>
    <span class="num time">05:00</span>
    <div class="vticks">${'<span></span>'.repeat(60)}</div>`;
  clocks[side] = { el, time: el.querySelector('.time'), ticks: [...el.querySelectorAll('.vticks span')] };
}
const timeline = [];
{
  const last = { affirm: 300, negate: 300 };
  let at = 0;
  turns.forEach((t, i) => { const spent = last[t.side] - t.clock; timeline.push({ i, side: t.side, from: last[t.side], start: at, spent }); last[t.side] = t.clock; at += spent; });
  timeline.push({ i: turns.length, side: 'affirm', from: last.affirm, start: at, spent: last.affirm, final: true });
}
const TOTAL = timeline.reduce((s, x) => s + x.spent, 0);
const words = turns.map(t => countWords(t.text));
const gist = t => (t.match(/^.*?[.?!](?=\s|$)/) || [t])[0];

const stack = document.getElementById('stack');
stack.innerHTML = turns.map((t, i) => `
  <li class="arg ${t.side}">
    <p class="by"><b>${DEBATE[t.side].name}</b> &nbsp;Turn ${i + 1}, <span class="num">${fmtClock(t.clock)}</span> left</p>
    <p class="full">${escapeHTML(t.text)}</p>
    <p class="gist">${escapeHTML(gist(t.text))}</p>
  </li>`).join('');
const args = [...stack.children];
const maxW = Math.max(...words);
const seismo = document.getElementById('seismo');
// One bar per turn: width is the time it took, height the number of words.
const minW = Math.min(...words);
seismo.innerHTML = turns.map((t, i) => `<i class="${t.side}" style="flex:${timeline[i].spent};--h:${(12 + 38 * (words[i] - minW) / (maxW - minW)).toFixed(1)}%"><b></b></i>`).join('');
const bars = [...seismo.children];
const statusEl = document.getElementById('status');
let lastSent = -1, lastStatus = '', pulse = 0;

function debate(p, r) {
  debateStage.style.setProperty('--ci', seg(p, 0, 0.05).toFixed(3));
  const e = seg(p, 0.06, 0.93) * TOTAL;
  let active = null, sent = -1;
  for (const s of timeline) {
    if (e >= s.start + s.spent) { if (!s.final) sent = s.i; } else if (!active) active = s;
  }
  for (const side of ['affirm', 'negate']) {
    let v = 300;
    for (const s of timeline) {
      if (s.side !== side) continue;
      if (e >= s.start + s.spent) v = s.from - s.spent; else if (e > s.start) v = s.from - (e - s.start);
    }
    clocks[side].time.textContent = fmtClock(v);
    const lit = Math.round(v / 300 * 60);
    clocks[side].ticks.forEach((t, i) => t.classList.toggle('on', i < lit));
    clocks[side].el.classList.toggle('is-turn', active?.side === side && p > 0.05);
  }
  if (sent !== lastSent) {
    if (sent > lastSent && lastSent >= -1 && motionAllowed()) pulse = performance.now();
    args.forEach((a, i) => {
      a.classList.toggle('shown', i <= sent);
      a.classList.toggle('old', i < sent);
      a.classList.toggle('latest', i === sent);
      a.style.setProperty('--age', Math.max(0.22, 1 - (sent - i - 1) * 0.11).toFixed(2));
    });
    bars.forEach((b, i) => b.classList.toggle('on', i <= sent));
    lastSent = sent;
  }
  const over = e >= TOTAL;
  const st = over ? `Time. ${affirm.name}’s clock ran out. ${turns.length} turns, ${words.reduce((a, b) => a + b, 0)} words. The transcript goes to the judge.`
    : p < 0.05 ? '' : `${DEBATE[active?.side ?? 'affirm'].name} is writing`;
  if (st !== lastStatus) {
    statusEl.innerHTML = over || !st ? escapeHTML(st) : `${escapeHTML(st)}<span class="dotting" aria-hidden="true"><i></i><i></i><i></i></span>`;
    statusEl.classList.toggle('over', over);
    lastStatus = st;
  }

  if (!isCurrent(r)) return;
  // A large, dim singularity behind the exchange. It pulses once when an argument lands,
  // and draws in as the last seconds drain.
  const er = exchange.getBoundingClientRect();
  const c = easeInOut(seg(p, 0, 0.06));
  // Wider than the text column: the void holds the exchange and its edges frame it left and right.
  // On phones it is sized by height instead, so its sides fall off-screen and only the arcs show.
  const R = narrow() ? er.height * 0.62 : er.width / 2 + Math.min(W() * 0.05, 72);
  const beat = Math.max(0, 1 - (performance.now() - pulse) / 450);
  const pressure = seg(e, TOTAL - 20, TOTAL);
  cosmos.setStyle({ ...FIELD, glow: 0.6, dust: 0.45, halftone: 0.8, spread: Math.min(0.3, 50 / R) });
  cosmos.set({
    x: lerp(W() * 0.87, W() / 2, c), y: lerp(H() * 0.16, er.top + er.height * 0.42, c),
    radius: lerp(M() * 0.03, R, c) * (1 + beat * 0.025) * (1 - pressure * 0.05),
    dissolve: lerp(0.5, 0, c), disperse: lerp(1.0, 0, c) - pressure * 0.2, fade: lerp(0.9, 0.7, c),
  });
  if (beat > 0) requestAnimationFrame(() => debate(p, debateEl.getBoundingClientRect()));
}
track(debateEl, debate);

/* ---------- 4. Public and private ---------- */
const modesEl = document.getElementById('modes');
track(modesEl, (p, r) => {
  if (!isCurrent(r)) return;
  const k = seg(p, 0.1, 0.4);
  cosmos.setStyle(FIELD);
  cosmos.set({ x: W() / 2, y: H() / 2, radius: lerp(M() * 0.1, 3, k), dissolve: lerp(0.3, 0.94, k), disperse: lerp(0.4, 2.7, k), fade: lerp(0.42, 0.45, k) });
}, 'through');

// Ranked: the leaderboard around your rating. A win moves you up.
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

// Custom: a sentence you complete.
const minSeg = document.getElementById('inv-min');
minSeg.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  minSeg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
});
const invOut = document.getElementById('invite-out');
document.getElementById('inv-create').addEventListener('click', () => {
  const code = inviteCode();
  invOut.innerHTML = `<code>${location.host}/custom-game/${code}</code><small>Works for 24 hours. The debate starts when they join.</small>`;
});

/* ---------- 5. The judgment, annotated ---------- */
document.getElementById('j-winner').textContent = `${negate.name} wins, arguing against.`;
document.getElementById('j-summary').textContent = JUDGMENT.summary.replace(/^Negate wins\.\s*/, '');
const top = side => CRITERIA.filter(c => JUDGMENT[side][c.key] === 3).length;
const pips = l => `<span class="bf-pips">${[1, 2, 3].map(i => `<i class="${i <= l ? 'on' : ''}"></i>`).join('')}</span>`;
document.getElementById('butterfly').innerHTML = `
  <div class="bf-head"><span class="a">For <b>${affirm.name}</b></span><span></span><span class="n">Against <b>${negate.name}</b></span></div>
  ${CRITERIA.map(c => {
    const a = JUDGMENT.affirm[c.key], n = JUDGMENT.negate[c.key];
    return `<div class="bf-row ${a !== n ? 'diff' : ''}">
      <span class="bf-side a"><span>${c.levels[a - 1]}</span>${pips(a)}</span>
      <span class="bf-name" title="${escapeHTML(c.test)}">${c.name}</span>
      <span class="bf-side n">${pips(n)}<span>${c.levels[n - 1]}</span></span>
    </div>`;
  }).join('')}
  <div class="bf-head bf-total"><span class="a">Top level on <b>${top('affirm')} of 6</b></span><span></span><span class="n">Top level on <b>${top('negate')} of 6</b></span></div>`;
document.getElementById('r-prose').innerHTML = JUDGMENT.paragraphs.map(x => `<p>${escapeHTML(x.text)}</p>`).join('');
const critName = Object.fromEntries(CRITERIA.map(c => [c.key, c.name]));
document.getElementById('r-notes').innerHTML = JUDGMENT.notes.map(nt => `
  <li class="${nt.side}">
    <p class="q">“${escapeHTML(nt.quote)}”</p>
    <p class="src">Turn ${nt.turn}, ${DEBATE[nt.side].name}</p>
    <p class="note"><b>${critName[nt.criterion]}.</b> ${escapeHTML(nt.note)}</p>
  </li>`).join('');
const judgeEl = document.getElementById('judge');
track(judgeEl, (p, r) => {
  if (!isCurrent(r)) return;
  cosmos.set({ x: W() / 2, y: H() / 2, radius: 3, dissolve: 0.94, disperse: 2.7, fade: 0.45 });
}, 'through');

/* ---------- 6. The invitation: Sample B's zoom ---------- */
const ctaEl = document.getElementById('begin');
const ctaStage = ctaEl.querySelector('.stage');
track(ctaEl, (p, r) => {
  const c = easeOut(seg(p, 0, 0.6));
  ctaStage.style.setProperty('--co', seg(p, 0.35, 0.65).toFixed(3));
  if (r.top > H() * 0.5) return;
  const sr = ctaStage.getBoundingClientRect();
  const R = lerp(3, Math.min(W() * 0.34, H() * 0.36), c);
  cosmos.setStyle({ ...FIELD, glow: 0.8, dust: 0.6, spread: Math.min(0.3, 64 / Math.max(R, 1)) });
  cosmos.set({
    x: W() / 2, y: sr.top + sr.height / 2, radius: R,
    dissolve: lerp(0.94, 0, c), disperse: lerp(2.7, 0, c), fade: lerp(0.45, 1, c),
  });
});

hero(0, heroEl.getBoundingClientRect());
cosmos.set({}, true);
