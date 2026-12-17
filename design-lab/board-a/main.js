import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML } from '../shared/lab.js';
import { FIELD, topBarHTML, stateBar, tickLoaderHTML, ARENA } from '../shared/app.js';
import { ME, PLAYER } from '../shared/data.js';

mountSwitcher('board-a');
const $ = id => document.getElementById(id);
const body = $('body'), standing = $('standing');
$('top').innerHTML = topBarHTML('leaderboard');

/* The page is a quiet ruled list. The one void on it marks where you stand, beside your rank. */
const field = createSingularity($('cosmos'), { ...FIELD, glow: 0.5, dust: 0.14, speed: 0.2, halftone: 0.4 });
function place() {
  const m = standing.querySelector('.st-void');
  // Without a rank there is nothing to mark: the void sits above the page and only its dust shows.
  if (!m) { field.set({ x: innerWidth / 2, y: -900, radius: 300, fade: 1 }, true); return; }
  const r = m.getBoundingClientRect();
  field.setStyle({ spread: 0.18 });
  field.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width / 2, fade: 1 }, true);
}
addEventListener('resize', place);
addEventListener('scroll', place, { passive: true });

/* Mock players: the real view returns the top 50 plus your own row, public fields only. */
const NAMES = ['ines_r', 'hal.okafor', 'wren', 'd.marchetti', 'q_lindqvist', 'sofia.b', 'renata', 'kofi.a', 'elsbeth', 'tomasz',
  'yui.m', 'aurelio', 'nadia.k', 'b.oyelaran', 'pell', 'clem.v', 'iris_w', 'mateus', 'ojas', 'lior.s',
  'agnes.t', 'farid', 'h.nakamura', 'cato', 'margit', 'rui.p', 'esme', 'jonas.e', 'talia', 'vik.r',
  'odile', 'benedikt', 'marisol', 'theo.v', 'oskar.l', 'sana.q', ME.name, 'anselm', 'priya.d', 'lucan', 'mirela',
  'zeno.k', 'ada_f', 'percival', 'noor', 'g.adeyemi', 'helka', 'ruth.l', 'sorin', 'imke'];
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PLAYERS = NAMES.map((name, i) => {
  if (name === ME.name) return { rank: i + 1, name, elo: ME.elo, w: PLAYER.wins, l: PLAYER.losses, d: PLAYER.ties, you: true };
  const elo = Math.round(1842 - i * 10.2 - rnd() * 4);
  const n = 8 + Math.round(rnd() * 90);
  const w = Math.round(n * (0.72 - i * 0.006 + (rnd() - 0.5) * 0.08));
  const d = Math.round(rnd() * 4);
  return { rank: i + 1, name, elo, w, l: Math.max(0, n - w - d), d };
});
// Keep the neighbours around you in the order the dashboard already shows.
Object.assign(PLAYERS[33], { elo: 1502 }); Object.assign(PLAYERS[34], { elo: 1497 });
Object.assign(PLAYERS[35], { elo: 1491 }); Object.assign(PLAYERS[37], { elo: 1479 }); Object.assign(PLAYERS[38], { elo: 1474 });
PLAYERS.forEach((p, i) => { p.rank = i + 1; });
const TOTAL = 214;

const pct = p => `${Math.round((100 * p.w) / Math.max(1, p.w + p.l + p.d))}%`;
const ord = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

function row(p) {
  return `<tr${p.you ? ' class="you" id="you"' : ''}>
    <td class="rk num">${p.rank}</td>
    <th scope="row" class="pl">${escapeHTML(p.name)}${p.you ? ' <span class="you-tag">(you)</span>' : ''}<span class="rec-m">${p.w}–${p.l}–${p.d}</span></th>
    <td class="el num">${p.elo}</td>
    <td class="rec num">${p.w}–${p.l}–${p.d}</td>
    <td class="wr num">${pct(p)}</td>
  </tr>`;
}
const head = `<thead><tr>
  <th scope="col" class="rk">Rank</th><th scope="col" class="pl">Player</th><th scope="col" class="el">Rating</th>
  <th scope="col" class="rec">Won, lost, drawn</th><th scope="col" class="wr">Win rate</th></tr></thead>`;

function standingHTML(rank, elo, sub) {
  return `<span class="st-void" aria-hidden="true"></span>
    <span class="st-txt"><span class="st-rank num">${ord(rank)}</span><span class="st-sub">${sub}</span></span>
    <span class="st-elo"><b class="num">${elo}</b><span>your rating</span></span>`;
}

const STATES = [
  { id: 'list', label: 'You’re in the top 50' },
  { id: 'outside', label: 'Below the top 50' },
  { id: 'unqualified', label: 'Not on it yet' },
  { id: 'loading', label: 'Loading' },
  { id: 'error', label: 'Couldn’t load' },
];

function show(id) {
  standing.innerHTML = '';
  if (id === 'loading') {
    body.innerHTML = `<div class="loading">${tickLoaderHTML('Loading the leaderboard')}<span>Loading the leaderboard</span></div>
      <table class="board skeleton" aria-hidden="true"><tbody>${Array.from({ length: 9 }, (_, i) =>
        `<tr><td class="rk"><span class="skel" style="width:1.4em"></span></td><th class="pl"><span class="skel" style="width:${7 + (i * 37 % 6)}em"></span></th>
        <td class="el"><span class="skel" style="width:2.6em"></span></td><td class="rec"><span class="skel" style="width:4em"></span></td><td class="wr"><span class="skel" style="width:2.4em"></span></td></tr>`).join('')}</tbody></table>`;
  } else if (id === 'error') {
    body.innerHTML = `<div class="empty"><p>The leaderboard didn’t load.</p>
      <small>Check your connection, then reload. Your rating and games are not affected.</small>
      <button class="btn btn-secondary" type="button" data-act="reload">Reload</button></div>`;
  } else if (id === 'unqualified') {
    standing.innerHTML = `<span class="st-txt"><span class="st-sub">You have played 1 of 3 ranked debates.</span></span>`;
    body.innerHTML = `<div class="empty qualify"><p>Play two more ranked debates to appear here.</p>
      <small>The leaderboard lists players with three or more ranked debates, so one lucky result can’t top it.</small>
      <div class="q-ticks" role="img" aria-label="1 of 3 ranked debates played"><span class="on"></span><span></span><span></span></div>
      <a class="btn btn-primary" href="${ARENA}">Find a ranked debate</a></div>
      <table class="board dim">${head}<tbody>${PLAYERS.filter(p => !p.you).slice(0, 10).map(row).join('')}</tbody></table>`;
  } else {
    const outside = id === 'outside';
    const list = PLAYERS.filter(p => !(outside && p.you));
    const me = outside ? { rank: 112, name: ME.name, elo: 1388, w: 19, l: 22, d: 2, you: true } : PLAYERS.find(p => p.you);
    standing.innerHTML = standingHTML(me.rank, me.elo, `of ${TOTAL} rated players`);
    body.innerHTML = `<table class="board">${head}<tbody>${list.map(row).join('')}</tbody>
      ${outside ? `<tbody class="gap"><tr><td colspan="5"><span>62 players between</span></td></tr></tbody><tbody>${row(me)}</tbody>` : ''}</table>`;
    const jump = document.createElement('a');
    jump.className = 'linkish st-jump'; jump.href = '#you'; jump.textContent = 'Go to your row';
    standing.querySelector('.st-txt').append(jump);
  }
  requestAnimationFrame(place);
}

body.addEventListener('click', e => {
  if (e.target.closest('[data-act="reload"]')) { bar.set('loading'); show('loading'); setTimeout(() => { bar.set('list'); show('list'); }, 1200); }
});
standing.addEventListener('click', e => {
  const a = e.target.closest('.st-jump');
  if (!a) return;
  e.preventDefault();
  const you = $('you');
  you.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  you.classList.remove('flash'); void you.offsetWidth; you.classList.add('flash');
});

const bar = stateBar(STATES, show, { initial: 'list' });
