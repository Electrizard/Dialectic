import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, dotsHTML } from '../shared/lab.js';
import { FIELD, topBarHTML, stateBar } from '../shared/app.js';
import { JUDGE_STATES, JUDGE_MISSING, judgeCover, judgmentFor, transcriptHTML, CRITERIA, NAME, SIDE, escapeHTML } from '../shared/judge.js';

mountSwitcher('judge-b');
document.getElementById('top').innerHTML = topBarHTML('history');

const $ = id => document.getElementById(id);
const mini = createSingularity($('mini'), { ...FIELD, base: '#01020A', glow: 0.6, spread: 0.2, speed: 0.4, maxDpr: 2 });
mini.set({ x: 60, y: 60, radius: 22 }, true);

const lvl = (c, v, side) => side === 'a'
  ? `<span class="lvl"><span>${escapeHTML(c.levels[v - 1])}</span>${dotsHTML(v)}</span>`
  : `<span class="lvl">${dotsHTML(v)}<span>${escapeHTML(c.levels[v - 1])}</span></span>`;

function show(id) {
  const J = judgmentFor(id);
  $('meta').textContent = J.meta;
  $('prop').textContent = J.proposition;
  $('headline').innerHTML = J.draw ? 'No clear winner.' : '<b>theo.v</b> won, arguing against.';
  $('sub').textContent = J.sub;

  $('ledger').innerHTML = `
    <thead><tr><th scope="col" style="text-align:right">For: mara_k</th><th scope="col">Criterion</th><th scope="col" class="n" style="text-align:left">Against: theo.v</th></tr></thead>
    <tbody>${CRITERIA.map(c => {
      const a = J.levels.affirm[c.key], n = J.levels.negate[c.key];
      return `<tr class="${a !== n ? 'differs' : ''}"><td class="a">${lvl(c, a, 'a')}</td><th scope="row"><b>${escapeHTML(c.name)}</b><small>${escapeHTML(c.test)}</small></th><td class="n">${lvl(c, n, 'n')}</td></tr>`;
    }).join('')}</tbody>
    <tfoot><tr><td class="a">${J.standards.affirm ? 'Met' : 'Not met'}</td><th scope="row"><b style="font-size:var(--t-md)">Minimum standards</b></th><td class="n">${J.standards.negate ? 'Met' : 'Not met'}</td></tr></tfoot>`;

  $('reasoning').textContent = J.reasoning;
  // Each note sits beside the first paragraph that cites its turn.
  const placed = new Set();
  $('paras').innerHTML = J.overall.map(p => {
    const notes = J.notes.filter(n => p.turns.includes(n.turn) && !placed.has(n) && placed.add(n));
    return `<li><p class="text">${escapeHTML(p.text)}</p>${notes.length ? `<ul class="notes">${notes.map(n => {
      const c = CRITERIA.find(x => x.key === n.criterion);
      return `<li class="${SIDE[n.side]}"><span class="q">${escapeHTML(n.quote)}</span><span class="ref"><b>${NAME[n.side]}</b>, <a href="#tb-${n.turn}" data-turn="${n.turn}">turn ${n.turn}</a>, on ${escapeHTML(c.name.toLowerCase())}</span><p>${escapeHTML(n.note)}</p></li>`;
    }).join('')}</ul>` : ''}</li>`;
  }).join('');
  $('paras').hidden = !J.overall.length;

  const fb = [];
  if (J.strengths) {
    if (J.draw) {
      for (const s of ['affirm', 'negate']) fb.push(`<div class="${SIDE[s]}"><h3>${NAME[s]}: strengths</h3><p>${escapeHTML(J.strengths[s])}</p><h3>${NAME[s]}: to improve</h3><p>${escapeHTML(J.weaknesses[s])}</p></div>`);
    } else {
      fb.push(`<div class="${SIDE[J.winner]}"><h3>What ${NAME[J.winner]} did well</h3><p>${escapeHTML(J.strengths[J.winner])}</p></div>`);
      fb.push(`<div class="${SIDE[J.loser]}"><h3>What ${NAME[J.loser]} could improve</h3><p>${escapeHTML(J.weaknesses[J.loser])}</p></div>`);
    }
  }
  $('feedback').innerHTML = fb.join('');

  const phrases = Object.fromEntries(J.notes.map(n => [n.turn, n.quote]));
  $('tr').innerHTML = transcriptHTML(J.turns, { phrases, idPrefix: 'tb' });
}

/* A note's turn link opens the folded transcript at that turn. */
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-turn]');
  if (a) $('tr-fold').open = true;
});

// Round nine adds the states with no judgment to show; the judgment itself is unchanged.
const bar = stateBar([...JUDGE_STATES, ...JUDGE_MISSING], id => {
  if (judgeCover(id, () => { bar.set('decided'); show('decided'); })) show('decided'); else show(id);
});
