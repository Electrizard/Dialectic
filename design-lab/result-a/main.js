import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML } from '../shared/lab.js';
import { FIELD, topBarHTML, tickLoaderHTML, stateBar, ARENA } from '../shared/app.js';
import { RESULT_STATES, resultFor, countRating, fmtDelta } from '../shared/result.js';

mountSwitcher('result-a');
document.getElementById('top').innerHTML = topBarHTML(null);

const $ = id => document.getElementById(id);
const main = $('main'), ring = $('ring'), word = $('word'), ringSub = $('ring-sub');
const after = $('after'), rating = $('rating'), elo = $('elo'), delta = $('delta'), line = $('line'), judgeLine = $('judge-line'), acts = $('acts');
const cosmos = createSingularity($('cosmos'), FIELD);

/* The ring answers the result. */
const LOOK = {
  judging: { glow: 0.62, halftone: 0.6, dust: 0.75, disperse: -0.26, scale: 0.94 },
  won: { glow: 0.9, halftone: 0.62, dust: 0.6, disperse: 0, scale: 1.04 },
  lost: { glow: 0.48, halftone: 0.5, dust: 0.45, disperse: 0, scale: 1 },
  draw: { glow: 0.72, halftone: 0.6, dust: 0.55, disperse: 0, scale: 1 },
  void: { glow: 0.34, halftone: 0.25, dust: 0.15, disperse: 0.1, scale: 0.96 },
};
let look = LOOK.judging;
function placeRing(immediate = false) {
  const r = ring.getBoundingClientRect();
  cosmos.setStyle({ glow: look.glow, halftone: look.halftone, dust: look.dust, spread: Math.min(0.16, 30 / (r.width / 2)) });
  cosmos.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: (r.width / 2) * look.scale, disperse: look.disperse }, immediate);
}
addEventListener('resize', () => placeRing(true));
addEventListener('scroll', () => placeRing(true), { passive: true });

let stopCount = () => {}, verdictTimer = 0;
function show(id) {
  stopCount(); clearTimeout(verdictTimer);
  const r = resultFor(id);
  $('prop').textContent = r.proposition;
  $('mode').textContent = r.mode ?? 'Ranked debate with theo.v';
  main.classList.toggle('judging', !!r.judging);

  if (r.judging) {
    look = LOOK.judging;
    word.textContent = '';
    ringSub.textContent = 'The judge is reading the debate.';
    rating.hidden = true;
    line.innerHTML = `<span class="wait">${tickLoaderHTML('Judging')} This usually takes a few seconds.</span>`;
    judgeLine.textContent = '';
    acts.innerHTML = `<a class="btn btn-quiet" href="${ARENA}">Back to the arena</a>`;
    after.classList.remove('reveal');
    placeRing();
    // The verdict arrives on its own, as it would from the server.
    verdictTimer = setTimeout(() => { bar.set('lost'); swapUrl('lost'); show('lost'); }, 4800);
    return;
  }

  look = r.void ? LOOK.void : LOOK[r.kind === 'opp-forfeit' ? 'won' : r.kind === 'you-forfeit' ? 'lost' : r.kind];
  word.textContent = r.word;
  word.classList.toggle('long', r.word.length > 6);
  word.classList.remove('reveal'); void word.offsetWidth; word.classList.add('reveal');
  ringSub.textContent = r.kind === 'opp-forfeit' ? 'by forfeit' : '';

  rating.hidden = false;
  if (r.rated) {
    stopCount = countRating(elo, r.from, r.to);
    delta.textContent = fmtDelta(r.delta);
    delta.className = `delta${r.delta > 0 ? ' up' : ''}`;
  } else {
    elo.textContent = String(r.from);
    delta.textContent = r.private ? 'Not rated' : 'Unchanged';
    delta.className = 'delta unrated';
  }
  line.textContent = r.line;
  judgeLine.textContent = r.judgeLine ?? '';
  acts.innerHTML = (r.judged ? `<a class="btn btn-primary" href="../judge-a/index.html${r.kind === 'draw' ? '?state=draw' : ''}">Read the judgment</a>` : '')
    + `<a class="btn ${r.judged ? 'btn-secondary' : 'btn-primary'}" href="${ARENA}">Back to the arena</a>`;
  after.classList.remove('reveal'); void after.offsetWidth; after.classList.add('reveal');
  placeRing();
}

function swapUrl(id) {
  const u = new URL(location.href);
  u.searchParams.set('state', id);
  history.replaceState(null, '', u);
}

const bar = stateBar(RESULT_STATES, show, { thumb: 'won' });
document.fonts.ready.then(() => placeRing(true));
placeRing(true);
