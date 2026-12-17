import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML, fmtDelta, sparkPath } from '../shared/lab.js';
import { FIELD, topBarHTML, stateBar, tickLoaderHTML, ARENA } from '../shared/app.js';
import { RECENT, RESULT_LABEL, TOPICS, PLAYER } from '../shared/data.js';

mountSwitcher('history-a');
const $ = id => document.getElementById(id);
const body = $('body'), line = $('line');
$('top').innerHTML = topBarHTML('history');

/* The record has no void of its own: the singularity sits above the page and only its dust shows. */
const field = createSingularity($('cosmos'), { ...FIELD, glow: 0.4, dust: 0.14, speed: 0.2 });
const park = () => field.set({ x: innerWidth / 2, y: -900, radius: 300, fade: 1 }, true);
park();
addEventListener('resize', park);

/* ---------- Mock record: RECENT, then older debates down to early October ---------- */
const OPPS = [['ines_r', 1555], ['anselm', 1431], ['oskar.l', 1467], ['sana.q', 1491], ['priya.d', 1474], ['wren', 1612],
  ['lucan', 1450], ['kofi.a', 1520], ['june.h', null], ['esme', 1398], ['cato', 1533], ['talia', 1462]];
const MONTHS = ['Oct', 'Nov', 'Dec'];
let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const OLDER = [];
let day = 9, month = 2;
for (let i = 0; i < 42; i++) {
  day -= 1 + Math.floor(rnd() * 2);
  if (day < 1) { month -= 1; day += 30; }
  const [opponent, oppElo] = OPPS[(i * 5 + Math.floor(rnd() * 3)) % OPPS.length];
  const custom = oppElo === null;
  const r = rnd();
  const result = r < 0.56 ? 'won' : r < 0.9 ? 'lost' : r < 0.97 ? 'draw' : 'no-contest';
  // Older ranked debates, from before rating changes were recorded, have no change to show.
  const delta = custom || result === 'no-contest' ? (custom ? null : 0)
    : i > 33 ? undefined : result === 'won' ? 8 + Math.round(rnd() * 10) : result === 'lost' ? -(6 + Math.round(rnd() * 10)) : 0;
  OLDER.push({ when: `${day} ${MONTHS[month]}`, month, result, opponent, oppElo, mode: custom ? 'Custom' : 'Ranked', delta,
    proposition: TOPICS[(i * 7 + 3) % TOPICS.length].proposition, side: rnd() < 0.5 ? 'For' : 'Against' });
}
const ALL = [...RECENT.map((d, i) => ({ ...d, month: 2, side: i % 2 ? 'Against' : 'For' })), ...OLDER];
const PAGE = 20;

/* ---------- Head: your rating across your last 20 rated debates ---------- */
function lineHTML() {
  const v = PLAYER.history, w = 220, h = 48;
  const d = sparkPath(v, w, h, 3);
  const last = d.split(/[ML]/).filter(Boolean).pop().split(' ').map(Number);
  const change = v[v.length - 1] - v[0];
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Your rating over your last 20 rated debates, from ${v[0]} to ${v[v.length - 1]}">
      <line x1="0" x2="${w}" y1="${h - 0.5}" y2="${h - 0.5}" stroke="rgba(236,230,216,.13)"/>
      <path d="${d}" fill="none" stroke="#BDB7AA" stroke-width="1.25" stroke-linejoin="round"/>
      <rect x="${last[0] - 2.5}" y="${last[1] - 2.5}" width="5" height="5" fill="#ECE6D8"/>
    </svg>
    <figcaption><b class="num">${v[v.length - 1]}</b> <span class="num ${change > 0 ? 'up' : ''}">${fmtDelta(change)}</span> over your last 20 rated debates</figcaption>`;
}

/* ---------- Rows ---------- */
function deltaHTML(d) {
  if (d.mode === 'Custom') return `<span class="dl muted">Not rated</span>`;
  if (d.delta === undefined) return `<span class="dl muted" title="Debates before 15 December don’t record a rating change">–</span>`;
  return `<span class="dl num${d.delta > 0 ? ' up' : ''}">${fmtDelta(d.delta)}</span>`;
}
function rowHTML(d) {
  const judged = d.result !== 'no-contest';
  const opp = `<b>${escapeHTML(d.opponent)}</b>${d.oppElo ? ` <span class="num">${d.oppElo}</span>` : ''}`;
  const meta = `You ${d.side === 'For' ? 'for' : 'against'}, ${opp} ${d.side === 'For' ? 'against' : 'for'}. ${d.mode === 'Custom' ? 'Private' : 'Ranked'}.`;
  const inner = `
    <span class="dt">${d.when}</span>
    <span class="what"><span class="pr">${escapeHTML(d.proposition)}</span><span class="mt">${meta}</span></span>
    <span class="res r-${d.result}">${RESULT_LABEL[d.result]}</span>
    ${deltaHTML(d)}
    <span class="go">${judged ? 'Read the judgment' : 'Not judged'}</span>`;
  return judged
    ? `<li><a class="row" href="../judge-a/index.html${d.result === 'draw' ? '?state=draw' : ''}">${inner}</a></li>`
    : `<li><div class="row nc" title="The judge couldn’t reach a verdict, so the debate ended without a result">${inner}</div></li>`;
}
const MONTH_NAME = ['October', 'November', 'December'];
function listHTML(items) {
  let out = '', m = null;
  for (const d of items) {
    if (d.month !== m) { if (m !== null) out += '</ol>'; m = d.month; out += `<h2 class="mo">${MONTH_NAME[m]} 2026</h2><ol class="rec">`; }
    out += rowHTML(d);
  }
  return out + '</ol>';
}

const STATES = [
  { id: 'list', label: 'First 20' },
  { id: 'more', label: 'Loading more' },
  { id: 'more-error', label: 'More didn’t load' },
  { id: 'end', label: 'All loaded' },
  { id: 'loading', label: 'Loading' },
  { id: 'empty', label: 'No debates yet' },
  { id: 'error', label: 'Couldn’t load' },
];
let shown = PAGE, timer = 0;

function footHTML(kind) {
  if (kind === 'end') return `<p class="foot-end">That’s every debate you’ve finished. ${ALL.length} in all.</p>`;
  const busy = kind === 'more';
  return `<div class="foot">
    ${kind === 'more-error' ? `<p class="err">The next 20 didn’t load. Check your connection and try again.</p>` : ''}
    <button class="btn btn-secondary" type="button" data-act="more"${busy ? ' aria-busy="true" disabled' : ''}>
      ${busy ? `${tickLoaderHTML('Loading 20 more')} Loading 20 more` : kind === 'more-error' ? 'Try again' : 'Show 20 more'}</button>
    <span class="count">Showing ${shown} of ${ALL.length}</span></div>`;
}

function render(kind) {
  body.innerHTML = listHTML(ALL.slice(0, shown)) + footHTML(kind);
}

function show(id) {
  clearTimeout(timer);
  line.innerHTML = '';
  if (id === 'loading') {
    body.innerHTML = `<div class="loading">${tickLoaderHTML('Loading your debates')}<span>Loading your debates</span></div>
      <ol class="rec skeleton" aria-hidden="true">${Array.from({ length: 6 }, (_, i) =>
        `<li><div class="row"><span class="dt"><span class="skel" style="width:3em"></span></span>
          <span class="what"><span class="skel" style="width:${14 + (i * 7 % 9)}em;height:1.1em"></span><span class="skel" style="width:12em;margin-top:.5rem"></span></span>
          <span class="res"><span class="skel" style="width:2.6em"></span></span><span class="dl"><span class="skel" style="width:2em"></span></span><span class="go"></span></div></li>`).join('')}</ol>`;
    return;
  }
  if (id === 'empty') {
    body.innerHTML = `<div class="empty"><p>No finished debates yet.</p>
      <small>Debates you finish appear here with the judge’s verdict and your rating change.</small>
      <a class="btn btn-primary" href="${ARENA}">Play one from the arena</a></div>`;
    return;
  }
  if (id === 'error') {
    body.innerHTML = `<div class="empty"><p>Your history didn’t load.</p>
      <small>Check your connection, then reload. Finished debates are kept, so nothing is lost.</small>
      <button class="btn btn-secondary" type="button" data-act="reload">Reload</button></div>`;
    return;
  }
  line.innerHTML = lineHTML();
  shown = id === 'list' ? PAGE : id === 'end' ? ALL.length : PAGE;
  render(id);
  if (id !== 'list' && !bar.fromUrl && id !== 'end') body.querySelector('.foot')?.scrollIntoView({ block: 'end' });
}

body.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'reload') { bar.set('loading'); show('loading'); timer = setTimeout(() => { bar.set('list'); show('list'); }, 1200); }
  if (b.dataset.act === 'more') {
    const y = scrollY;
    render('more'); bar.set('more'); scrollTo(0, y);
    timer = setTimeout(() => {
      shown = Math.min(ALL.length, shown + PAGE);
      const done = shown >= ALL.length;
      render(done ? 'end' : 'list'); scrollTo(0, y);
      bar.set(done ? 'end' : 'list');
    }, 1100);
  }
});

const bar = stateBar(STATES, show, { initial: 'list' });
