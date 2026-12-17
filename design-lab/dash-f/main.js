import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, fmtClock, fmtDelta, escapeHTML } from '../shared/lab.js';
import { CATEGORIES, TOPICS, FEATURED, PLAYER, LEADERBOARD } from '../shared/data.js';
import { segmented, formHTML, allowanceHTML, recentHTML, wireInvite, matchmaker } from '../shared/dash.js';

mountSwitcher('dash-f');

/* Corners */
document.getElementById('avatar').textContent = PLAYER.initials;
document.querySelector('.handle').textContent = PLAYER.username;
document.getElementById('elo').textContent = PLAYER.elo;
document.getElementById('elo-sub').innerHTML = `<b class="up">${fmtDelta(PLAYER.weekDelta)}</b> this week. ${PLAYER.wins} won, ${PLAYER.losses} lost.`;
document.getElementById('form').innerHTML = formHTML();
document.getElementById('recent').innerHTML = recentHTML(3);
document.getElementById('board').innerHTML = LEADERBOARD.slice(1, 6).map(x => `
  <li class="${x.you ? 'you' : ''}"><span class="num">${x.rank}</span><span>${x.name}</span><span class="num">${x.elo}</span></li>`).join('');
document.getElementById('allow').innerHTML = allowanceHTML();
document.getElementById('allow-note').innerHTML = `${PLAYER.dailyLimit - PLAYER.debatesToday} of ${PLAYER.dailyLimit} free ranked debates left today. <a href="#">Go unlimited</a>`;
segmented(document.getElementById('time'));
wireInvite(document.getElementById('invite'));

/* The carousel of propositions inside the void */
const SHORT = { 'Philosophy & Ethics': 'Ethics', 'Society & Politics': 'Politics', 'Technology & Future': 'Technology',
  'Environment & Science': 'Science', 'Human Experience & Culture': 'Culture', 'Linguistics & Philosophy of Language': 'Language' };
const catsEl = document.getElementById('cats');
catsEl.innerHTML = [['', 'All fields'], ...CATEGORIES.map(c => [c, SHORT[c]])].map(([c, l], i) =>
  `<button class="chip" type="button" aria-pressed="${i === 0}" data-cat="${escapeHTML(c)}" title="${escapeHTML(c || 'All fields')}">${l}</button>`).join('');
let list = TOPICS, idx = TOPICS.indexOf(FEATURED[0]), quick = false;
const iCat = document.getElementById('i-cat'), iProp = document.getElementById('i-prop'), iCount = document.getElementById('i-count');
const sideEl = document.getElementById('i-side'), go = document.getElementById('go'), iMeta = document.getElementById('i-meta');
const ring = document.getElementById('ring');
let side = 'either';

function show() {
  if (quick) {
    iCat.textContent = 'Quick play';
    iProp.textContent = 'Dialectic chooses the proposition and your side.';
    iCount.textContent = '';
    sideEl.hidden = true;
  } else {
    const t = list[idx];
    iCat.textContent = t.category;
    iProp.textContent = t.proposition;
    iCount.textContent = `${idx + 1} of ${list.length}`;
    sideEl.hidden = false;
  }
}
function step(d) {
  if (mm.state !== 'idle') return;
  quick = false;
  idx = (idx + d + list.length) % list.length;
  show();
}
document.getElementById('prev').addEventListener('click', () => step(-1));
document.getElementById('next').addEventListener('click', () => step(1));
addEventListener('keydown', e => {
  if (e.target.closest('input, textarea')) return;
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
});
segmented(catsEl, b => {
  const cur = list[idx];
  list = b.dataset.cat ? TOPICS.filter(t => t.category === b.dataset.cat) : TOPICS;
  idx = Math.max(0, list.indexOf(cur));
  quick = false;
  show();
});
segmented(sideEl, b => { side = b.dataset.side; });
document.getElementById('quick').addEventListener('click', () => { quick = true; show(); go.focus(); });

/* The field */
const field = createSingularity(document.querySelector('.backdrop'), {
  tint: '#3A4FB8', base: '#02030F', glow: 0.75, halftone: 0.85, dot: 5, dust: 0.65, lens: 0.42, spread: 0.25, warp: 0.03,
});
let mode = 'idle';
function size() {
  if (innerWidth > 760) {
    const wide = innerWidth > 1240;
    const d = wide ? Math.min(innerWidth * 0.4, (innerHeight - 76 - 150) * 0.95, 720) : Math.min(innerWidth * 0.74, 640);
    ring.style.setProperty('--d', `${d}px`);
  }
  place(true);
}
function place(immediate = false) {
  const r = ring.getBoundingClientRect();
  const R = r.width / 2;
  const s = mode === 'searching' ? { radius: R * 0.92, disperse: -0.26 } : mode === 'found' ? { radius: R * 1.03, disperse: 0 } : { radius: R, disperse: 0 };
  field.setStyle({ spread: Math.min(0.3, 54 / R) });
  field.set({ x: r.left + R, y: r.top + R, dissolve: 0, fade: 1, ...s }, immediate);
}
addEventListener('resize', size);
addEventListener('scroll', () => place(true), { passive: true });

const SIDE = { for: 'arguing for', against: 'arguing against', either: 'on either side' };
const mm = matchmaker((state, d) => {
  mode = state;
  ring.classList.toggle('busy', state !== 'idle');
  go.setAttribute('aria-busy', String(state === 'searching'));
  if (state === 'searching') {
    go.textContent = 'Cancel search';
    iMeta.textContent = `Searching near ${PLAYER.elo}, ${SIDE[quick ? 'either' : side]}. ${fmtClock(d.seconds)}`;
  } else if (state === 'found') {
    go.textContent = 'Matched';
    iMeta.innerHTML = `Opponent: <b>${d.name}</b>, rated ${d.elo}. Opening the debate.`;
  } else {
    go.textContent = 'Find an opponent';
    iMeta.textContent = 'Ranked, five minutes each';
  }
  place();
});
go.addEventListener('click', () => (mm.state === 'searching' ? mm.cancel() : mm.start()));
ring.addEventListener('pointerenter', () => mode === 'idle' && field.setStyle({ glow: 0.92 }));
ring.addEventListener('pointerleave', () => field.setStyle({ glow: 0.75 }));

show();
size();
