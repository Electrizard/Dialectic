import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, fmtClock, fmtDelta, escapeHTML } from '../shared/lab.js';
import { CATEGORIES, TOPICS, PLAYER } from '../shared/data.js';
import { segmented, formHTML, allowanceHTML, recentHTML, wireInvite, matchmaker } from '../shared/dash.js';

mountSwitcher('dash-e');

/* Right column */
document.getElementById('avatar').textContent = PLAYER.initials;
document.querySelector('.handle').textContent = PLAYER.username;
document.getElementById('rank').textContent = `${PLAYER.rank}th on the leaderboard`;
document.getElementById('elo').textContent = PLAYER.elo;
document.getElementById('elo-sub').innerHTML = `<b class="up">${fmtDelta(PLAYER.weekDelta)}</b> this week, ${PLAYER.wins} won, ${PLAYER.losses} lost, ${PLAYER.ties} drawn.`;
document.getElementById('form').innerHTML = formHTML();
document.getElementById('allow').innerHTML = allowanceHTML();
document.getElementById('allow-note').innerHTML = `${PLAYER.dailyLimit - PLAYER.debatesToday} of ${PLAYER.dailyLimit} free ranked debates left today. <a href="#">Go unlimited</a>`;
document.getElementById('recent').innerHTML = recentHTML(3);
segmented(document.getElementById('time'));
wireInvite(document.getElementById('invite'));

/* Docket */
const SHORT = { 'Philosophy & Ethics': 'Ethics', 'Society & Politics': 'Politics', 'Technology & Future': 'Technology',
  'Environment & Science': 'Science', 'Human Experience & Culture': 'Culture', 'Linguistics & Philosophy of Language': 'Language' };
const fieldsEl = document.getElementById('fields');
fieldsEl.innerHTML = [['', 'All'], ...CATEGORIES.map(c => [c, SHORT[c]])].map(([c, label], i) =>
  `<button class="chip" type="button" role="tab" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-cat="${escapeHTML(c)}" title="${escapeHTML(c || 'All fields')}">${label}</button>`).join('');
const propsEl = document.getElementById('props');
let choice = { topic: null, side: 'either' };   // topic null means quick play

function renderDocket(cat) {
  const list = TOPICS.filter(t => !cat || t.category === cat);
  propsEl.innerHTML = `
    <li class="prop quick ${choice.topic ? '' : 'on'}">
      <div><span class="p">Quick play</span><span class="c">Dialectic chooses the proposition and your side</span></div>
      <div class="prop-actions"><button type="button" data-quick aria-pressed="${!choice.topic}">Choose for me</button></div>
    </li>` + list.map(t => {
    const on = choice.topic === t;
    return `<li class="prop ${on ? 'on' : ''}">
      <div><span class="p">${escapeHTML(t.proposition)}</span>${cat ? '' : `<span class="c">${escapeHTML(t.category)}</span>`}</div>
      <div class="prop-actions" role="group" aria-label="Your side on: ${escapeHTML(t.proposition)}">
        <button type="button" data-prop="${escapeHTML(t.proposition)}" data-side="for" aria-pressed="${on && choice.side === 'for'}">For</button>
        <button type="button" data-prop="${escapeHTML(t.proposition)}" data-side="against" aria-pressed="${on && choice.side === 'against'}">Against</button>
      </div>
    </li>`;
  }).join('');
}
let cat = '';
renderDocket(cat);
fieldsEl.addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  fieldsEl.querySelectorAll('.chip').forEach(x => { x.setAttribute('aria-selected', String(x === b)); x.tabIndex = x === b ? 0 : -1; });
  cat = b.dataset.cat; renderDocket(cat);
});
fieldsEl.addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  const chips = [...fieldsEl.children];
  const i = chips.indexOf(document.activeElement);
  const next = chips[(i + (e.key === 'ArrowRight' ? 1 : chips.length - 1)) % chips.length];
  next.focus(); next.click();
});
propsEl.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || mm.state !== 'idle') return;
  if (b.dataset.quick !== undefined) choice = { topic: null, side: 'either' };
  else choice = { topic: TOPICS.find(t => t.proposition === b.dataset.prop), side: b.dataset.side };
  renderDocket(cat);
  render();
});

/* The void */
const voidBtn = document.getElementById('void');
const field = createSingularity(document.querySelector('.backdrop'), {
  tint: '#4C8E9B', base: '#01070A', glow: 0.72, halftone: 0.85, dot: 5, dust: 0.6, lens: 0.4, spread: 0.25, warp: 0.03,
});
let mode = 'idle';
function size() {
  const core = voidBtn.parentElement;
  const d = innerWidth <= 760 ? null : Math.min(core.clientWidth * 0.84, (innerHeight - 76) * 0.72, 640);
  if (d) voidBtn.style.setProperty('--d', `${d}px`);
  place(true);
}
function place(immediate = false) {
  const r = voidBtn.getBoundingClientRect();
  const R = r.width / 2;
  const s = mode === 'searching' ? { radius: R * 0.9, disperse: -0.28 } : mode === 'found' ? { radius: R * 1.04, disperse: 0 } : { radius: R, disperse: 0 };
  field.setStyle({ spread: Math.min(0.3, 50 / R) });
  field.set({ x: r.left + R, y: r.top + R, dissolve: 0, fade: 1, ...s }, immediate);
}
addEventListener('resize', size);
addEventListener('scroll', () => place(true), { passive: true });
voidBtn.addEventListener('pointerenter', () => mode === 'idle' && field.setStyle({ glow: 0.92 }));
voidBtn.addEventListener('pointerleave', () => field.setStyle({ glow: 0.72 }));

const vMode = document.getElementById('v-mode'), vProp = document.getElementById('v-prop'), vSub = document.getElementById('v-sub');
const vCta = document.getElementById('v-cta'), vMeta = document.getElementById('v-meta'), cancelBtn = document.getElementById('cancel');
const SIDE = { for: 'You argue for', against: 'You argue against', either: 'Either side' };
function render(detail) {
  voidBtn.classList.toggle('chosen', !!choice.topic && mode === 'idle');
  voidBtn.setAttribute('aria-busy', String(mode === 'searching'));
  cancelBtn.hidden = mode !== 'searching';
  if (mode === 'searching') {
    vMode.textContent = 'Searching';
    vProp.textContent = `Opponents near ${PLAYER.elo}`;
    vSub.textContent = choice.topic ? choice.topic.proposition : 'Quick play';
    vCta.textContent = 'Searching'; vMeta.textContent = fmtClock(detail?.seconds ?? 0);
  } else if (mode === 'found') {
    vMode.textContent = detail.name; vProp.textContent = `Rated ${detail.elo}`; vSub.textContent = 'Opening the debate.';
    vCta.textContent = 'Matched'; vMeta.textContent = '';
  } else if (choice.topic) {
    vMode.textContent = SIDE[choice.side]; vProp.textContent = choice.topic.proposition; vSub.textContent = choice.topic.category;
    vCta.textContent = 'Find an opponent'; vMeta.textContent = '05:00 each';
  } else {
    vMode.textContent = 'Ranked'; vProp.textContent = 'Quick play';
    vSub.textContent = 'Dialectic chooses the proposition and your side. Or pick one from the docket.';
    vCta.textContent = 'Find an opponent'; vMeta.textContent = '05:00 each';
  }
}
const mm = matchmaker((state, detail) => { mode = state; render(detail); place(); });
voidBtn.addEventListener('click', () => mm.start());
cancelBtn.addEventListener('click', () => { mm.cancel(); voidBtn.focus(); });

render();
size();
