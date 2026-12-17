import { createSingularity } from '../shared/singularity.js';
import { track, seg, lerp, easeInOut } from '../shared/scroll.js';
import { mountSwitcher, motionAllowed, fmtClock, ticksHTML, setTicks, dotsHTML, escapeHTML } from '../shared/lab.js';
import { HOME_PROPOSITIONS, SAMPLE, CRITERIA, VERDICT } from '../shared/data.js';

mountSwitcher('home-a');

/* Hero: the horizon rises, contracts to a point, then scatters into dust. */
const hero = document.querySelector('.hero');
const stage = document.querySelector('.hero-stage');
const heroCanvas = document.querySelector('.hero-canvas');
const sing = createSingularity(heroCanvas, {
  tint: '#A7A9B6', glow: 0.55, sky: 0.05, halftone: 0.75, dot: 4, dust: 0.4, lens: 0.25, spread: 0.1, warp: 0.018,
});

function heroState(p) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const startR = Math.max(w * 0.62, h * 0.8);
  const endR = Math.min(w, h) * 0.17;
  const t = easeInOut(seg(p, 0, 0.6));
  const r = lerp(startR, endR, t);
  const cy = lerp(h * 0.8 + startR, h * 0.52, t);
  // Keep the halftone band a constant width on screen, whatever the radius,
  // and keep dust sparse while the horizon fills the screen: no starfield.
  sing.setStyle({ spread: Math.min(0.32, 48 / r), dust: lerp(0.035, 0.45, t) });
  const out = seg(p, 0.5, 0.98);
  sing.set({
    x: w / 2, y: cy, radius: r,
    dissolve: out, disperse: out * 1.3, fade: 1 - seg(p, 0.85, 1) * 0.9,
  });
  const copy = 1 - seg(p, 0.02, 0.24);
  stage.style.setProperty('--copy', copy.toFixed(3));
  stage.style.setProperty('--lift', (seg(p, 0, 0.3) * 60).toFixed(1));
}
track(hero, heroState);
heroState(0);
sing.set({}, true);

/* Propositions */
document.getElementById('prop-list').innerHTML =
  HOME_PROPOSITIONS.map(p => `<li><p class="prop">${escapeHTML(p)}</p></li>`).join('');

/* Example debate */
const board = document.getElementById('board');
const { affirm, negate, turns } = SAMPLE;
board.innerHTML = `
  <div class="board-top">
    <p class="board-prop">${escapeHTML(SAMPLE.proposition)}</p>
    <span class="board-meta">Ranked, five minutes each</span>
  </div>
  <div class="players">
    ${[['affirm', 'Affirm', affirm], ['negate', 'Negate', negate]].map(([side, label, pl]) => `
      <div class="player ${side === 'affirm' ? 'is-turn' : ''}" data-side="${side}">
        <div class="who"><span class="side">${label}</span><b>${pl.name}</b><span class="num">${pl.elo}</span></div>
        <div class="clock"><span class="num time"></span><div class="ticks">${ticksHTML(48)}</div></div>
      </div>`).join('')}
  </div>
  <ol class="transcript">
    ${turns.map(t => {
      const pl = t.side === 'affirm' ? affirm : negate;
      return `<li class="turn"><span class="speaker">${pl.name}<small>${t.side === 'affirm' ? 'Affirm' : 'Negate'}</small></span><p>${escapeHTML(t.text)}</p></li>`;
    }).join('')}
  </ol>
  <p class="writing">${affirm.name} is writing<i></i><i></i><i></i></p>`;

const total = SAMPLE.minutes * 60;
const clocks = {
  affirm: { left: 174, el: board.querySelector('[data-side="affirm"]') },
  negate: { left: 161, el: board.querySelector('[data-side="negate"]') },
};
function paintClocks() {
  for (const c of Object.values(clocks)) {
    c.el.querySelector('.time').textContent = fmtClock(c.left);
    setTicks(c.el.querySelector('.ticks'), c.left / total);
  }
}
paintClocks();

// The active clock only runs while the board is on screen, and resets before it runs out.
let boardVisible = false;
new IntersectionObserver(([e]) => { boardVisible = e.isIntersecting; }).observe(board);
if (motionAllowed()) {
  setInterval(() => {
    if (!boardVisible) return;
    clocks.affirm.left = clocks.affirm.left <= 120 ? 174 : clocks.affirm.left - 1;
    paintClocks();
  }, 1000);
}

/* Verdict */
const v = document.getElementById('verdict');
v.innerHTML = `
  <div>
    <p class="verdict-result">Negate wins</p>
    <p class="verdict-who">${negate.name}, rated ${negate.elo}, over ${affirm.name}, rated ${affirm.elo}.</p>
    <blockquote>${escapeHTML(VERDICT.reasoning)}</blockquote>
  </div>
  <table class="criteria">
    <caption class="visually-hidden">The judge’s assessment of each side</caption>
    <thead><tr><th scope="col">Criterion</th><th scope="col">Affirm</th><th scope="col">Negate</th></tr></thead>
    <tbody>
      ${CRITERIA.map(c => `
        <tr>
          <td><b>${c.name}</b><small>${c.test}</small></td>
          ${['affirm', 'negate'].map(side => {
            const lvl = VERDICT[side][c.key];
            return `<td><span class="lvl">${dotsHTML(lvl)}<span>${c.levels[lvl - 1]}</span></span></td>`;
          }).join('')}
        </tr>`).join('')}
    </tbody>
  </table>`;

/* Final: the full eclipse returns, with the question inside the void. */
const finalSection = document.querySelector('.final');
const finalCanvas = document.querySelector('.final-canvas');
const fin = createSingularity(finalCanvas, {
  tint: '#A7A9B6', glow: 0.85, halftone: 1, dot: 5, dust: 0.6, lens: 0.3, spread: 0.3, warp: 0.03,
});
function finalState(p) {
  const w = finalCanvas.clientWidth, h = finalCanvas.clientHeight;
  const R = Math.min(w * 0.4, h * 0.36, 360);
  const t = seg(p, 0.1, 0.55);
  fin.set({ x: w / 2, y: h / 2, radius: R, dissolve: 1 - t, disperse: (1 - t) * 1.2, fade: lerp(0.2, 1, t) });
}
track(finalSection, finalState, 'through');
finalState(motionAllowed() ? 0 : 1);
fin.set({}, true);
