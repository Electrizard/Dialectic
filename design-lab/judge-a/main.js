import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, motionAllowed } from '../shared/lab.js';
import { FIELD, topBarHTML, stateBar } from '../shared/app.js';
import { JUDGE_STATES, JUDGE_MISSING, judgeCover, judgmentFor, levelHTML, transcriptHTML, CRITERIA, NAME, SIDE, escapeHTML } from '../shared/judge.js';

mountSwitcher('judge-a');
document.getElementById('top').innerHTML = topBarHTML('history');

const $ = id => document.getElementById(id);
const tr = $('tr'), tabs = $('tabs'), crit = $('crit');
const mini = createSingularity($('mini'), { ...FIELD, base: '#01020A', glow: 0.6, spread: 0.2, speed: 0.4, maxDpr: 2 });
mini.set({ x: 66, y: 66, radius: 24 }, true);

let J = null, at = 0;

tabs.innerHTML = CRITERIA.map((c, i) => `<button type="button" role="tab" id="tab-${i}" aria-controls="crit" aria-selected="false" data-i="${i}">${escapeHTML(c.name)}</button>`).join('');
tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) select(Number(b.dataset.i)); });
tabs.addEventListener('keydown', e => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    select((at + (e.key === 'ArrowRight' ? 1 : CRITERIA.length - 1)) % CRITERIA.length);
    tabs.children[at].focus();
  }
});
$('prev').addEventListener('click', () => select(Math.max(0, at - 1)));
$('next').addEventListener('click', () => select(Math.min(CRITERIA.length - 1, at + 1)));

function select(i) {
  at = i;
  const c = CRITERIA[i], f = J.findings[c.key];
  [...tabs.children].forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; });
  crit.setAttribute('aria-labelledby', `tab-${i}`);
  crit.innerHTML = `
    <h3>${escapeHTML(c.name)}</h3>
    <p class="test">${escapeHTML(c.test)}</p>
    <div class="scores">
      ${['affirm', 'negate'].map(s => `<div class="${SIDE[s]}"><span class="who"><b>${NAME[s]}</b> ${s === 'affirm' ? 'for' : 'against'}</span>${levelHTML(c, J.levels[s][c.key])}</div>`).join('')}
    </div>
    <p class="finding">${escapeHTML(f.text)}</p>
    <p class="cites">Rests on ${f.turns.map(n => `<button type="button" data-turn="${n}">Turn ${n}</button>`).join('')}</p>`;
  $('prev').disabled = i === 0;
  $('next').disabled = i === CRITERIA.length - 1;
  // Light the cited turns and bring the first into view.
  tr.classList.add('focusing');
  tr.querySelectorAll('li').forEach(li => li.classList.toggle('lit', f.turns.includes(Number(li.id.slice(2)))));
  const first = $(`t-${f.turns[0]}`);
  if (first) tr.scrollTo({ top: first.offsetTop - tr.offsetTop - 8, behavior: motionAllowed() ? 'smooth' : 'auto' });
}
crit.addEventListener('click', e => {
  const b = e.target.closest('[data-turn]');
  if (!b) return;
  const li = $(`t-${b.dataset.turn}`);
  tr.scrollTo({ top: li.offsetTop - tr.offsetTop - 8, behavior: motionAllowed() ? 'smooth' : 'auto' });
  if (innerWidth <= 960) li.scrollIntoView({ behavior: motionAllowed() ? 'smooth' : 'auto', block: 'start' });
});

function show(id) {
  J = judgmentFor(id);
  $('meta').textContent = J.meta;
  $('prop').textContent = J.proposition;
  $('headline').innerHTML = J.draw ? 'No clear winner.' : `<b>theo.v</b> won, arguing against.`;
  $('sub').textContent = J.sub;
  tr.innerHTML = transcriptHTML(J.turns);
  $('reasoning').textContent = J.reasoning;
  $('overall').innerHTML = J.overall.map(p => `<p>${escapeHTML(p.text)}</p>`).join('');
  // As in the app: the winner's strengths and the loser's improvements, or both players' for a draw.
  const fb = [];
  if (J.strengths) {
    if (J.draw) {
      for (const s of ['affirm', 'negate']) fb.push(`<div class="${SIDE[s]}"><h3>${NAME[s]}: strengths</h3><p>${escapeHTML(J.strengths[s])}</p><h3 style="margin-top:var(--s-3)">${NAME[s]}: to improve</h3><p>${escapeHTML(J.weaknesses[s])}</p></div>`);
    } else {
      fb.push(`<div class="${SIDE[J.winner]}"><h3>What ${NAME[J.winner]} did well</h3><p>${escapeHTML(J.strengths[J.winner])}</p></div>`);
      fb.push(`<div class="${SIDE[J.loser]}"><h3>What ${NAME[J.loser]} could improve</h3><p>${escapeHTML(J.weaknesses[J.loser])}</p></div>`);
    }
  }
  $('feedback').innerHTML = fb.join('');
  $('standards').textContent = `Minimum standards: ${['affirm', 'negate'].map(s => `${NAME[s]} ${J.standards[s] ? 'met them' : 'did not meet them'}`).join(', ')}.`;
  select(at);
}

// Round nine adds the states with no judgment to show; the judgment itself is unchanged.
const bar = stateBar([...JUDGE_STATES, ...JUDGE_MISSING], id => {
  if (judgeCover(id, () => { bar.set('decided'); show('decided'); })) show('decided'); else show(id);
});
