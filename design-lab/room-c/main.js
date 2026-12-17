import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML, motionAllowed } from '../shared/lab.js';
import { FIELD, mountSheet, firstSentence } from '../shared/app.js';
import { mountRoom } from '../shared/room-ui.js';
import { ME } from '../shared/room.js';

mountSwitcher('room-c');

const stage = document.getElementById('stage');
const orbitEl = document.getElementById('orbit');
const latestEl = document.getElementById('latest');
const cosmos = createSingularity(document.getElementById('cosmos'), { ...FIELD, glow: 0.7, spread: 0.26 });
const name = side => (side === ME ? 'mara_k' : 'theo.v');

/* ---------- Geometry: the void sits in the middle of the stage ---------- */
let geo = { cx: 0, cy: 0, R: 80, rx: 300, ry: 120, top: 0 };
function measure(immediate = false) {
  const r = stage.getBoundingClientRect();
  const R = Math.max(36, Math.min(r.height * 0.24, 118));
  geo = {
    cx: r.left + r.width / 2, cy: r.top + r.height / 2, R, top: r.top,
    rx: Math.min(r.width * 0.42, R * 5), ry: Math.max(R + 20, r.height / 2 - 26),
  };
  // A tight halo, as on Dashboard G, so the orbiting sentences sit on dark sky.
  cosmos.setStyle({ spread: Math.min(0.2, 26 / R) });
  cosmos.set({ x: geo.cx, y: geo.cy, radius: geo.R }, immediate);
  place();
}
addEventListener('resize', () => measure(true));

/* ---------- The orbit of first sentences ---------- */
let orbitTurns = [];
let phase = -Math.PI / 2;
const KEEP = 8;
function renderOrbit(turns, freshN) {
  orbitTurns = turns.slice(-KEEP);
  orbitEl.innerHTML = orbitTurns.map(t => `<li class="${t.side === ME ? 'for' : 'against'}${t.n === freshN ? ' fresh' : ''}" data-n="${t.n}"><span>${escapeHTML(firstSentence(t.text))}</span></li>`).join('');
  place();
}
function place() {
  const items = orbitEl.children, n = items.length;
  const sr = stage.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const li = items[i];
    const a = phase + i * (2 * Math.PI / Math.max(n, 6));
    const x = geo.cx - sr.left + Math.cos(a) * geo.rx, y = geo.cy - sr.top + Math.sin(a) * geo.ry;
    const depth = (Math.sin(a) + 1) / 2;
    const age = (n - 1 - i) / Math.max(1, KEEP - 1);           // 0 newest, 1 oldest kept
    li.style.transform = `translate(${x - li.offsetWidth / 2}px, ${y - li.offsetHeight / 2}px) scale(${0.86 + 0.14 * depth})`;
    li.style.opacity = String((0.45 + 0.55 * depth) * (1 - 0.55 * age) * (li.classList.contains('fresh') && li.dataset.in !== '1' ? 0 : 1));
  }
}
const PERIOD = 200;
let last = performance.now();
function spin(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (motionAllowed() && !document.hidden) { phase += dt * 2 * Math.PI / PERIOD; place(); }
  requestAnimationFrame(spin);
}

/* ---------- The latest argument, and its fall into the void ---------- */
function latestHTML(s) {
  const t = s.turns[s.turns.length - 1];
  if (!t) return `<div class="latest-empty"><b>You open.</b>Make your case for the proposition. When theo.v answers, your argument falls into the void and leaves its first sentence in orbit. The transcript keeps every word.</div>`;
  return `<p class="by"><b>${name(t.side)}</b><span>Turn ${t.n}</span></p><div class="body" tabindex="0">${escapeHTML(t.text)}</div>`;
}

function fall(fromBody) {
  if (!fromBody || !motionAllowed()) return;
  const r = fromBody.getBoundingClientRect();
  const cs = getComputedStyle(fromBody);
  const f = document.createElement('div');
  f.className = 'faller';
  f.textContent = fromBody.textContent;
  Object.assign(f.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, overflow: 'hidden', fontSize: cs.fontSize, color: cs.color, paddingLeft: cs.paddingLeft });
  document.body.append(f);
  const dx = geo.cx - (r.left + r.width / 2), dy = geo.cy - r.top;
  // Drawn in along a short spiral: across, then down into the centre, shrinking and fading.
  f.animate([
    { transform: 'translate(0, 0) scale(1) rotate(0deg)', opacity: 1, filter: 'blur(0px)' },
    { transform: `translate(${dx * 0.55 + 60}px, ${dy * 0.6}px) scale(0.32) rotate(-14deg)`, opacity: 0.75, filter: 'blur(0.5px)', offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.02) rotate(-40deg)`, opacity: 0, filter: 'blur(2px)' },
  ], { duration: 1150, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)', fill: 'forwards' }).finished.then(() => f.remove());
  cosmos.set({ disperse: -0.22 });
  setTimeout(() => cosmos.set({ disperse: 0 }), 900);
}

let shown = -1;
function render(s, change) {
  const n = s.turns.length;
  const grew = (change === 'sent' || change === 'received') && n === shown + 1 && n > 1;
  if (change !== 'sending') {
    if (grew) {
      fall(latestEl.querySelector('.body'));
      renderOrbit(s.turns.slice(0, -1), s.turns[n - 2].n);
      const fresh = orbitEl.querySelector('.fresh');
      setTimeout(() => { if (fresh) { fresh.dataset.in = '1'; fresh.style.transition = 'opacity 900ms'; place(); } }, motionAllowed() ? 900 : 0);
    } else {
      renderOrbit(s.turns.slice(0, -1));
      orbitEl.querySelectorAll('li').forEach(li => { li.dataset.in = '1'; });
      place();
    }
    const t = s.turns[n - 1];
    latestEl.className = `latest${t && t.side !== ME ? ' against' : ''}${change === 'sent' || change === 'received' ? ' arrive' : ''}`;
    latestEl.innerHTML = latestHTML(s);
    shown = n;
  }
  if (sheet.isOpen) fillTranscript(s);
  requestAnimationFrame(() => measure());
  tick(s);
}

function tick(s) {
  const t = s.over ? 0 : s.clocks[s.turn];
  const pull = s.over ? 0 : Math.max(0, 1 - t / 30);
  cosmos.set({ disperse: -0.3 * pull });
}

/* ---------- The transcript ---------- */
const sheet = mountSheet('Transcript');
function fillTranscript(s) {
  sheet.body.innerHTML = s.turns.length
    ? `<ol class="transcript">${s.turns.map(t => `<li class="${t.side === ME ? 'for' : 'against'}"><p class="by"><b>${name(t.side)}</b> &nbsp;Turn ${t.n}</p><p>${escapeHTML(t.text)}</p></li>`).join('')}</ol>`
    : '<p class="label">Nothing has been argued yet.</p>';
}
const openBtn = document.getElementById('open-transcript');

const { room, text } = mountRoom({ onRender: render, onTick: tick });
openBtn.addEventListener('click', () => { fillTranscript(room.s); sheet.open(openBtn); });

/* While you type, the field slows almost to a stop. */
text.addEventListener('focus', () => cosmos.setStyle({ speed: 0.15 }));
text.addEventListener('blur', () => cosmos.setStyle({ speed: 1 }));

document.fonts.ready.then(() => measure(true));
measure(true);
requestAnimationFrame(spin);
