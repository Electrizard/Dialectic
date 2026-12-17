import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML, motionAllowed, fmtClock } from '../shared/lab.js';
import { FIELD, tickLoaderHTML, firstSentence, toast } from '../shared/app.js';
import { mountRoom } from '../shared/room-ui.js';
import { ME, turnSeconds } from '../shared/room.js';
import { FLOW, ENTER, resultUrl, playEntry, flowButton } from '../shared/journey.js';

mountSwitcher('room-f');

const $ = id => document.getElementById(id);
const root = document.documentElement;
const args = $('args'), opening = $('opening'), text = $('composer-text');
const outlineList = $('outline-list'), pace = $('pace');
const notes = $('notes'), pinsEl = $('pins'), pinsEmpty = $('pins-empty'), scratch = $('scratch');
const toggle = $('notes-toggle'), notesCount = $('notes-count'), pop = $('pin-pop');
$('see-result').href = resultUrl('judging');

/* The small singularity between the clocks, as in Room A. */
const miniEl = $('mini');
const mini = createSingularity(miniEl, { ...FIELD, base: '#01020A', glow: 0.66, dust: 0.5, spread: 0.2, maxDpr: 2 });
mini.set({ x: 64, y: 64, radius: 25, disperse: 0, fade: 1 }, true);

new ResizeObserver(() => root.style.setProperty('--head-h', `${$('head').offsetHeight}px`)).observe($('head'));
new ResizeObserver(() => root.style.setProperty('--dock-h', `${$('dock').offsetHeight}px`)).observe($('dock'));

/* ---------- Notes: private, never part of the record ---------- */
let pins = [], pinSeq = 0, usedInDraft = new Set();
const wide = matchMedia('(min-width: 1180px)');

function setOpen(open, { focus = false } = {}) {
  root.classList.toggle('notes-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open && focus) (pinsEl.querySelector('input:not(:checked)') || scratch).focus({ preventScroll: true });
}
setOpen(wide.matches);
wide.addEventListener('change', e => setOpen(e.matches));
toggle.addEventListener('click', () => setOpen(!root.classList.contains('notes-open'), { focus: true }));
$('notes-hide').addEventListener('click', () => { setOpen(false); toggle.focus(); });
$('n-scrim').addEventListener('click', () => setOpen(false));
addEventListener('keydown', e => {
  if (e.altKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); setOpen(true, { focus: true }); }
  if (e.key === 'Escape' && !wide.matches && root.classList.contains('notes-open')) { setOpen(false); toggle.focus(); }
});

function addPin(turn, phrase) {
  const t = phrase.replace(/\s+/g, ' ').trim();
  if (!t || pins.some(p => p.text === t)) return;
  pins.push({ id: ++pinSeq, turn, text: t.length > 180 ? t.slice(0, 177).trimEnd() + '…' : t, done: false });
  renderPins();
  pinsEl.lastElementChild?.animate?.([{ background: 'rgba(147,164,240,.16)' }, { background: 'transparent' }], { duration: 900 });
}

function renderPins() {
  pinsEl.innerHTML = pins.map(p => `<li class="pin${p.done ? ' done' : ''}" data-id="${p.id}">
      <input type="checkbox" id="pin-${p.id}" ${p.done ? 'checked' : ''} aria-label="Answered">
      <label for="pin-${p.id}"><q>${escapeHTML(p.text)}</q><span>Turn ${p.turn}</span></label>
      <div class="pin-acts">
        <button type="button" data-act="use">Answer in my reply</button>
        <button type="button" data-act="drop" aria-label="Remove this note">Remove</button>
      </div>
    </li>`).join('');
  pinsEmpty.hidden = pins.length > 0;
  const open = pins.filter(p => !p.done).length;
  notesCount.textContent = open ? String(open) : '';
  renderOutlineMarks();
}

pinsEl.addEventListener('change', e => {
  const li = e.target.closest('.pin');
  const p = pins.find(x => x.id === Number(li.dataset.id));
  p.done = e.target.checked;
  renderPins();
});
pinsEl.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const p = pins.find(x => x.id === Number(b.closest('.pin').dataset.id));
  if (b.dataset.act === 'drop') { pins = pins.filter(x => x !== p); renderPins(); return; }
  // Start a line of the reply on the pinned phrase; sending it ticks the note off.
  const lead = `On “${p.text.replace(/…$/, '')}”: `;
  const at = text.selectionStart ?? text.value.length;
  const before = text.value.slice(0, at), after = text.value.slice(at);
  const sep = before && !/\n$/.test(before) ? '\n\n' : '';
  text.value = (before + sep + lead + after).slice(0, 1000);
  text.dispatchEvent(new Event('input'));
  usedInDraft.add(p.id);
  const caret = Math.min(1000, (before + sep + lead).length);
  text.focus();
  text.setSelectionRange(caret, caret);
  if (!wide.matches) setOpen(false);
});

/* Select a phrase in theo.v's argument to pin it. */
function selectionInAgainst() {
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  const host = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
  const body = host?.closest('.arg.against .body');
  if (!body) return null;
  const phrase = sel.toString().trim();
  if (phrase.length < 3) return null;
  return { phrase, turn: Number(body.closest('.arg').dataset.n), rect: range.getBoundingClientRect() };
}
function updatePop() {
  const s = selectionInAgainst();
  if (!s) { pop.hidden = true; return; }
  pop.hidden = false;
  pop.style.left = `${Math.max(12, Math.min(innerWidth - pop.offsetWidth - 12, s.rect.left + s.rect.width / 2 - pop.offsetWidth / 2))}px`;
  pop.style.top = `${Math.max(8, s.rect.top - pop.offsetHeight - 8)}px`;
  pop._sel = s;
}
document.addEventListener('selectionchange', () => requestAnimationFrame(updatePop));
addEventListener('scroll', () => { pop.hidden = true; }, { passive: true });
pop.addEventListener('pointerdown', e => e.preventDefault());
pop.addEventListener('click', () => {
  if (!pop._sel) return;
  addPin(pop._sel.turn, pop._sel.phrase);
  getSelection().removeAllRanges();
  pop.hidden = true;
  if (!root.classList.contains('notes-open')) toast('Pinned to your notes', 'Only you can see it.');
});

/* Each of theo.v's turns can also be pinned whole, by its first sentence. */
args.addEventListener('click', e => {
  const b = e.target.closest('button[data-pin]');
  if (!b) return;
  const li = b.closest('.arg');
  addPin(Number(li.dataset.n), firstSentence(li.querySelector('.body').textContent));
  if (!root.classList.contains('notes-open')) toast('Pinned to your notes', 'Only you can see it.');
});

/* Notes ready for a debate already under way: one point answered, one still open. */
function presetNotes(s) {
  pins = []; usedInDraft.clear();
  const theirs = s.turns.filter(t => t.side !== ME);
  if (theirs.length >= 3) {
    const older = theirs[theirs.length - 2], latest = theirs[theirs.length - 1];
    pins.push({ id: ++pinSeq, turn: older.n, text: firstSentence(older.text), done: true });
    pins.push({ id: ++pinSeq, turn: latest.n, text: firstSentence(latest.text), done: false });
    scratch.value = 'My line: thought is content that can be true or false, and combines.\nThey keep pointing at behaviour (crows, infants, bees). Ask each time: what is the content, and who could check it?\nTest: does a map work without a legend someone learned?';
  } else {
    scratch.value = '';
  }
  renderPins();
}

/* ---------- The record and its outline ---------- */
const name = side => (side === ME ? 'mara_k' : 'theo.v');
function argHTML(t, fresh) {
  const mine = t.side === ME;
  return `<li class="arg ${mine ? 'for' : 'against'}${fresh ? ' fresh' : ''}" id="turn-${t.n}" data-n="${t.n}">
    <p class="by"><b>${name(t.side)}</b><span>Turn ${t.n}</span>${mine ? '' : '<button type="button" class="pin-btn" data-pin>Pin to notes</button>'}</p>
    <p class="body">${escapeHTML(t.text)}</p>
  </li>`;
}

function renderOutline(s) {
  const words = t => t.text.split(/\s+/).slice(0, 7).join(' ') + '…';
  outlineList.innerHTML = s.turns.map(t => `<li class="${t.side === ME ? 'for' : 'against'}" data-n="${t.n}">
      <a href="#turn-${t.n}"><span class="o-n num">${t.n}</span><span class="o-t">${escapeHTML(words(t))}</span><span class="o-s num">${fmtClock(turnSeconds(t)).replace(/^0/, '')}</span></a>
    </li>`).join('') + (s.over ? '' : `<li class="next ${s.turn === ME ? 'for' : 'against'}"><span class="o-n num">${s.turns.length + 1}</span><span class="o-t">${s.turn === ME ? 'Your turn' : 'theo.v is writing'}</span></li>`);
  renderOutlineMarks();
  observeTurns();
}
function renderOutlineMarks() {
  const open = new Set(pins.filter(p => !p.done).map(p => p.turn));
  outlineList.querySelectorAll('li[data-n]').forEach(li => li.classList.toggle('pinned', open.has(Number(li.dataset.n))));
}
outlineList.addEventListener('click', e => {
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: motionAllowed() ? 'smooth' : 'auto', block: 'center' });
});

/* The outline follows what you're reading. */
let io = null;
function observeTurns() {
  io?.disconnect();
  io = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      outlineList.querySelectorAll('li').forEach(li => li.classList.toggle('here', li.dataset.n === en.target.dataset.n));
    }
  }, { rootMargin: '-45% 0px -45% 0px' });
  args.querySelectorAll('.arg[data-n]').forEach(el => io.observe(el));
}

/* How long your turns take, and how far your clock goes at that pace. */
function renderPace(s) {
  const mine = s.turns.filter(t => t.side === ME);
  if (mine.length < 2 || s.over) { pace.textContent = ''; return; }
  const avg = Math.round(mine.reduce((a, t) => a + turnSeconds(t), 0) / mine.length);
  const left = Math.floor(s.clocks[ME] / Math.max(avg, 1));
  pace.innerHTML = `Your turns take <span class="num">${fmtClock(avg).replace(/^0/, '')}</span> on average. At that pace your clock covers ${left === 0 ? 'less than one more' : left === 1 ? 'about one more' : `about ${left} more`}.`;
}

let shown = 0, lastState = null;
function render(s, change) {
  if (change === 'state') presetNotes(s);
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
  if (change === 'sent' && usedInDraft.size) {
    pins.forEach(p => { if (usedInDraft.has(p.id)) p.done = true; });
    usedInDraft.clear();
    renderPins();
  }
  if (change !== 'sending' && change !== 'quote') {
    renderOutline(s);
    renderPace(s);
    requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: motionAllowed() && change !== 'state' ? 'smooth' : 'auto' }));
  }
  lastState = s;
  tick(s);
}

function tick(s) {
  const t = s.over ? 0 : s.clocks[s.turn];
  mini.set({ disperse: -0.3 * (s.over ? 0 : Math.max(0, 1 - t / 30)) });
  root.classList.toggle('low', !s.over && s.turn === ME && s.clocks[ME] <= 20);
}

const { room } = mountRoom({ onRender: render, onTick: tick, resultUrl, agreeToEnd: !!FLOW });
text.addEventListener('focus', () => mini.setStyle({ speed: 0 }));
text.addEventListener('blur', () => mini.setStyle({ speed: 1 }));

if (ENTER) {
  playEntry($('veil'), () => {
    const r = miniEl.getBoundingClientRect();
    if (!r.width) return { x: innerWidth / 2, y: 90, r: 0 };
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: 25 * (r.width / 128) };
  }, { onDone: () => text.focus({ preventScroll: true }) });
}
flowButton('Skip to the result', () => room.respondEnd(true));
