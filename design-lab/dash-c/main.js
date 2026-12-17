import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, fmtClock, mockSearch, sparkPath, fmtDelta, inviteCode, escapeHTML } from '../shared/lab.js';
import { TOPICS, CATEGORIES, PLAYER, RECENT, RESULT_LABEL } from '../shared/data.js';

mountSwitcher('dash-c');

/* Masthead */
const mark = createSingularity(document.querySelector('.mark'), {
  glow: 0.1, core: 0.9, halftone: 1, dot: 2.2, dust: 0, lens: 0.1, spread: 0.3, warp: 0.02, animate: false, maxDpr: 2,
});
mark.set({ x: 17, y: 17, radius: 8 }, true);
document.getElementById('date').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
document.getElementById('handle').textContent = PLAYER.username;
document.getElementById('chip-elo').textContent = PLAYER.elo;
document.getElementById('avatar').textContent = PLAYER.initials;

/* Lead: the proposition of the day */
const lead = TOPICS.find(t => t.proposition === 'Language is a necessary condition for thought.');
document.getElementById('lead-prop').textContent = lead.proposition;
document.getElementById('lead-q').textContent = lead.question;
document.getElementById('lead-meta').textContent = `From ${lead.category}. Ranked, five minutes each. You will be matched with someone near your rating who takes the other side.`;

const status = document.getElementById('lead-status');
const acts = document.getElementById('lead-acts');
let cancel = null;
function startSearch(side, prop) {
  cancel?.();
  const other = side === 'for' ? 'against it' : side === 'against' ? 'for it' : 'the other side';
  status.innerHTML = `<span>Looking for someone to argue ${other}.</span> <span class="num" id="el">00:00</span> <button type="button" id="cx">Cancel</button>`;
  acts.querySelectorAll('button').forEach(b => (b.disabled = true));
  status.querySelector('#cx').addEventListener('click', () => { cancel?.(); done('Search cancelled.'); });
  cancel = mockSearch({
    onTick: s => { const e = status.querySelector('#el'); if (e) e.textContent = fmtClock(s); },
    onFound: o => done(`Matched with ${o.name}, rated ${o.elo}. The debate on “${prop}” would open now.`),
  });
}
function done(msg) {
  status.textContent = msg;
  acts.querySelectorAll('button').forEach(b => (b.disabled = false));
}
acts.addEventListener('click', e => {
  const b = e.target.closest('button[data-side]');
  if (b) startSearch(b.dataset.side, lead.proposition);
});

/* Standing, written as sentences */
document.getElementById('elo').textContent = PLAYER.elo;
document.getElementById('spark').innerHTML = `<path d="${sparkPath(PLAYER.history, 240, 40)}"/>`;
const rated = PLAYER.wins + PLAYER.losses + PLAYER.ties;
document.getElementById('standing-prose').innerHTML =
  `Up ${PLAYER.weekDelta} this week, and ${PLAYER.rank}th on the <a href="#">leaderboard</a>. You have won ${PLAYER.wins} of ${rated} rated debates; your strongest field is ${PLAYER.bestCategory.toLowerCase().replace('&', 'and')}.`;
const left = PLAYER.dailyLimit - PLAYER.debatesToday;
document.getElementById('allowance').innerHTML = `${left} of your ${PLAYER.dailyLimit} free ranked debates remain today. <a href="#">Unlimited debates</a> are part of Premium.`;
document.getElementById('quick').addEventListener('click', () => {
  const t = TOPICS[Math.floor(Math.random() * TOPICS.length)];
  window.scrollTo({ top: 0, behavior: 'smooth' });
  startSearch('either', t.proposition);
});

/* Propositions by field: an accessible tab set */
const tabs = document.getElementById('tabs');
const panel = document.getElementById('tabpanel');
const list = document.getElementById('prop-list');
const SHORT = { 'Philosophy & Ethics': 'Ethics', 'Society & Politics': 'Politics', 'Technology & Future': 'Technology',
  'Environment & Science': 'Science', 'Human Experience & Culture': 'Human experience', 'Linguistics & Philosophy of Language': 'Language' };
tabs.innerHTML = CATEGORIES.map((c, i) => `
  <button type="button" role="tab" id="tab-${i}" aria-controls="tabpanel" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" title="${escapeHTML(c)}">${SHORT[c]}</button>`).join('');
function show(i) {
  tabs.querySelectorAll('[role="tab"]').forEach((t, j) => { t.setAttribute('aria-selected', String(j === i)); t.tabIndex = j === i ? 0 : -1; });
  panel.setAttribute('aria-labelledby', `tab-${i}`);
  list.innerHTML = TOPICS.filter(t => t.category === CATEGORIES[i]).map(t => `
    <li>
      <p class="p">${escapeHTML(t.proposition)}<span class="q">${escapeHTML(t.question)}</span></p>
      <span class="acts">
        <button class="textlink" type="button" data-prop="${escapeHTML(t.proposition)}" data-side="for">Argue for</button>
        <button class="textlink" type="button" data-prop="${escapeHTML(t.proposition)}" data-side="against">Argue against</button>
      </span>
    </li>`).join('');
}
show(0);
tabs.addEventListener('click', e => {
  const b = e.target.closest('[role="tab"]');
  if (b) show([...tabs.children].indexOf(b));
});
tabs.addEventListener('keydown', e => {
  const items = [...tabs.children];
  const i = items.indexOf(document.activeElement);
  if (i < 0) return;
  const n = e.key === 'ArrowRight' ? (i + 1) % items.length : e.key === 'ArrowLeft' ? (i - 1 + items.length) % items.length : null;
  if (n === null) return;
  e.preventDefault(); show(n); items[n].focus();
});
list.addEventListener('click', e => {
  const b = e.target.closest('button[data-prop]');
  if (!b) return;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.getElementById('lead-prop').textContent = b.dataset.prop;
  const t = TOPICS.find(x => x.proposition === b.dataset.prop);
  document.getElementById('lead-q').textContent = t.question;
  document.getElementById('lead-meta').textContent = `From ${t.category}. Ranked, five minutes each.`;
  lead.proposition = t.proposition;
  startSearch(b.dataset.side, t.proposition);
});

/* Archive */
document.getElementById('entries').innerHTML = RECENT.map(r => {
  const rating = r.result === 'no-contest' ? 'ratings unchanged'
    : r.delta === null ? 'unrated' : `rating <span class="num">${fmtDelta(r.delta)}</span>`;
  return `
  <li>
    <span class="when">${r.when}</span>
    <p class="line"><b>${RESULT_LABEL[r.result]}</b> against ${r.opponent}${r.oppElo ? ` (${r.oppElo})` : ''}, ${r.mode.toLowerCase()}, ${rating}.</p>
    <p class="p">${escapeHTML(r.proposition)}</p>
    ${r.excerpt ? `<blockquote>${escapeHTML(r.excerpt)}</blockquote><a href="#">Read the judgment</a>`
      : '<p class="note">The judge could not reach a decision after three attempts, so the debate was recorded as no contest.</p>'}
  </li>`;
}).join('');

/* Invite (mock) */
const form = document.getElementById('invite-form');
const result = document.getElementById('inv-result');
form.addEventListener('submit', e => {
  e.preventDefault();
  const code = inviteCode();
  result.innerHTML = `<code>${location.host}/custom-game/${code}</code><button class="btn btn-secondary" type="button" id="copy">Copy link</button>`;
  result.querySelector('#copy').addEventListener('click', ev => {
    navigator.clipboard?.writeText(`${location.origin}/custom-game/${code}`).catch(() => {});
    ev.currentTarget.textContent = 'Copied';
  });
});
