import { createSingularity } from '../shared/singularity.js';
import { track, seg, lerp, clamp, easeInOut, easeOut } from '../shared/scroll.js';
import { mountSwitcher, fmtClock, ticksHTML, setTicks, dotsHTML, escapeHTML, mixStyle, countWords, fmtDelta } from '../shared/lab.js';
import { PROP_FIGURES, DEBATE, JUDGMENT, CRITERIA } from '../shared/data.js';

mountSwitcher('home-d');

/* One singularity for the whole page. Each scene drives it while it holds the middle of the viewport. */
const HERO = { ink: '#ECE6D8', tint: '#A7A9B6', base: '#000000', glow: 0.55, sky: 0.05, halftone: 0.75, dot: 4, lens: 0.25, warp: 0.018 };
const FIELD = { ink: '#ECE6D8', tint: '#4C8E9B', base: '#01070A', glow: 0.75, sky: 0, halftone: 0.9, dot: 5, dust: 0.6, lens: 0.4, spread: 0.3, warp: 0.03 };
const cosmos = createSingularity(document.querySelector('.cosmos'), { ...HERO, dust: 0.035, spread: 0.1 });

const W = () => window.innerWidth;
const H = () => window.innerHeight;
const M = () => Math.min(W(), H());
const narrow = () => W() < 860;
const isCurrent = r => r.top <= H() * 0.5 && r.bottom > H() * 0.5;

/* ---------- 1. Hero: Sample A's horizon rises and contracts to the centre ---------- */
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
  // As in Sample A: the halftone band keeps a constant width on screen, dust stays sparse at first.
  const a = { ...HERO, spread: Math.min(0.32, 48 / rad), dust: lerp(0.035, 0.45, t) };
  cosmos.setStyle(mixStyle(a, FIELD, seg(p, 0.55, 1)));
  cosmos.set({ x: w / 2, y: lerp(h * 0.8 + startR, h * 0.52, t), radius: rad, dissolve: 0, disperse: seg(p, 0.6, 1) * 0.15, fade: 1 });
}
track(heroEl, hero);

/* ---------- 2. Propositions: each one changes the physics of the singularity ---------- */
const FIGS = [
  // Free will: everything falls inward.
  { style: { ...FIELD, dust: 0.75, spread: 0.34, lens: 0.5, warp: 0.02 }, state: { disperse: -0.2, dissolve: 0 } },
  // Objective morality: perfectly still, a true circle.
  { style: { ...FIELD, warp: 0, lens: 0.04, dust: 0.12, spread: 0.2, halftone: 1, glow: 0.5 }, state: { disperse: 0, dissolve: 0 } },
  // Consciousness: the ring comes apart, but the void remains.
  { style: { ...FIELD, dust: 0.7, spread: 0.3, glow: 0.6 }, state: { disperse: 0.45, dissolve: 0.5 } },
  // Machine understanding: the field turns coarse and gridded.
  { style: { ...FIELD, dot: 10, warp: 0.07, glow: 0.35, lens: 0.12, halftone: 1, dust: 0.2, spread: 0.26 }, state: { disperse: 0.1, dissolve: 0 } },
];
const propsEl = document.getElementById('props');
const propsStage = propsEl.querySelector('.stage');
const figList = document.getElementById('figures');
figList.innerHTML = PROP_FIGURES.map((f, i) => `
  <li class="${i % 2 ? 'right' : 'left'}">
    <p class="fig-n">${i + 1} / ${PROP_FIGURES.length}</p>
    <p class="fig-text">${escapeHTML(f.text)}</p>
    <p class="fig-tension">${escapeHTML(f.tension)}</p>
  </li>`).join('');
const figItems = [...figList.children];
const trackEl = document.getElementById('props-track');
trackEl.innerHTML = PROP_FIGURES.map(() => '<li></li>').join('');
const trackItems = [...trackEl.children];

function figPos(i) {
  if (narrow()) return { x: W() / 2, y: H() * 0.3, radius: Math.min(W() * 0.24, H() * 0.15) };
  return { x: W() * (i % 2 ? 0.3 : 0.7), y: H() * 0.52, radius: Math.min(W() * 0.17, H() * 0.27) };
}
function props(p, r) {
  const n = FIGS.length;
  const f = p * n;
  propsStage.style.setProperty('--ph', (1 - seg(f, 0.15, 0.4)).toFixed(3));
  figItems.forEach((li, i) => {
    const local = f - i;
    const o = seg(local, 0.08, 0.28) * (i === n - 1 ? 1 - seg(local, 0.85, 0.99) : 1 - seg(local, 0.72, 0.9));
    li.style.opacity = o.toFixed(3);
    li.style.transform = `translateY(calc(-50% + ${((0.5 - clamp(local)) * 40).toFixed(1)}px))`;
    li.style.filter = `blur(${((1 - o) * 8).toFixed(2)}px)`;
    li.setAttribute('aria-hidden', o < 0.5 ? 'true' : 'false');
    trackItems[i].classList.toggle('on', local >= 0 && local < 1);
  });
  if (!isCurrent(r)) return;
  const k = Math.min(Math.floor(f), n - 1);
  const t = k < n - 1 ? easeInOut(seg(f - k, 0.72, 1)) : 0;
  const a = FIGS[k], b = FIGS[Math.min(k + 1, n - 1)];
  const pa = figPos(k), pb = figPos(Math.min(k + 1, n - 1));
  let pos = { x: lerp(pa.x, pb.x, t), y: lerp(pa.y, pb.y, t), radius: lerp(pa.radius, pb.radius, t) };
  let style = mixStyle(a.style, b.style, t);
  // Arrive from the hero's centred ring.
  const c = easeInOut(seg(f, 0, 0.3));
  if (c < 1) {
    const from = { x: W() / 2, y: H() * 0.52, radius: M() * 0.17 };
    pos = { x: lerp(from.x, pos.x, c), y: lerp(from.y, pos.y, c), radius: lerp(from.radius, pos.radius, c) };
    style = mixStyle(FIELD, style, c);
  }
  cosmos.setStyle(style);
  cosmos.set({
    ...pos, fade: 1,
    disperse: lerp(a.state.disperse, b.state.disperse, t) * (k === 0 ? c : 1),
    dissolve: lerp(a.state.dissolve, b.state.dissolve, t),
  });
}
track(propsEl, props);

/* ---------- 3. The debate: twelve turns driven by scroll ---------- */
const debateEl = document.getElementById('debate');
const debateStage = debateEl.querySelector('.stage');
const pivot = document.getElementById('pivot');
const { affirm, negate, turns } = DEBATE;
document.getElementById('d-prop').textContent = DEBATE.proposition;

const sides = {};
for (const side of ['affirm', 'negate']) {
  const el = document.getElementById(`side-${side}`);
  const pl = DEBATE[side];
  el.innerHTML = `
    <span class="who">${side === 'affirm' ? 'For' : 'Against'} &nbsp;<b>${pl.name}</b> <span class="num">${pl.elo}</span></span>
    <span class="num time">05:00</span>
    <div class="ticks">${ticksHTML(50)}</div>`;
  sides[side] = { el, time: el.querySelector('.time'), ticks: el.querySelector('.ticks') };
}

// Timing: how long each turn took, in order, plus the last few seconds Affirm ran out on.
const timeline = [];
{
  const last = { affirm: 300, negate: 300 };
  let at = 0;
  turns.forEach((t, i) => {
    const spent = last[t.side] - t.clock;
    timeline.push({ i, side: t.side, from: last[t.side], start: at, spent });
    last[t.side] = t.clock; at += spent;
  });
  timeline.push({ i: turns.length, side: 'affirm', from: last.affirm, start: at, spent: last.affirm, final: true });
}
const TOTAL = timeline.reduce((s, x) => s + x.spent, 0);
const words = turns.map(t => countWords(t.text));

const tlBar = document.getElementById('tl-bar');
tlBar.innerHTML = timeline.map(s => `<i class="${s.side}" style="flex:${s.spent}"><b></b></i>`).join('');
const tlSegs = [...tlBar.children];

const lanes = document.getElementById('lanes');
lanes.innerHTML = turns.map((t, i) => {
  const pl = DEBATE[t.side];
  return `<li class="msg ${t.side}">
    <p class="msg-meta"><b>${pl.name}</b><span>Turn ${i + 1}</span><span class="num">${fmtClock(t.clock)} left</span></p>
    ${t.replyTo ? `<p class="msg-reply">${escapeHTML(t.replyTo)}</p>` : ''}
    <p class="msg-text">${escapeHTML(t.text)}</p>
  </li>`;
}).join('');
const msgs = [...lanes.children];
const feed = document.getElementById('feed');
const statusEl = document.getElementById('status');
const elapsedEl = document.getElementById('elapsed');
const turnEl = document.getElementById('turn-n');
const wordsEl = document.getElementById('words');
let lastSent = -1, lastStatus = '';

function placeFeed() {
  const n = lastSent;
  const fh = feed.clientHeight;
  const bottom = n < 0 ? 0 : msgs[n].offsetTop + msgs[n].offsetHeight;
  lanes.style.setProperty('--ty', `${Math.round(fh - bottom - 8)}px`);
}
addEventListener('resize', placeFeed);

function debate(p, r) {
  debateStage.style.setProperty('--dh', seg(p, 0, 0.05).toFixed(3));
  const e = seg(p, 0.06, 0.93) * TOTAL;
  let active = null, sent = -1;
  for (const s of timeline) {
    const f = clamp((e - s.start) / s.spent);
    tlSegs[s.i].style.setProperty('--f', f.toFixed(3));
    if (f >= 1) { if (!s.final) sent = s.i; }
    else if (!active) active = s;
  }
  // Clocks hold at what was left after each side's last sent turn.
  for (const side of ['affirm', 'negate']) {
    let v = 300;
    for (const s of timeline) {
      if (s.side !== side) continue;
      if (e >= s.start + s.spent) v = s.from - s.spent;
      else if (e > s.start) v = s.from - (e - s.start);
    }
    sides[side].time.textContent = fmtClock(v);
    setTicks(sides[side].ticks, v / 300);
    sides[side].el.classList.toggle('is-turn', active?.side === side && p > 0.05);
    sides[side].el.classList.toggle('out', side === 'affirm' && e >= TOTAL);
  }
  elapsedEl.textContent = fmtClock(e);
  turnEl.textContent = String(Math.min(sent + 2, turns.length));
  wordsEl.textContent = String(words.slice(0, sent + 1).reduce((a, b) => a + b, 0));

  if (sent !== lastSent) {
    msgs.forEach((m, i) => m.classList.toggle('sent', i <= sent));
    lastSent = sent;
    placeFeed();
  }
  const over = e >= TOTAL;
  const st = over ? `Time. ${affirm.name}’s clock ran out. The transcript goes to the judge.`
    : p < 0.05 ? '' : `${DEBATE[active?.side ?? 'affirm'].name} is writing`;
  if (st !== lastStatus) {
    statusEl.innerHTML = over || !st ? escapeHTML(st) : `${escapeHTML(st)}<span class="dotting" aria-hidden="true"><i></i><i></i><i></i></span>`;
    statusEl.classList.toggle('over', over);
    lastStatus = st;
  }

  if (!isCurrent(r)) return;
  const pr = pivot.getBoundingClientRect();
  const c = easeInOut(seg(p, 0, 0.06));
  const from = figPos(FIGS.length - 1);
  cosmos.setStyle(mixStyle(FIGS[FIGS.length - 1].style, FIELD, c));
  // As Affirm's last seconds drain, the field is drawn in around the pivot.
  const pressure = seg(e, TOTAL - 20, TOTAL);
  cosmos.set({
    x: lerp(from.x, pr.left + pr.width / 2, c), y: lerp(from.y, pr.top + pr.height / 2, c),
    radius: lerp(from.radius, pr.width * 0.34, c) * (1 - pressure * 0.12),
    dissolve: 0, disperse: lerp(0.1, 0, c) - pressure * 0.35, fade: 1 - seg(p, 0.96, 1) * 0.3,
  });
}
track(debateEl, debate);

/* ---------- 4. Modes ---------- */
const modesEl = document.getElementById('modes');
track(modesEl, (p, r) => {
  if (!isCurrent(r)) return;
  const k = seg(p, 0.15, 0.45);
  cosmos.setStyle(FIELD);
  cosmos.set({ x: W() / 2, y: H() / 2, radius: lerp(M() * 0.06, 3, k), dissolve: lerp(0.3, 0.92, k), disperse: lerp(0.4, 2.6, k), fade: 0.55 });
}, 'through');

const svgNS = 'http://www.w3.org/2000/svg';
// Ranked: rating bands as orbits around the void; your opponent is on a nearby orbit.
{
  const orbitR = elo => 60 + (elo - 1300) * 0.42;
  const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const bands = [1300, 1400, 1500, 1600, 1700];
  const groups = [[], [], []];
  for (let i = 0; i < 26; i++) {
    const elo = 1290 + rnd() * 420, a = rnd() * Math.PI * 2, R = orbitR(elo);
    groups[i % 3].push(`<circle class="player-dot" cx="${(240 + Math.cos(a) * R).toFixed(1)}" cy="${(240 + Math.sin(a) * R).toFixed(1)}" r="${(1.6 + rnd() * 1.4).toFixed(1)}"/>`);
  }
  const pt = (elo, deg) => [240 + Math.cos(deg * Math.PI / 180) * orbitR(elo), 240 + Math.sin(deg * Math.PI / 180) * orbitR(elo)];
  const [yx, yy] = pt(1486, -38), [tx, ty] = pt(1502, -22);
  document.getElementById('orbits').innerHTML = `
    ${bands.map(b => `<circle class="orbit" cx="240" cy="240" r="${orbitR(b)}"/><text class="orbit-label" x="240" y="${240 + orbitR(b) + 14}" text-anchor="middle">${b}</text>`).join('')}
    ${groups.map((g, i) => `<g class="spin" style="--dur:${80 + i * 45}s">${g.join('')}</g>`).join('')}
    <circle cx="240" cy="240" r="34" fill="none" stroke="rgba(236,230,216,.18)" stroke-width="6"/>
    <circle cx="240" cy="240" r="30" fill="#000" stroke="#ECE6D8" stroke-width="1.5"/>
    <line class="match-line" x1="${yx}" y1="${yy}" x2="${tx}" y2="${ty}"/>
    <circle class="you" cx="${yx}" cy="${yy}" r="4.5"/>
    <circle class="them" cx="${tx}" cy="${ty}" r="4.5"/>
    <text class="fig-label" x="${yx - 12}" y="${yy + 22}" text-anchor="end">You, 1486</text>
    <text class="fig-label" x="${tx + 12}" y="${ty - 10}">theo.v, 1502</text>`;
}
// Custom: a thread between two people, with a tick for every minute on each clock.
{
  const svg = document.getElementById('thread');
  const A = [92, 388], B = [388, 92];
  const at = t => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
  function draw(min) {
    const ticks = [];
    for (const [t0, t1] of [[0.1, 0.33], [0.67, 0.9]]) {
      for (let i = 0; i < min; i++) {
        const t = min === 1 ? (t0 + t1) / 2 : t0 + (t1 - t0) * (i / (min - 1));
        const [x, y] = at(t);
        ticks.push(`<line class="thread-tick" x1="${x - 6}" y1="${y - 6}" x2="${x + 6}" y2="${y + 6}"/>`);
      }
    }
    svg.innerHTML = `
      <line class="thread-line" x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}"/>
      ${ticks.join('')}
      ${[A, B].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="#000" stroke="#ECE6D8" stroke-width="1.5"/>`).join('')}
      <text class="fig-label" x="${A[0]}" y="${A[1] + 38}" text-anchor="middle">You</text>
      <text class="fig-label" x="${B[0]}" y="${B[1] - 28}" text-anchor="middle">Anyone with the link</text>
      <rect class="link-chip" x="130" y="222" width="220" height="36" rx="3"/>
      <text class="fig-label mono" x="240" y="245" text-anchor="middle">/custom-game/K7QM2P</text>
      <text class="fig-label mono" x="262" y="292">${min} minute${min > 1 ? 's' : ''} each, unrated</text>`;
  }
  draw(5);
  const segEl = document.getElementById('minutes');
  segEl.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    segEl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    draw(Number(b.dataset.min));
  });
}

/* ---------- 5a. The judge weighs ---------- */
const judgeEl = document.getElementById('judge');
const judgeStage = judgeEl.querySelector('.stage');
const fulcrum = document.getElementById('fulcrum');
const beamSvg = document.getElementById('beam-svg');
const ledger = document.getElementById('ledger');
ledger.insertAdjacentHTML('beforeend', `
  <thead><tr><th scope="col" style="text-align:right">For: ${affirm.name}</th><th scope="col">Criterion</th><th scope="col" style="text-align:left">Against: ${negate.name}</th></tr></thead>
  <tbody>${CRITERIA.map(c => {
    const a = JUDGMENT.affirm[c.key], n = JUDGMENT.negate[c.key];
    return `<tr>
      <td class="a"><span class="lvl"><span>${c.levels[a - 1]}</span>${dotsHTML(a)}</span></td>
      <th scope="row"><b>${c.name}</b><small>${c.test}</small></th>
      <td class="n"><span class="lvl">${dotsHTML(n)}<span>${c.levels[n - 1]}</span></span></td>
    </tr>`;
  }).join('')}</tbody>`);
const rows = [...ledger.querySelectorAll('tbody tr')];
const PIV = [450, 70], ARM = 340;

function drawBeam(aff, neg) {
  const ang = (neg - aff) * 2.2 * Math.PI / 180;
  const ends = [-1, 1].map(s => [PIV[0] + Math.cos(ang) * ARM * s, PIV[1] + Math.sin(ang) * ARM * s]);
  const pans = ends.map(([x, y]) => [x, y + 92]);
  const dots = (count, [x, y], cls) => {
    let out = '';
    for (let i = 0; i < Math.round(count); i++) {
      const row = Math.floor(i / 6), col = i % 6;
      out += `<circle class="pan-dot ${cls}" cx="${(x - 32.5 + col * 13 + (row % 2) * 6.5).toFixed(1)}" cy="${(y - 7 - row * 11).toFixed(1)}" r="4.2"/>`;
    }
    return out;
  };
  beamSvg.innerHTML = `
    <line class="beam" x1="${ends[0][0]}" y1="${ends[0][1]}" x2="${ends[1][0]}" y2="${ends[1][1]}"/>
    ${ends.map(([x, y], i) => `<line class="string" x1="${x}" y1="${y}" x2="${pans[i][0]}" y2="${pans[i][1]}"/>
      <line class="pan" x1="${pans[i][0] - 52}" y1="${pans[i][1]}" x2="${pans[i][0] + 52}" y2="${pans[i][1]}"/>`).join('')}
    ${dots(aff, pans[0], '')}${dots(neg, pans[1], 'n')}
    <text class="pan-name" x="${pans[0][0]}" y="${pans[0][1] + 26}" text-anchor="middle">${affirm.name}</text>
    <text class="pan-name n" x="${pans[1][0]}" y="${pans[1][1] + 26}" text-anchor="middle">${negate.name}</text>`;
}
drawBeam(0, 0);

function judge(p, r) {
  judgeStage.style.setProperty('--wo', seg(p, 0, 0.08).toFixed(3));
  let aff = 0, neg = 0;
  CRITERIA.forEach((c, i) => {
    const a0 = 0.16 + i * 0.1;
    const w = seg(p, a0, a0 + 0.07);
    rows[i].classList.toggle('on', w > 0.5);
    aff += JUDGMENT.affirm[c.key] * w;
    neg += JUDGMENT.negate[c.key] * w;
  });
  drawBeam(aff, neg);
  if (!isCurrent(r)) return;
  const fr = fulcrum.getBoundingClientRect();
  const c = easeInOut(seg(p, 0, 0.12));
  const out = easeInOut(seg(p, 0.88, 1));
  cosmos.setStyle({ ...FIELD, glow: 0.65, dust: 0.45 });
  cosmos.set({
    x: lerp(W() / 2, fr.left + fr.width / 2, c), y: lerp(H() / 2, fr.top + fr.height / 2, c),
    radius: lerp(lerp(3, fr.width / 2, c), 3, out),
    dissolve: lerp(lerp(0.92, 0, c), 0.94, out), disperse: lerp(lerp(2.6, 0, c), 2.7, out), fade: lerp(lerp(0.55, 1, c), 0.45, out),
  });
}
track(judgeEl, judge);

/* ---------- 5b. The written judgment ---------- */
const delta = 23; // what an Elo update of K = 32 gives for 1398 beating 1555
document.getElementById('op-meta').innerHTML = `
  <dl>
    <div><dt>Proposition</dt><dd>${escapeHTML(DEBATE.proposition)}</dd></div>
    <div><dt>For</dt><dd>${affirm.name} <span class="num">${affirm.elo}, ${fmtDelta(-delta)}</span></dd></div>
    <div><dt>Against</dt><dd>${negate.name} <span class="num">${negate.elo},</span> <span class="num up">${fmtDelta(delta)}</span></dd></div>
    <div><dt>Length</dt><dd>${turns.length} turns, <span class="num">${fmtClock(TOTAL)}</span></dd></div>
    <div><dt>Ended</dt><dd>${affirm.name}’s clock ran out</dd></div>
  </dl>`;
document.getElementById('op-summary').textContent = JUDGMENT.summary;
document.getElementById('op-paras').innerHTML = JUDGMENT.paragraphs.map(x => `
  <li><p>${escapeHTML(x.text)}</p>${x.turns.length ? `<span class="refs">See turn${x.turns.length > 1 ? 's' : ''} ${x.turns.join(', ')}</span>` : ''}</li>`).join('');
const opinionEl = document.querySelector('.opinion');
track(opinionEl, (p, r) => {
  if (!isCurrent(r)) return;
  cosmos.set({ x: W() / 2, y: H() / 2, radius: 3, dissolve: 0.94, disperse: 2.7, fade: 0.45 });
}, 'through');

/* ---------- 6. The invitation: Sample B's zoom from a pinpoint to the full horizon ---------- */
const ctaEl = document.getElementById('begin');
const ctaStage = ctaEl.querySelector('.stage');
track(ctaEl, (p, r) => {
  const c = easeOut(seg(p, 0, 0.6));
  ctaStage.style.setProperty('--co', seg(p, 0.35, 0.65).toFixed(3));
  if (r.top > H() * 0.5) return;
  const sr = ctaStage.getBoundingClientRect();
  const R = lerp(3, Math.min(W() * 0.34, H() * 0.36), c);
  // Keep the halftone band from flooding the screen at full size.
  cosmos.setStyle({ ...FIELD, glow: 0.8, dust: 0.55, spread: Math.min(0.3, 64 / Math.max(R, 1)) });
  cosmos.set({
    x: W() / 2, y: sr.top + sr.height / 2, radius: R,
    dissolve: lerp(0.94, 0, c), disperse: lerp(2.7, 0, c), fade: lerp(0.45, 1, c),
  });
});

hero(0, heroEl.getBoundingClientRect());
cosmos.set({}, true);
