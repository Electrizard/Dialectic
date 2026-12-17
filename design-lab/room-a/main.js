import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML, motionAllowed } from '../shared/lab.js';
import { ROOM } from '../shared/data.js';
import { FIELD, tickLoaderHTML } from '../shared/app.js';
import { mountRoom } from '../shared/room-ui.js';
import { ME } from '../shared/room.js';

mountSwitcher('room-a');

const args = document.getElementById('args');
const opening = document.getElementById('opening');
document.getElementById('o-prop').textContent = ROOM.proposition;

/* The small singularity between the clocks. Its page-coloured base and a feathered mask keep it
   from reading as a square. */
const mini = createSingularity(document.getElementById('mini'), { ...FIELD, base: '#01020A', glow: 0.66, dust: 0.5, spread: 0.2, maxDpr: 2 });
mini.set({ x: 64, y: 64, radius: 25, disperse: 0, fade: 1 }, true);

let shown = 0;
function argHTML(t, fresh) {
  const mine = t.side === ME;
  return `<li class="arg ${mine ? 'for' : 'against'}${fresh ? ' fresh' : ''}">
    <p class="by"><b>${mine ? 'mara_k' : 'theo.v'}</b><span>Turn ${t.n}</span></p>
    <p class="body">${escapeHTML(t.text)}</p>
  </li>`;
}

function render(s, change) {
  opening.hidden = s.turns.length > 0;
  const appended = (change === 'sent' || change === 'received') && s.turns.length === shown + 1;
  if (appended) {
    args.querySelector('.writing')?.remove();
    args.insertAdjacentHTML('beforeend', argHTML(s.turns[s.turns.length - 1], true));
  } else if (change !== 'sending') {
    args.innerHTML = s.turns.map(t => argHTML(t, false)).join('');
  }
  shown = s.turns.length;
  if (!s.over && s.turn !== ME && !args.querySelector('.writing')) {
    args.insertAdjacentHTML('beforeend', `<li class="arg against writing"><p class="by"><b>theo.v</b><span>Turn ${s.turns.length + 1}</span></p><p class="body">${tickLoaderHTML('theo.v is writing')} Writing</p></li>`);
  }
  if (s.over) args.querySelector('.writing')?.remove();
  if (change !== 'sending') scrollToEnd(change === 'state' ? 'auto' : 'smooth');
  tick(s);
}

function scrollToEnd(behavior) {
  requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: motionAllowed() ? behavior : 'auto' }));
}

/* The void is drawn in as the running clock nears zero, as on the homepages. */
function tick(s) {
  const t = s.over ? 0 : s.clocks[s.turn];
  const pull = s.over ? 0 : Math.max(0, 1 - t / 30);
  mini.set({ disperse: -0.3 * pull });
}

const { text } = mountRoom({ onRender: render, onTick: tick });

/* While you type, the void stands still. */
text.addEventListener('focus', () => mini.setStyle({ speed: 0 }));
text.addEventListener('blur', () => mini.setStyle({ speed: 1 }));
