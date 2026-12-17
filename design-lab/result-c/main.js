import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, motionAllowed } from '../shared/lab.js';
import { FIELD, topBarHTML, tickLoaderHTML, stateBar, ARENA } from '../shared/app.js';
import { CRITERIA, FULL_JUDGMENT } from '../shared/data.js';
import { beamSVG } from '../shared/beam.js';
import { RESULT_STATES, resultFor, countRating, fmtDelta } from '../shared/result.js';
import { judgmentUrl } from '../shared/journey.js';

mountSwitcher('result-c');
document.getElementById('top').innerHTML = topBarHTML(null);

const $ = id => document.getElementById(id);
const main = $('main'), stage = $('stage'), ring = $('ring'), scale = $('scale'), beam = $('beam'), fulcrum = $('fulcrum');
const wait = $('wait'), verdict = $('verdict'), rating = $('rating'), elo = $('elo'), delta = $('delta'), judgeLine = $('judge-line'), acts = $('acts');
const cosmos = createSingularity($('cosmos'), FIELD);
const NAMES = ['mara_k', 'theo.v'];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/* Two looks for the one void: Result A's ring while the judge reads, Result B's fulcrum once the
   verdict is in. Between them it shrinks and rises into place under the beam. */
const RING = { glow: 0.62, halftone: 0.6, dust: 0.75, disperse: -0.26 };
const FULCRUM = { glow: 0.7, halftone: 0.6, dust: 0.6, disperse: 0 };
const GREY = { glow: 0.36, halftone: 0.25, dust: 0.15, disperse: 0.06 };
const ringGeo = () => { const r = ring.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, R: r.width / 2 * 0.94 }; };
const fulcrumGeo = () => { const r = fulcrum.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, R: r.width / 2 }; };

let at = 'ring', look = RING, move = 1;
function placeVoid(immediate = true) {
  const a = ringGeo(), b = fulcrumGeo();
  const k = at === 'ring' ? 0 : ease(move);
  const s = mix(RING, look, k);
  cosmos.setStyle({ glow: s.glow, halftone: s.halftone, dust: s.dust, spread: Math.min(0.16, 30 / lerp(a.R, b.R, k)) });
  cosmos.set({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), radius: lerp(a.R, b.R, k), disperse: s.disperse, dissolve: 0, fade: 1 }, immediate);
}
const mix = (p, q, t) => Object.fromEntries(Object.keys(p).map(key => [key, lerp(p[key], q[key], t)]));
addEventListener('resize', () => placeVoid(true));
addEventListener('scroll', () => placeVoid(true), { passive: true });

/* The beam vanishes into the horizon (a hole where the void sits) and is drawn outward from it. */
function drawBeam(a, n, tilt = null, reveal = 1) {
  const fw = fulcrum.getBoundingClientRect().width, sw = beam.getBoundingClientRect().width || 1;
  const r = (fw / sw) * 900 / 2 + 1.5;
  const rw = 470 * reveal;
  beam.innerHTML = `<defs><mask id="hole" maskUnits="userSpaceOnUse" x="-200" y="-400" width="1300" height="900">
      <rect x="${(450 - rw).toFixed(1)}" y="-400" width="${(rw * 2).toFixed(1)}" height="900" fill="#fff"/><circle cx="450" cy="70" r="${r.toFixed(1)}" fill="#000"/></mask></defs>
    <g mask="url(#hole)">${beamSVG(a, n, NAMES, tilt)}</g>`;
}

/* The judge's levels, per side, in the order the criteria are weighed. */
const levels = (forSide, kind) => {
  const J = kind === 'won' ? { a: FULL_JUDGMENT.negate, n: FULL_JUDGMENT.affirm }
          : kind === 'draw' ? { a: { ...FULL_JUDGMENT.affirm, coherence: 3 }, n: { ...FULL_JUDGMENT.negate, justification: 2 } }
          : { a: FULL_JUDGMENT.affirm, n: FULL_JUDGMENT.negate };
  return CRITERIA.map(c => (forSide ? J.a : J.n)[c.key]);
};

const SENTENCE = {
  won: 'You win, arguing for.', lost: 'theo.v wins, arguing against.', draw: 'Level. No clear winner.',
  'opp-forfeit': 'theo.v forfeited. You win.', 'you-forfeit': 'You forfeited. theo.v wins.',
  aborted: 'Aborted.', 'no-contest': 'No contest.',
};

/* The timeline, in seconds. The ring's words go first, the void settles into the fulcrum, the
   beam is drawn out of it, then a dot drops for every level awarded, criterion by criterion.
   The verdict is read when the beam comes to rest. Any click or key jumps to the end. */
const T = { move: [0.15, 1.0], draw: [0.85, 1.4], weigh: 1.35, step: 0.22, drop: 0.3 };
const weighEnd = T.weigh + (CRITERIA.length - 1) * T.step + T.drop;

let raf = 0, stopCount = () => {}, verdictTimer = 0, skip = null;
function show(id, { fromJudging = false } = {}) {
  cancelAnimationFrame(raf); stopCount(); clearTimeout(verdictTimer); skip = null;
  const r = resultFor(id);
  $('prop').textContent = r.proposition;
  $('mode').textContent = r.mode ?? 'Ranked debate with theo.v';
  main.classList.toggle('judging', !!r.judging);
  main.classList.remove('resolving', 'settled');
  scale.classList.toggle('void', !!r.void);

  if (r.judging) {
    at = 'ring'; look = RING; move = 0;
    wait.innerHTML = `${tickLoaderHTML('Judging')} This usually takes a few seconds.`;
    verdict.textContent = ''; rating.hidden = true; judgeLine.textContent = '';
    acts.innerHTML = `<a class="btn btn-quiet" href="${ARENA}">Back to the arena</a>`;
    beam.setAttribute('aria-label', '');
    drawBeam(0, 0, 0, 0);
    placeVoid(false);
    // The verdict arrives on its own, as it would from the server.
    verdictTimer = setTimeout(() => { bar.set('lost'); swapUrl('lost'); show('lost', { fromJudging: true }); }, 4800);
    return;
  }

  // What the balance will show.
  const A = r.judged ? levels(true, r.kind) : null, N = r.judged ? levels(false, r.kind) : null;
  const totalA = A ? A.reduce((s, v) => s + v, 0) : 0, totalN = N ? N.reduce((s, v) => s + v, 0) : 0;
  beam.setAttribute('aria-label', r.judged ? `The balance: ${totalA} levels for mara_k, ${totalN} for theo.v`
    : r.lean !== null ? `The balance tips toward ${r.lean > 0 ? 'mara_k' : 'theo.v'} by forfeit` : 'The balance, empty');
  look = r.void ? GREY : FULCRUM;

  // The words, kept hidden until the beam rests.
  verdict.textContent = SENTENCE[r.kind];
  rating.hidden = false;
  if (r.rated) {
    elo.textContent = String(r.from);
    delta.textContent = fmtDelta(r.delta);
    delta.className = `delta${r.delta > 0 ? ' up' : ''}`;
  } else {
    elo.textContent = String(r.from);
    delta.textContent = r.private ? 'Not rated' : 'Unchanged';
    delta.className = 'delta unrated';
  }
  judgeLine.textContent = r.judgeLine ?? (r.void ? r.line : '');
  acts.innerHTML = (r.judged ? `<a class="btn btn-primary" href="${judgmentUrl(r.kind === 'draw')}">Read the judgment</a>` : '')
    + `<a class="btn ${r.judged ? 'btn-secondary' : 'btn-primary'}" href="${ARENA}">Back to the arena</a>`;

  const settleAt = r.judged ? weighEnd - 0.15 : r.lean !== null ? T.draw[1] + 0.75 : T.draw[1];
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    main.classList.add('settled');
    stopCount = r.rated ? countRating(elo, r.from, r.to, { delay: 350 }) : () => {};
  };

  // The balance at time t.
  const frame = t => {
    const mk = fromJudging ? clamp((t - T.move[0]) / (T.move[1] - T.move[0])) : 1;
    move = at === 'fulcrum' ? mk : 0;
    placeVoid(true);
    const reveal = ease(clamp((t - T.draw[0]) / (T.draw[1] - T.draw[0])));
    if (r.judged) {
      let a = 0, n = 0;
      CRITERIA.forEach((c, i) => {
        const w = clamp((t - T.weigh - i * T.step) / T.drop);
        a += A[i] * w; n += N[i] * w;
      });
      drawBeam(a, n, null, reveal);
    } else if (r.lean !== null) {
      const k = clamp((t - T.draw[1] + 0.1) / 0.9);
      const e = k === 0 ? 0 : 1 - Math.pow(1 - k, 3) * Math.cos(k * 6);
      drawBeam(0, 0, (r.lean > 0 ? -12 : 12) * Math.min(1.08, e), reveal);
    } else {
      drawBeam(0, 0, 0, reveal);
    }
    if (t >= settleAt) settle();
  };

  at = 'fulcrum';
  main.classList.add('resolving');
  const start = fromJudging ? 0 : T.draw[0];          // opened directly: the void is already in place
  const end = Math.max(settleAt, r.judged ? weighEnd : T.draw[1] + 1) + 0.05;
  if (!motionAllowed()) { frame(99); settle(); return; }
  const t0 = performance.now();
  const step = now => {
    const t = start + (now - t0) / 1000;
    frame(t);
    if (t < end) raf = requestAnimationFrame(step);
    else skip = null;
  };
  skip = () => { cancelAnimationFrame(raf); frame(99); skip = null; };
  raf = requestAnimationFrame(step);
}

/* Regulars can skip the weighing: any click on the balance or any key. */
stage.addEventListener('click', () => skip?.());
addEventListener('keydown', e => { if (skip && !e.target.closest('a, button, input, textarea') && [' ', 'Enter', 'Escape'].includes(e.key)) { e.preventDefault(); skip(); } });

function swapUrl(id) {
  const u = new URL(location.href);
  u.searchParams.set('state', id);
  history.replaceState(null, '', u);
}

const bar = stateBar(RESULT_STATES, id => show(id), { thumb: 'lost' });
document.fonts.ready.then(() => placeVoid(true));
placeVoid(true);
