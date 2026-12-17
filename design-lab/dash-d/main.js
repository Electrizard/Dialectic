import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, fmtClock, fmtDelta, escapeHTML } from '../shared/lab.js';
import { FEATURED, PLAYER } from '../shared/data.js';
import { segmented, formHTML, allowanceHTML, recentHTML, wireInvite, mountDrawer, matchmaker, FORM } from '../shared/dash.js';

mountSwitcher('dash-d');

/* Left: identity */
document.getElementById('avatar').textContent = PLAYER.initials;
document.querySelector('.handle').textContent = PLAYER.username;
document.getElementById('elo').textContent = PLAYER.elo;
document.getElementById('elo-sub').innerHTML = `<b class="up">${fmtDelta(PLAYER.weekDelta)}</b> this week. <b>${PLAYER.rank}th</b> on the leaderboard.`;
document.getElementById('form').innerHTML = formHTML();
document.getElementById('form-note').textContent = `Last ten: ${FORM.filter(f => f === 'w').length} won, ${FORM.filter(f => f === 'l').length} lost, ${FORM.filter(f => f === 'd').length} drawn`;
document.getElementById('allow').innerHTML = allowanceHTML();
document.getElementById('allow-note').innerHTML = `${PLAYER.dailyLimit - PLAYER.debatesToday} of ${PLAYER.dailyLimit} free ranked debates left today. <a href="#">Go unlimited</a>`;

/* Right */
document.getElementById('recent').innerHTML = recentHTML(4);
segmented(document.getElementById('time'));
wireInvite(document.getElementById('invite'));

/* Centre: the void and its orbit */
const core = document.getElementById('core');
const voidBtn = document.getElementById('void');
const satsEl = document.getElementById('sats');
const lines = document.getElementById('orbit-lines');
const field = createSingularity(document.querySelector('.backdrop'), {
  tint: '#5F77B8', base: '#030612', glow: 0.72, halftone: 0.85, dot: 5, dust: 0.65, lens: 0.4, spread: 0.3, warp: 0.03,
});

const ORBIT = FEATURED.slice(0, 4);
satsEl.innerHTML = ORBIT.map((t, i) => `
  <li class="${i < 2 ? 'above' : 'below'}">
    <button class="sat" type="button" aria-pressed="false" data-i="${i}">
      <span class="c">${escapeHTML(t.category)}</span><span class="p">${escapeHTML(t.proposition)}</span>
    </button>
  </li>`).join('') + ORBIT.map(() => '<span class="pin"></span>').join('');
const satItems = [...satsEl.querySelectorAll('li')];
const pins = [...satsEl.querySelectorAll('.pin')];
const ANG = [236, 304, 56, 124].map(a => a * Math.PI / 180);

let geo = null;
const mobile = () => innerWidth <= 760;
function layout(immediate = false) {
  const w = core.clientWidth, h = core.clientHeight;
  if (mobile()) {
    lines.innerHTML = '';
    voidBtn.style.cssText = '';
    const r = voidBtn.getBoundingClientRect();
    geo = { R: r.width / 2, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  } else {
    const R = Math.min(w * 0.31, (h / 2 - 112) / 1.22, 320);
    const cx = w / 2, cy = h / 2 - 16;
    const rx = Math.min(w / 2 - 20, R * 1.75), ry = R * 1.22;
    Object.assign(voidBtn.style, { left: `${cx - R}px`, top: `${cy - R}px`, width: `${2 * R}px`, height: `${2 * R}px` });
    satItems.forEach((li, i) => {
      const x = cx + rx * Math.cos(ANG[i]), y = cy + ry * Math.sin(ANG[i]);
      li.style.left = `${x}px`;
      li.style.top = `${y}px`;
      li.style.transform = i < 2 ? 'translate(-50%, calc(-100% - 14px))' : 'translate(-50%, 14px)';
      pins[i].style.left = `${x}px`;
      pins[i].style.top = `${y}px`;
    });
    const sel = selected >= 0 ? (() => {
      const x = cx + rx * Math.cos(ANG[selected]), y = cy + ry * Math.sin(ANG[selected]);
      const a = Math.atan2(y - cy, x - cx);
      return `<line x1="${x}" y1="${y}" x2="${cx + Math.cos(a) * (R + 26)}" y2="${cy + Math.sin(a) * (R + 26)}"/>`;
    })() : '';
    lines.innerHTML = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>${sel}`;
    const cr = core.getBoundingClientRect();
    geo = { R, x: cr.left + cx, y: cr.top + cy };
  }
  place(immediate);
}

let mode = 'idle';
function place(immediate = false) {
  if (!geo) return;
  const { R, x, y } = geo;
  const s = mode === 'searching' ? { radius: R * 0.9, disperse: -0.28 }
          : mode === 'found' ? { radius: R * 1.04, disperse: 0 }
          : { radius: R, disperse: 0 };
  field.setStyle({ spread: Math.min(0.3, 50 / R) });
  field.set({ x, y, dissolve: 0, fade: 1, ...s }, immediate);
}
addEventListener('resize', () => layout(true));
addEventListener('scroll', () => layout(true), { passive: true });
voidBtn.addEventListener('pointerenter', () => mode === 'idle' && field.setStyle({ glow: 0.92 }));
voidBtn.addEventListener('pointerleave', () => field.setStyle({ glow: 0.72 }));

/* Choosing a proposition and a side */
const pop = document.getElementById('side-pop');
const popProp = document.getElementById('side-prop');
const vMode = document.getElementById('v-mode'), vProp = document.getElementById('v-prop'), vSub = document.getElementById('v-sub');
const vCta = document.getElementById('v-cta'), vMeta = document.getElementById('v-meta');
const resetBtn = document.getElementById('reset'), cancelBtn = document.getElementById('cancel'), browseBtn = document.getElementById('browse');
let selected = -1, choice = null, pending = null, opener = null;

function openPop(topic, from) {
  pending = topic; opener = from;
  popProp.textContent = topic.proposition;
  pop.hidden = false;
  pop.querySelector('button').focus();
}
function closePop() { pop.hidden = true; opener?.focus(); }
pop.addEventListener('click', e => {
  const b = e.target.closest('button[data-side]');
  if (!b) return;
  choice = { topic: pending, side: b.dataset.side };
  selected = ORBIT.indexOf(pending);
  closePop();
  render();
  layout();
});
pop.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });
satsEl.addEventListener('click', e => {
  const b = e.target.closest('.sat');
  if (b && mode === 'idle') openPop(ORBIT[Number(b.dataset.i)], b);
});
const drawer = mountDrawer(topic => openPop(topic, browseBtn));
browseBtn.addEventListener('click', () => drawer.open(browseBtn));
resetBtn.addEventListener('click', () => { choice = null; selected = -1; render(); layout(); voidBtn.focus(); });

const SIDE = { for: 'You argue for', against: 'You argue against', either: 'Either side' };
function render(detail) {
  voidBtn.classList.toggle('chosen', !!choice && mode === 'idle');
  satsEl.querySelectorAll('.sat').forEach((b, i) => b.setAttribute('aria-pressed', String(i === selected)));
  pins.forEach((p, i) => p.classList.toggle('on', i === selected));
  resetBtn.hidden = !choice || mode !== 'idle';
  cancelBtn.hidden = mode !== 'searching';
  browseBtn.hidden = mode !== 'idle';
  voidBtn.setAttribute('aria-busy', String(mode === 'searching'));
  if (mode === 'searching') {
    vMode.textContent = 'Searching';
    vProp.textContent = `Opponents near ${PLAYER.elo}`;
    vSub.textContent = choice ? choice.topic.proposition : 'Quick play';
    vCta.textContent = 'Searching';
    vMeta.textContent = fmtClock(detail?.seconds ?? 0);
  } else if (mode === 'found') {
    vMode.textContent = detail.name;
    vProp.textContent = `Rated ${detail.elo}`;
    vSub.textContent = 'Opening the debate.';
    vCta.textContent = 'Matched';
    vMeta.textContent = '';
  } else if (choice) {
    vMode.textContent = SIDE[choice.side];
    vProp.textContent = choice.topic.proposition;
    vSub.textContent = choice.topic.category;
    vCta.textContent = 'Find an opponent';
    vMeta.textContent = '05:00 each';
  } else {
    vMode.textContent = 'Ranked';
    vProp.textContent = 'Quick play';
    vSub.textContent = 'Dialectic chooses the proposition and your side, or pick one around the circle.';
    vCta.textContent = 'Find an opponent';
    vMeta.textContent = '05:00 each';
  }
}

const mm = matchmaker((state, detail) => { mode = state; render(detail); place(); });
voidBtn.addEventListener('click', () => mm.start());
cancelBtn.addEventListener('click', () => { mm.cancel(); voidBtn.focus(); });

render();
layout(true);
