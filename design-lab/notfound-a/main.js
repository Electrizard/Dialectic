import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, motionAllowed } from '../shared/lab.js';
import { FIELD, brandHTML, topBarHTML, stateBar } from '../shared/app.js';

mountSwitcher('notfound-a');
const $ = id => document.getElementById(id);
const top = $('top'), say = $('say'), mark = $('mark');

/* Nothing here but the singularity: whole, quiet, slowly turning. */
const field = createSingularity($('cosmos'), { ...FIELD, glow: 0.62, dust: 0.3, speed: motionAllowed() ? 0.35 : 0 });
function place(immediate = true) {
  const r = mark.getBoundingClientRect();
  field.setStyle({ spread: 0.24 });
  field.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width / 2, fade: 1 }, immediate);
}
addEventListener('resize', () => place());

const PATH = '/debate/7c1f0e42-not-a-real-debate';
const STATES = [
  { id: 'in', label: 'Signed in' },
  { id: 'out', label: 'Signed out' },
  { id: 'debate', label: 'A debate that’s gone' },
];

function show(id) {
  const out = id === 'out';
  top.innerHTML = out
    ? `${brandHTML()}<span></span><div class="account"><a class="btn btn-quiet" href="../auth-a/index.html?state=in">Sign in</a></div>`
    : topBarHTML(null);
  if (id === 'debate') {
    say.innerHTML = `<h1>This debate isn’t open to you.</h1>
      <p>It may have been aborted before it started, or it belongs to other players. Finished debates you played are in your history.</p>
      <div class="acts"><a class="btn btn-primary" href="../dash-g/index.html">Back to the arena</a><a class="btn btn-secondary" href="../history-a/index.html">Open your history</a></div>`;
  } else {
    say.innerHTML = `<h1>There’s no page at this address.</h1>
      <span class="path" title="${PATH}">${out ? '/settings/billing-old' : PATH}</span>
      <p>Check the link for a typo, or start again from ${out ? 'the homepage' : 'the arena'}.</p>
      <div class="acts"><a class="btn btn-primary" href="${out ? '../home-j/index.html' : '../dash-g/index.html'}">${out ? 'Go to the homepage' : 'Back to the arena'}</a></div>`;
  }
  requestAnimationFrame(() => place());
}

stateBar(STATES, show, { initial: 'in' });
