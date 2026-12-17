import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, fmtClock, mockSearch, sparkPath, fmtDelta, inviteCode, escapeHTML } from '../shared/lab.js';
import { TOPICS, CATEGORIES, FEATURED, PLAYER, RECENT, RESULT_LABEL } from '../shared/data.js';

mountSwitcher('dash-a');

/* Header and rating */
document.getElementById('chip-elo').textContent = PLAYER.elo;
document.getElementById('initials').textContent = PLAYER.initials;
document.getElementById('elo').textContent = PLAYER.elo;
document.getElementById('delta').textContent = `${fmtDelta(PLAYER.weekDelta)} this week`;
const spark = document.getElementById('spark');
const pts = PLAYER.history;
spark.innerHTML = `<path d="${sparkPath(pts, 280, 56)}"/>`;
const rated = PLAYER.wins + PLAYER.losses + PLAYER.ties;
document.getElementById('stats').innerHTML = `
  <div><dt>Leaderboard</dt><dd>${PLAYER.rank}th</dd></div>
  <div><dt>Rated debates</dt><dd>${rated}</dd></div>
  <div><dt>Won</dt><dd>${PLAYER.wins}</dd></div>
  <div><dt>Lost, drawn</dt><dd>${PLAYER.losses}, ${PLAYER.ties}</dd></div>`;

const plate = createSingularity(document.querySelector('.rating-plate'), {
  glow: 0.05, core: 0.7, halftone: 1, dot: 4, dust: 0.0, lens: 0.1, spread: 0.24, warp: 0.02, animate: false,
});
plate.set({ x: 120, y: 120, radius: 46 }, true);

/* Daily allowance */
const left = PLAYER.dailyLimit - PLAYER.debatesToday;
document.getElementById('allowance').innerHTML = `
  <span class="boxes" aria-hidden="true">${Array.from({ length: PLAYER.dailyLimit }, (_, i) => `<i class="${i < PLAYER.debatesToday ? 'used' : ''}"></i>`).join('')}</span>
  <span>${left} of ${PLAYER.dailyLimit} free ranked debates left today.</span>
  <a href="#">Get unlimited debates</a>`;

/* Segmented controls */
function segmented(el, onChange) {
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    onChange?.(b);
  });
}
const kindEl = document.getElementById('ranked-kind');
const setKind = kind => {
  kindEl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.kind === kind)));
  document.getElementById('panel-quick').hidden = kind !== 'quick';
  document.getElementById('panel-choose').hidden = kind !== 'choose';
};
segmented(kindEl, b => setKind(b.dataset.kind));
const sideEl = document.getElementById('ranked-side');
segmented(sideEl);
segmented(document.getElementById('custom-time'));

const propSel = document.getElementById('ranked-prop');
propSel.innerHTML = CATEGORIES.map(cat => `<optgroup label="${escapeHTML(cat)}">${
  TOPICS.filter(t => t.category === cat).map(t => `<option>${escapeHTML(t.proposition)}</option>`).join('')}</optgroup>`).join('');

/* Matchmaking (mock) */
const search = document.getElementById('search');
let cancel = null;
function idle() {
  search.innerHTML = '<button class="btn btn-primary" type="button" id="find">Find an opponent</button>';
  search.querySelector('#find').addEventListener('click', start);
}
function start() {
  const choose = !document.getElementById('panel-choose').hidden;
  const prop = choose ? propSel.value : null;
  search.innerHTML = `
    <div class="searching" role="status">
      <p><span class="pulse" aria-hidden="true"></span>Looking for an opponent near ${PLAYER.elo} <span class="num" id="elapsed">00:00</span>
        <small>${prop ? escapeHTML(prop) : 'Any proposition, any side'}</small></p>
      <button class="btn btn-quiet" type="button" id="cancel">Cancel</button>
    </div>`;
  search.querySelector('#cancel').addEventListener('click', () => { cancel?.(); idle(); search.querySelector('#find').focus(); });
  cancel = mockSearch({
    onTick: s => { const e = search.querySelector('#elapsed'); if (e) e.textContent = fmtClock(s); },
    onFound: o => {
      search.innerHTML = `<p class="found" role="status">Matched with ${o.name}, rated ${o.elo}. Opening the debate.</p>`;
      setTimeout(idle, 3200);
    },
  });
}
idle();

/* Custom invite (mock) */
const invite = document.getElementById('invite');
document.getElementById('create-invite').addEventListener('click', () => {
  const code = inviteCode();
  invite.innerHTML = `
    <div class="link-row">
      <code>${location.host}/custom-game/${code}</code>
      <button class="btn btn-secondary" type="button" id="copy">Copy link</button>
    </div>
    <small>The link works for 24 hours. The debate starts when your friend joins.</small>`;
  invite.querySelector('#copy').addEventListener('click', e => {
    navigator.clipboard?.writeText(`${location.origin}/custom-game/${code}`).catch(() => {});
    e.currentTarget.textContent = 'Copied';
  });
});

/* Propositions with category filter */
const filters = document.getElementById('filters');
const SHORT = { 'Philosophy & Ethics': 'Ethics', 'Society & Politics': 'Politics', 'Technology & Future': 'Technology',
  'Environment & Science': 'Science', 'Human Experience & Culture': 'Culture', 'Linguistics & Philosophy of Language': 'Language' };
filters.innerHTML = ['Featured', ...CATEGORIES].map((c, i) =>
  `<button type="button" aria-pressed="${i === 0}" data-cat="${escapeHTML(c)}" title="${escapeHTML(c)}">${SHORT[c] || c}</button>`).join('');
const rows = document.getElementById('prop-rows');
function renderRows(cat) {
  const list = cat === 'Featured' ? FEATURED : TOPICS.filter(t => t.category === cat);
  rows.innerHTML = list.map(t => `
    <li>
      <p class="p">${escapeHTML(t.proposition)}<span class="c">${escapeHTML(t.category)}</span></p>
      <span class="acts">
        <button class="btn btn-secondary" type="button" data-prop="${escapeHTML(t.proposition)}" data-side="affirm" aria-label="Affirm: ${escapeHTML(t.proposition)}">Affirm</button>
        <button class="btn btn-secondary" type="button" data-prop="${escapeHTML(t.proposition)}" data-side="negate" aria-label="Negate: ${escapeHTML(t.proposition)}">Negate</button>
      </span>
    </li>`).join('');
}
renderRows('Featured');
segmented(filters, b => renderRows(b.dataset.cat));
rows.addEventListener('click', e => {
  const b = e.target.closest('button[data-prop]');
  if (!b) return;
  setKind('choose');
  propSel.value = b.dataset.prop;
  sideEl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.side === b.dataset.side)));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.getElementById('find')?.focus({ preventScroll: true });
});

/* Recent debates */
document.getElementById('recent-rows').innerHTML = RECENT.map(r => {
  const dcls = r.delta > 0 ? 'up' : r.delta === null || r.delta === 0 ? 'flat' : '';
  return `
    <li>
      <span class="res ${r.result}">${RESULT_LABEL[r.result]}</span>
      <span class="opp">${r.opponent}${r.oppElo ? ` <span class="num">${r.oppElo}</span>` : ''}</span>
      <span class="d num ${dcls}">${r.result === 'no-contest' ? 'Unrated' : fmtDelta(r.delta)}</span>
      <span class="when">${r.when}</span>
      <span class="p">${escapeHTML(r.proposition)}</span>
      ${r.result === 'no-contest'
        ? '<span class="note">The judge could not reach a decision. Ratings unchanged.</span>'
        : '<a href="#">Read the judgment</a>'}
    </li>`;
}).join('');
