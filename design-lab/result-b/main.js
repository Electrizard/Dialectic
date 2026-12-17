import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, motionAllowed } from '../shared/lab.js';
import { FIELD, topBarHTML, tickLoaderHTML, stateBar, ARENA } from '../shared/app.js';
import { CRITERIA, FULL_JUDGMENT } from '../shared/data.js';
import { beamSVG } from '../shared/beam.js';
import { RESULT_STATES, resultFor, countRating, fmtDelta } from '../shared/result.js';

mountSwitcher('result-b');
document.getElementById('top').innerHTML = topBarHTML(null);

const $ = id => document.getElementById(id);
const main = $('main'), scale = $('scale'), beam = $('beam'), fulcrum = $('fulcrum');
const verdict = $('verdict'), rating = $('rating'), elo = $('elo'), delta = $('delta'), judgeLine = $('judge-line'), caption = $('caption'), acts = $('acts');
const cosmos = createSingularity($('cosmos'), { ...FIELD, glow: 0.7, spread: 0.16 });
const NAMES = ['mara_k', 'theo.v'];

/* The beam disappears into the horizon: everything is drawn through a mask with a hole where the
   void sits, sized from the fulcrum's on-screen width. */
function drawBeam(a, n, tilt = null) {
  const fw = fulcrum.getBoundingClientRect().width, sw = beam.getBoundingClientRect().width || 1;
  const r = (fw / sw) * 900 / 2 + 1.5;
  beam.innerHTML = `<defs><mask id="hole" maskUnits="userSpaceOnUse" x="-200" y="-400" width="1300" height="900">
      <rect x="-200" y="-400" width="1300" height="900" fill="#fff"/><circle cx="450" cy="70" r="${r.toFixed(1)}" fill="#000"/></mask></defs>
    <g mask="url(#hole)">${beamSVG(a, n, NAMES, tilt)}</g>`;
}

function placeVoid(immediate = false) {
  const r = fulcrum.getBoundingClientRect();
  cosmos.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width / 2 }, immediate);
}
addEventListener('resize', () => placeVoid(true));
addEventListener('scroll', () => placeVoid(true), { passive: true });

/* The judge's levels, per side, in the order the criteria are weighed. */
const levels = (forSide, kind) => {
  const J = kind === 'won' ? { a: FULL_JUDGMENT.negate, n: FULL_JUDGMENT.affirm }
          : kind === 'draw' ? { a: { ...FULL_JUDGMENT.affirm, coherence: 3 }, n: { ...FULL_JUDGMENT.negate, justification: 2 } }
          : { a: FULL_JUDGMENT.affirm, n: FULL_JUDGMENT.negate };
  return CRITERIA.map(c => (forSide ? J.a : J.n)[c.key]);
};

let raf = 0, stopCount = () => {}, verdictTimer = 0;
function animate(fn) {
  cancelAnimationFrame(raf);
  const t0 = performance.now();
  const step = now => { if (fn((now - t0) / 1000) !== false) raf = requestAnimationFrame(step); };
  raf = requestAnimationFrame(step);
}

function show(id) {
  cancelAnimationFrame(raf); stopCount(); clearTimeout(verdictTimer);
  const r = resultFor(id);
  $('prop').textContent = r.proposition;
  $('mode').textContent = r.mode ?? 'Ranked debate with theo.v';
  main.classList.toggle('judging', !!r.judging);
  scale.classList.toggle('void', !!r.void);
  cosmos.setStyle({ glow: r.void ? 0.36 : 0.7, halftone: r.void ? 0.25 : 0.6, dust: r.void ? 0.15 : 0.6 });
  cosmos.set({ disperse: r.judging ? -0.24 : 0 });

  if (r.judging) {
    verdict.innerHTML = `${tickLoaderHTML('Judging')} The judge is weighing the debate.`;
    rating.hidden = true; judgeLine.textContent = '';
    caption.textContent = 'This usually takes a few seconds. You can leave; the result will be in your history.';
    acts.innerHTML = `<a class="btn btn-quiet" href="${ARENA}">Back to the arena</a>`;
    beam.setAttribute('aria-label', 'The balance, waiting for the judge');
    // The beam wavers until the verdict arrives.
    if (motionAllowed()) animate(t => { drawBeam(0, 0, Math.sin(t * 1.7) * 3.2 * Math.min(1, t)); });
    else drawBeam(0, 0, 0);
    verdictTimer = setTimeout(() => { bar.set('lost'); const u = new URL(location.href); u.searchParams.set('state', 'lost'); history.replaceState(null, '', u); show('lost'); }, 4800);
    placeVoid();
    return;
  }

  // Words first: the verdict as a sentence.
  verdict.textContent = {
    won: 'You win, arguing for.', lost: 'theo.v wins, arguing against.', draw: 'Level. No clear winner.',
    'opp-forfeit': 'theo.v forfeited. You win.', 'you-forfeit': 'You forfeited. theo.v wins.',
    aborted: 'Aborted.', 'no-contest': 'No contest.',
  }[r.kind];
  rating.hidden = false;
  if (r.rated) {
    stopCount = countRating(elo, r.from, r.to, { delay: 1900 });
    delta.textContent = fmtDelta(r.delta);
    delta.className = `delta${r.delta > 0 ? ' up' : ''}`;
  } else {
    elo.textContent = String(r.from);
    delta.textContent = r.private ? 'Not rated' : 'Unchanged';
    delta.className = 'delta unrated';
  }
  judgeLine.textContent = r.judgeLine ?? (r.void ? r.line : '');
  caption.textContent = r.judged ? 'Each dot is a level the judge awarded on one of the six criteria. The judge assesses each criterion in words; the dots only count them.' : '';
  acts.innerHTML = (r.judged ? `<a class="btn btn-primary" href="../judge-b/index.html${r.kind === 'draw' ? '?state=draw' : ''}">Read the judgment</a>` : '')
    + `<a class="btn ${r.judged ? 'btn-secondary' : 'btn-primary'}" href="${ARENA}">Back to the arena</a>`;

  // Then the balance: criterion by criterion for a judgment, a straight drop for a forfeit.
  if (r.judged) {
    const A = levels(true, r.kind), N = levels(false, r.kind);
    const totalA = A.reduce((s, v) => s + v, 0), totalN = N.reduce((s, v) => s + v, 0);
    beam.setAttribute('aria-label', `The balance: ${totalA} levels for mara_k, ${totalN} for theo.v`);
    const at = t => {
      let a = 0, n = 0;
      CRITERIA.forEach((c, i) => {
        const w = Math.max(0, Math.min(1, (t - 0.25 - i * 0.26) / 0.3));
        a += A[i] * w; n += N[i] * w;
      });
      return [a, n];
    };
    if (motionAllowed()) animate(t => { const [a, n] = at(t); drawBeam(a, n); return t < 2.2; });
    else drawBeam(totalA, totalN);
  } else if (r.lean !== null) {
    const target = r.lean > 0 ? -12 : 12;
    beam.setAttribute('aria-label', `The balance tips toward ${r.lean > 0 ? 'mara_k' : 'theo.v'} by forfeit`);
    if (motionAllowed()) animate(t => { const k = Math.min(1, t / 0.9); const e = 1 - Math.pow(1 - k, 3) * Math.cos(k * 6) ; drawBeam(0, 0, target * Math.min(1.08, e)); return k < 1; });
    else drawBeam(0, 0, target);
  } else {
    beam.setAttribute('aria-label', 'The balance, empty');
    drawBeam(0, 0, 0);
  }
  placeVoid();
}

const bar = stateBar(RESULT_STATES, show, { thumb: 'lost' });
document.fonts.ready.then(() => placeVoid(true));
placeVoid(true);
