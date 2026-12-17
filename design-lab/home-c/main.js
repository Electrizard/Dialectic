import { createSingularity } from '../shared/singularity.js';
import { track, seg, lerp, easeInOut } from '../shared/scroll.js';
import { mountSwitcher, fmtClock, dotsHTML, escapeHTML } from '../shared/lab.js';
import { FEATURED, TOPICS, CATEGORIES, SAMPLE, CRITERIA, VERDICT } from '../shared/data.js';

mountSwitcher('home-c');

// The printed plate: crisp halftone, no glow, almost no dust.
const PLATE = { tint: '#8E82AE', glow: 0.06, core: 0.75, halftone: 1, dot: 7, dust: 0.045, lens: 0.12, spread: 0.3, warp: 0.022, speed: 0.6 };

/* Hero: a short sticky beat, then the essay takes over. */
const hero = document.querySelector('.hero');
const stage = document.querySelector('.hero-stage');
const plate = createSingularity(document.querySelector('.plate'), PLATE);
function heroState(p) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const e = easeInOut(seg(p, 0, 1));
  const R = Math.min(w * 0.18, h * 0.19);
  plate.set({
    x: w / 2, y: lerp(h * 0.79, h * 1.02, e), radius: lerp(R, R * 1.25, e),
    dissolve: seg(p, 0.15, 0.85), disperse: seg(p, 0.15, 1) * 0.7, fade: 1 - seg(p, 0.7, 1) * 0.8,
  });
  stage.style.setProperty('--copy', (1 - seg(p, 0.05, 0.45)).toFixed(3));
  stage.style.setProperty('--lift', (seg(p, 0, 0.5) * 50).toFixed(1));
}
track(hero, heroState);
heroState(0);
plate.set({}, true);

/* Index of questions */
document.getElementById('index').innerHTML = FEATURED.map(t => `
  <li>
    <span class="cat">${escapeHTML(t.category)}</span>
    <p class="p">${escapeHTML(t.proposition)}<span class="q">${escapeHTML(t.question)}</span></p>
    <span class="acts">
      <button class="link" type="button" data-prop="${escapeHTML(t.proposition)}" data-side="for">Argue for</button>
      <button class="link" type="button" data-prop="${escapeHTML(t.proposition)}" data-side="against">Argue against</button>
    </span>
  </li>`).join('');

/* Dialogue */
document.getElementById('dialogue-prop').textContent = SAMPLE.proposition;
document.getElementById('dialogue').innerHTML = SAMPLE.turns.map(t => `
  <div class="turn">
    <span class="who">${SAMPLE[t.side].name}<small>${t.side === 'affirm' ? 'Affirm' : 'Negate'}, rated ${SAMPLE[t.side].elo}</small></span>
    <p>${escapeHTML(t.text)}</p>
    <span class="left"><span class="num">${fmtClock(t.clock)}</span>left</span>
  </div>`).join('');

/* Criteria */
document.getElementById('crit-grid').innerHTML = CRITERIA.map(c => `
  <li>
    <h3>${c.name}</h3>
    <blockquote>${escapeHTML(c.quote)}${c.by ? `<cite>${c.by}</cite>` : ''}</blockquote>
    <p>${escapeHTML(c.test)}</p>
    <p class="scale">Assessed as ${c.levels.slice().reverse().join(', ').replace(/, ([^,]*)$/, ' or $1').toLowerCase()}.</p>
  </li>`).join('');

/* Ruling */
document.getElementById('ruling').innerHTML = `
  <div>
    <p class="result">Negate wins.</p>
    <p class="meta">${SAMPLE.negate.name} over ${SAMPLE.affirm.name}. Both met the minimum standard.</p>
    <p class="reason">${escapeHTML(VERDICT.reasoning)}</p>
  </div>
  <table class="ruling-table">
    <caption class="visually-hidden">Assessment by criterion</caption>
    <thead><tr><th scope="col">Criterion</th><th scope="col">Affirm</th><th scope="col">Negate</th></tr></thead>
    <tbody>${CRITERIA.map(c => `
      <tr><td>${c.name}</td>${['affirm', 'negate'].map(s => {
        const l = VERDICT[s][c.key];
        return `<td>${dotsHTML(l)}<span class="visually-hidden">${c.levels[l - 1]}</span></td>`;
      }).join('')}</tr>`).join('')}
    </tbody>
  </table>`;

/* Begin: a sentence you can complete. */
const propSel = document.getElementById('prop');
propSel.innerHTML = CATEGORIES.map(cat => `
  <optgroup label="${escapeHTML(cat)}">
    ${TOPICS.filter(t => t.category === cat).map(t => `<option>${escapeHTML(t.proposition)}</option>`).join('')}
  </optgroup>`).join('');
propSel.value = 'Morality can exist without God.';
const sideSel = document.getElementById('side');

document.getElementById('index').addEventListener('click', e => {
  const b = e.target.closest('button[data-prop]');
  if (!b) return;
  propSel.value = b.dataset.prop;
  sideSel.value = b.dataset.side;
  document.getElementById('begin').scrollIntoView({ behavior: 'smooth', block: 'center' });
  document.querySelector('#believe button').focus({ preventScroll: true });
});

const form = document.getElementById('believe');
const status = document.getElementById('believe-status');
const submit = form.querySelector('button');
let timer = null;
form.addEventListener('submit', e => {
  e.preventDefault();
  if (timer) { clearInterval(timer); timer = null; submit.textContent = 'Find an opponent'; status.textContent = 'Search cancelled.'; return; }
  let s = 0;
  const other = sideSel.value === 'for' ? 'against' : 'for';
  const tick = () => { status.textContent = `Looking for someone who will argue ${other} it. ${fmtClock(s)}`; };
  tick();
  submit.textContent = 'Cancel search';
  timer = setInterval(() => {
    s++; tick();
    if (s === 5) {
      clearInterval(timer); timer = null;
      submit.textContent = 'Find an opponent';
      status.textContent = 'Matched with tomas.e, rated 1478. The debate would open here.';
    }
  }, 1000);
});

const small = createSingularity(document.querySelector('.plate-small'), { ...PLATE, dot: 5, spread: 0.26 });
small.set({ x: 130, y: 130, radius: 54 }, true);
