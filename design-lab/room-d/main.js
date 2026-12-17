import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML, motionAllowed, fmtClock } from '../shared/lab.js';
import { FIELD, tickLoaderHTML } from '../shared/app.js';
import { mountRoom } from '../shared/room-ui.js';
import { ME, turnSeconds } from '../shared/room.js';
import { FLOW, ENTER, resultUrl, playEntry, flowButton } from '../shared/journey.js';

mountSwitcher('room-d');

const $ = id => document.getElementById(id);
const args = $('args'), opening = $('opening'), nextBy = $('next-by'), text = $('composer-text');
$('see-result').href = resultUrl('judging');

/* The small singularity between the clocks, as in Room A. */
const miniEl = $('mini');
const mini = createSingularity(miniEl, { ...FIELD, base: '#01020A', glow: 0.66, dust: 0.5, spread: 0.2, maxDpr: 2 });
const MR = 27;
mini.set({ x: 72, y: 72, radius: MR, disperse: 0, fade: 1 }, true);

/* Every entry is set like a line of a script: who and when in the margin, what they said in the
   measure. The composer below uses the same grid, so you write the next line of the record. */
const name = side => (side === ME ? 'mara_k' : 'theo.v');
function byHTML(side, n, secs) {
  return `<b>${name(side)}</b><span>Turn ${n}</span>${secs != null ? `<span class="num">${fmtClock(secs).replace(/^0/, '')}</span>` : ''}`;
}
function argHTML(t, fresh) {
  return `<li class="arg ${t.side === ME ? 'for' : 'against'}${fresh ? ' fresh' : ''}" id="turn-${t.n}">
    <p class="margin">${byHTML(t.side, t.n, turnSeconds(t))}</p>
    <p class="body">${escapeHTML(t.text)}</p>
  </li>`;
}

let shown = 0;
function render(s, change) {
  opening.hidden = s.turns.length > 0;
  const appended = (change === 'sent' || change === 'received') && s.turns.length === shown + 1;
  if (appended) {
    args.querySelector('.writing')?.remove();
    args.insertAdjacentHTML('beforeend', argHTML(s.turns[s.turns.length - 1], change === 'received'));
  } else if (change !== 'sending') {
    args.innerHTML = s.turns.map(t => argHTML(t, false)).join('');
  }
  shown = s.turns.length;
  if (!s.over && s.turn !== ME && !args.querySelector('.writing')) {
    args.insertAdjacentHTML('beforeend', `<li class="arg against writing"><p class="margin">${byHTML('negate', s.turns.length + 1)}</p><p class="body">${tickLoaderHTML('theo.v is writing')} Writing</p></li>`);
  }
  if (s.over) args.querySelector('.writing')?.remove();

  // The composer's margin names the line you're writing.
  const mine = !s.over && s.turn === ME;
  nextBy.innerHTML = s.over ? '' : mine ? byHTML(ME, s.turns.length + 1) : `<b>mara_k</b><span>Drafting</span>`;
  document.body.classList.toggle('my-turn', mine);

  if (change === 'sent') settle();
  else if (change !== 'sending') scrollToEnd(change === 'state' ? 'auto' : 'smooth');
  tick(s);
}

/* Your words travel from the composer onto the record. */
function settle() {
  const li = args.lastElementChild;
  const from = text.getBoundingClientRect();
  window.scrollTo({ top: document.body.scrollHeight, behavior: 'auto' });
  if (!motionAllowed() || !li) return;
  const body = li.querySelector('.body');
  const to = body.getBoundingClientRect();
  body.animate([
    { transform: `translateY(${from.top - to.top}px)`, opacity: 0.5 },
    { transform: 'none', opacity: 1 },
  ], { duration: 560, easing: 'cubic-bezier(0.2, 0.7, 0.1, 1)' });
}

function scrollToEnd(behavior) {
  requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: motionAllowed() ? behavior : 'auto' }));
}

/* The void is drawn in as the running clock nears zero; the dock's edge lights when yours does. */
function tick(s) {
  const t = s.over ? 0 : s.clocks[s.turn];
  const pull = s.over ? 0 : Math.max(0, 1 - t / 30);
  mini.set({ disperse: -0.3 * pull });
  document.body.classList.toggle('low', !s.over && s.turn === ME && s.clocks[ME] <= 20);
}

const { room } = mountRoom({ onRender: render, onTick: tick, resultUrl, agreeToEnd: !!FLOW });

/* While you type, the void stands still. */
text.addEventListener('focus', () => mini.setStyle({ speed: 0 }));
text.addEventListener('blur', () => mini.setStyle({ speed: 1 }));

/* Entered from Match C: the black of the opened ring closes onto this void. */
if (ENTER) {
  playEntry($('veil'), () => {
    const r = miniEl.getBoundingClientRect();
    if (!r.width) return { x: innerWidth / 2, y: 90, r: 0 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: MR * (r.width / 144) };
  }, { onDone: () => text.focus({ preventScroll: true }) });
}
flowButton('Skip to the result', () => room.respondEnd(true));
