import { mountSwitcher, escapeHTML, motionAllowed } from '../shared/lab.js';
import { tickLoaderHTML } from '../shared/app.js';
import { mountRoom } from '../shared/room-ui.js';
import { ME } from '../shared/room.js';

mountSwitcher('room-b');

const list = document.getElementById('list');
const threads = document.getElementById('threads');
const xf = document.getElementById('xf');
const empty = document.getElementById('empty');
const pop = document.getElementById('quote-pop');
const quoting = document.getElementById('quoting');
const quotingText = document.getElementById('quoting-text');
const narrow = () => innerWidth <= 900;

/* The phrase a later turn quotes is underlined where it was said. */
function bodyHTML(text, phrase) {
  const t = escapeHTML(text);
  if (!phrase) return t;
  const p = escapeHTML(phrase);
  const i = t.indexOf(p);
  return i < 0 ? t : `${t.slice(0, i)}<mark>${p}</mark>${t.slice(i + p.length)}`;
}

let shown = 0;
function render(s, change) {
  empty.hidden = s.turns.length > 0;
  const n = s.turns.length;
  list.innerHTML = s.turns.map((t, i) => {
    const mine = t.side === ME;
    const quotedBy = s.turns[i + 1]?.replyTo;
    const fresh = (change === 'sent' || change === 'received') && i === n - 1 && n === shown + 1;
    const quotable = !mine && i === n - 1 && !s.over;
    return `<li class="turn ${mine ? 'for' : 'against'}${i < n - 2 ? ' aged' : ''}${fresh ? ' fresh' : ''}${quotable ? ' quotable' : ''}" style="grid-row:${i + 1}">
      <p class="by"><b>${mine ? 'mara_k' : 'theo.v'}</b><span>Turn ${t.n}</span></p>
      ${t.replyTo ? `<p class="q">${escapeHTML(t.replyTo)}</p>` : ''}
      <p class="body">${bodyHTML(t.text, quotedBy)}</p>
    </li>`;
  }).join('') + (!s.over && s.turn !== ME
    ? `<li class="turn against writing" style="grid-row:${n + 1}"><p class="by"><b>theo.v</b><span>Turn ${n + 1}</span></p><p class="body">${tickLoaderHTML('theo.v is writing')} Writing</p></li>`
    : '');
  shown = n;

  quoting.hidden = !s.quote;
  quotingText.textContent = s.quote || '';
  pop.hidden = true;
  requestAnimationFrame(() => {
    layout();
    if (change !== 'quote' && change !== 'sending') window.scrollTo({ top: document.body.scrollHeight, behavior: motionAllowed() && change !== 'state' ? 'smooth' : 'auto' });
  });
}

/* Lift each turn to start partway down the one before, then thread every quote to its source. */
function layout() {
  const items = [...list.children];
  items.forEach(li => { li.style.marginTop = '0px'; });
  if (narrow()) { threads.innerHTML = ''; return; }
  const hs = items.map(li => li.offsetHeight);
  items.forEach((li, i) => {
    if (i === 0) return;
    const lift = Math.max(0, Math.min(hs[i - 1] * 0.55, hs[i - 1] - 56));
    li.style.marginTop = `${-lift + 40}px`;
  });
  const box = xf.getBoundingClientRect();
  let paths = '';
  items.forEach((li, i) => {
    const q = li.querySelector('.q');
    const m = items[i - 1]?.querySelector('mark');
    if (!q || !m) return;
    const mr = m.getClientRects(), qr = q.getBoundingClientRect();
    const against = li.classList.contains('against');
    // The thread leaves from the column's edge, level with the underlined phrase, so it only ever
    // crosses the gutter, never the text.
    const src = items[i - 1].getBoundingClientRect();
    const r = against ? mr[mr.length - 1] : mr[0];
    const sx = (against ? src.right + 8 : src.left - 8) - box.left, sy = r.top + r.height * 0.6 - box.top;
    const ex = (against ? qr.left - 6 : qr.right + 6) - box.left, ey = qr.top + qr.height / 2 - box.top;
    // Turn within the gutter, then run level along the quote's own (otherwise empty) line.
    const dir = against ? 1 : -1, bend = sx + dir * 22, land = sx + dir * 38;
    const f = v => v.toFixed(1);
    const d = Math.abs(ex - sx) > 44
      ? `M${f(sx)} ${f(sy)} C${f(bend)} ${f(sy)}, ${f(bend)} ${f(ey)}, ${f(land)} ${f(ey)} L${f(ex)} ${f(ey)}`
      : `M${f(sx)} ${f(sy)} C${f(bend)} ${f(sy)}, ${f(bend)} ${f(ey)}, ${f(ex)} ${f(ey)}`;
    paths += `<path class="${against ? 'against' : 'for'}" d="${d}"/>`;
  });
  threads.innerHTML = paths;
}
addEventListener('resize', layout);
document.fonts.ready.then(layout);

const { room, text } = mountRoom({ onRender: render, clockOpts: { ticks: 60 } });

/* Quoting: select a phrase in theo.v's latest argument and quote it in your reply. */
function selected() {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !room.myTurn) return null;
  const body = list.querySelector('.turn.quotable .body');
  if (!body || !body.contains(sel.anchorNode) || !body.contains(sel.focusNode)) return null;
  const t = sel.toString().replace(/\s+/g, ' ').trim();
  return t.length >= 3 && t.length <= 160 ? { t, rect: sel.getRangeAt(0).getBoundingClientRect() } : null;
}
document.addEventListener('selectionchange', () => {
  const hit = selected();
  if (!hit) { if (!pop.matches(':focus')) pop.hidden = true; return; }
  pop.hidden = false;
  pop.style.left = `${Math.max(8, hit.rect.left + scrollX)}px`;
  pop.style.top = `${hit.rect.top + scrollY - pop.offsetHeight - 8}px`;
  pop.dataset.q = hit.t;
});
pop.addEventListener('click', () => {
  room.setQuote(pop.dataset.q);
  getSelection().removeAllRanges();
  text.focus();
});
document.getElementById('quote-clear').addEventListener('click', () => { room.setQuote(null); text.focus(); });
