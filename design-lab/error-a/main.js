import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, motionAllowed } from '../shared/lab.js';
import { FIELD, topBarHTML, stateBar, tickLoaderHTML, toast, ARENA } from '../shared/app.js';

mountSwitcher('error-a');
const $ = id => document.getElementById(id);
const say = $('say'), mark = $('mark');
$('top').innerHTML = topBarHTML(null);

/* Not found's frame with the singularity coming apart: its dust thrown outward and its glow
   dimmed. Reloading gathers it back into a ring, so the fix is visible before any words. */
const field = createSingularity($('cosmos'), { ...FIELD, glow: 0.62, dust: 0.3, speed: motionAllowed() ? 0.35 : 0 });
let broken = 1;
function place(immediate = true) {
  const r = mark.getBoundingClientRect();
  field.setStyle({ spread: 0.24 + broken * 0.1, glow: 0.62 - broken * 0.3 });
  field.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: (r.width / 2) * (1 - broken * 0.18), disperse: broken * 0.38, fade: 1 }, immediate);
}
addEventListener('resize', () => place());

const STATES = [
  { id: 'crash', label: 'Page error' },
  { id: 'room', label: 'In a debate' },
  { id: 'details', label: 'Details open' },
  { id: 'reloading', label: 'Reloading' },
  { id: 'recovered', label: 'Recovered' },
];
const DETAILS = `TypeError: Cannot read properties of undefined (reading 'turns')
    at DebateTranscript (Debate.tsx:214)
Page: /debate/4b9e2a10
Time: 16 Dec 2026, 21:42:07
Reference: ERR-7Q2K-91`;
let timer = 0;

function crashHTML(room, open) {
  return `<h1>${room ? 'The debate room stopped working.' : 'Something broke on this page.'}</h1>
    <p>${room
      ? 'Your debate is still running, and your clock with it. Reload to get back to it.'
      : 'Reload to try again. If it happens again, go back to the arena and start from there.'}</p>
    <div class="acts"><button class="btn btn-primary" type="button" data-act="reload">${room ? 'Reload the debate' : 'Reload'}</button>
      ${room ? '' : `<a class="btn btn-secondary" href="${ARENA}">Back to the arena</a>`}</div>
    <details class="details"${open ? ' open' : ''}><summary><span>Details for a bug report</span></summary>
      <pre>${DETAILS}</pre><button class="btn btn-quiet copy" type="button" data-act="copy">Copy details</button></details>`;
}

function show(id) {
  clearTimeout(timer);
  if (id === 'reloading') {
    broken = 1;
    say.innerHTML = `<h1>Something broke on this page.</h1><p>Reload to try again. If it happens again, go back to the arena and start from there.</p>
      <div class="acts"><span class="busy">${tickLoaderHTML('Reloading')} Reloading</span></div>`;
    requestAnimationFrame(() => place(true));
    // The ring gathers back while the page reloads.
    timer = setTimeout(() => { broken = 0; place(!motionAllowed()); timer = setTimeout(() => { bar.set('recovered'); show('recovered'); }, 1300); }, 500);
    return;
  }
  if (id === 'recovered') {
    broken = 0;
    say.innerHTML = `<h1>The page is back.</h1><p>It loaded on the second try. Carry on from where you were.</p>
      <div class="acts"><a class="btn btn-primary" href="${ARENA}">Back to the arena</a></div>`;
    requestAnimationFrame(() => place(true));
    return;
  }
  broken = 1;
  say.innerHTML = crashHTML(id === 'room', id === 'details');
  requestAnimationFrame(() => place(true));
}

say.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'reload') { bar.set('reloading'); show('reloading'); }
  if (b.dataset.act === 'copy') { navigator.clipboard?.writeText(DETAILS).catch(() => {}); toast('Details copied', 'Paste them into your bug report.'); }
});

const bar = stateBar(STATES, show, { initial: 'crash' });
