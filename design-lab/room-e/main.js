import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML, motionAllowed } from '../shared/lab.js';
import { FIELD, tickLoaderHTML } from '../shared/app.js';
import { mountRoom } from '../shared/room-ui.js';
import { ME } from '../shared/room.js';
import { FLOW, ENTER, resultUrl, playEntry, flowButton } from '../shared/journey.js';

mountSwitcher('room-e');

const $ = id => document.getElementById(id);
const root = document.documentElement;
const hall = $('hall'), args = $('args'), opening = $('opening'), text = $('composer-text'), glow = $('glow'), dock = $('dock');
$('see-result').href = resultUrl('judging');

/* The horizon: the singularity, far larger than the screen, hangs above the room. Its lower rim
   is the room's ceiling; the proposition is written inside it, and the two clocks sit on its
   shoulders, where Match C left the names. */
const field = createSingularity($('cosmos'), { ...FIELD, glow: 0.46, halftone: 0.3, dust: 0.22, speed: 0.55, maxDpr: 1.5 });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let geo = null, pressure = 0;

function layout(immediate = true) {
  const w = innerWidth, h = innerHeight, wide = w > 760;
  const rimY = wide ? clamp(h * 0.2, 150, 196) : 124;
  const span = wide ? clamp(w / 2 - 300, 300, 540) : w / 2 - 92;   // where the arc meets the top edge
  const R = (span * span + rimY * rimY) / (2 * rimY);
  const cx = w / 2, cy = rimY - R;
  const yc = wide ? rimY * 0.6 : rimY + 40;
  const half = Math.sqrt(Math.max(0, R * R - (yc - cy) ** 2));
  geo = { cx, cy, R, rimY, yc, half, wide };
  root.style.setProperty('--rim-y', `${rimY}px`);
  root.style.setProperty('--shoulder', `${half + 96}px`);
  root.style.setProperty('--clock-y', `${yc}px`);
  // Dust only near the rim, so none of it falls across the arguments.
  field.setStyle({ spread: Math.min(0.16, 26 / R), field: R + 170 });
  field.set({ x: cx, y: cy + pressure * 14, radius: R, fade: 1, dissolve: 0 }, immediate);
  placeGlow();
}

/* The light gathers on the rim at the side of whoever holds the floor. */
let side = ME;
function placeGlow() {
  if (!geo) return;
  const mine = side === ME;
  const x = geo.cx + (mine ? -1 : 1) * (geo.wide ? geo.half : innerWidth * 0.25);
  const y = geo.wide ? geo.yc : geo.rimY;
  glow.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  glow.classList.toggle('against', !mine);
}
addEventListener('resize', () => layout(true));
new ResizeObserver(() => root.style.setProperty('--dock-h', `${dock.offsetHeight}px`)).observe(dock);

/* Each side argues from beneath its own clock: yours lean left, theo.v's lean right. */
function argHTML(t, fresh) {
  const mine = t.side === ME;
  return `<li class="arg ${mine ? 'for' : 'against'}${fresh ? ' fresh' : ''}">
    <p class="by"><b>${mine ? 'mara_k' : 'theo.v'}</b><span>Turn ${t.n}</span></p>
    <p class="body">${escapeHTML(t.text)}</p>
  </li>`;
}

let shown = 0;
function render(s, change) {
  opening.hidden = s.turns.length > 0;
  const appended = (change === 'sent' || change === 'received') && s.turns.length === shown + 1;
  if (appended) {
    args.querySelector('.writing')?.remove();
    args.insertAdjacentHTML('beforeend', argHTML(s.turns[s.turns.length - 1], true));
    pulse();
  } else if (change !== 'sending') {
    args.innerHTML = s.turns.map(t => argHTML(t, false)).join('');
  }
  shown = s.turns.length;
  if (!s.over && s.turn !== ME && !args.querySelector('.writing')) {
    args.insertAdjacentHTML('beforeend', `<li class="arg against writing"><p class="by"><b>theo.v</b><span>Turn ${s.turns.length + 1}</span></p><p class="body">${tickLoaderHTML('theo.v is writing')} Writing</p></li>`);
  }
  if (s.over) args.querySelector('.writing')?.remove();
  side = s.over ? null : s.turn;
  glow.classList.toggle('off', !!s.over);
  placeGlow();
  if (change !== 'sending') requestAnimationFrame(() => hall.scrollTo({ top: hall.scrollHeight, behavior: motionAllowed() && change !== 'state' ? 'smooth' : 'auto' }));
  tick(s);
}

/* When an argument lands, the rim draws in for a breath. */
let pulseT = 0;
function pulse() {
  if (!motionAllowed()) return;
  clearTimeout(pulseT);
  field.set({ disperse: -0.22 - pressure * 0.3 });
  pulseT = setTimeout(() => field.set({ disperse: -0.3 * pressure }), 420);
}

/* Under twenty seconds, the horizon lowers and the room closes in around the clock that runs. */
function tick(s) {
  const t = s.over ? 300 : s.clocks[s.turn];
  const p = Math.max(0, 1 - t / 30);
  if (Math.abs(p - pressure) > 0.01) {
    pressure = p;
    field.set({ y: geo.cy + pressure * 14, disperse: -0.3 * pressure });
  }
  root.style.setProperty('--pressure', pressure.toFixed(3));
}

layout(true);
document.fonts.ready.then(() => layout(true));
const { room } = mountRoom({ onRender: render, onTick: tick, resultUrl, agreeToEnd: !!FLOW });

/* While you type, the horizon stands still. */
text.addEventListener('focus', () => field.setStyle({ speed: 0 }));
text.addEventListener('blur', () => field.setStyle({ speed: 0.55 }));

/* Entered from Match C: the black closes back up into the horizon. */
if (ENTER) playEntry($('veil'), () => ({ x: geo.cx, y: geo.cy, r: geo.R }), { ms: 1150, onDone: () => text.focus({ preventScroll: true }) });
flowButton('Skip to the result', () => room.respondEnd(true));
