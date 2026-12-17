import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, fmtClock, mockSearch, fmtDelta, inviteCode, escapeHTML } from '../shared/lab.js';
import { FEATURED, TOPICS, PLAYER, RECENT, RESULT_LABEL } from '../shared/data.js';

mountSwitcher('dash-b');

/* Identity */
document.getElementById('avatar').textContent = PLAYER.initials;
document.getElementById('handle').textContent = PLAYER.username;
document.getElementById('elo').textContent = PLAYER.elo;
document.getElementById('elo-sub').innerHTML = `<b>${fmtDelta(PLAYER.weekDelta)}</b> this week. ${PLAYER.rank}th on the leaderboard.`;
const form = ['w', 'l', 'w', 'w', 'd', 'w', 'l', 'w', 'w', 'w'];
const formEl = document.getElementById('form');
formEl.innerHTML = form.map(f => `<i class="${f}"></i>`).join('');
formEl.setAttribute('aria-label', `Last ten rated results: ${form.filter(f => f === 'w').length} won, ${form.filter(f => f === 'l').length} lost, ${form.filter(f => f === 'd').length} drawn`);
const left = PLAYER.dailyLimit - PLAYER.debatesToday;
document.getElementById('allow').textContent = `${left} of ${PLAYER.dailyLimit} free ranked debates left today.`;
document.getElementById('recent').innerHTML = RECENT.slice(0, 4).map(r => `
  <li><span class="r ${r.result}">${RESULT_LABEL[r.result]}</span><span>${r.opponent}</span>
  <span class="d num ${r.delta > 0 ? 'up' : ''}">${r.result === 'no-contest' || r.delta === null ? 'Unrated' : fmtDelta(r.delta)}</span></li>`).join('');

/* The field */
const field = createSingularity(document.querySelector('.backdrop'), {
  tint: '#5F77B8', base: '#030612', glow: 0.72, halftone: 0.85, dot: 5, dust: 0.65, lens: 0.4, spread: 0.36, warp: 0.03,
});
const voidBtn = document.getElementById('void');
let mode = 'idle';            // idle | searching | found
function place(immediate = false) {
  const r = voidBtn.getBoundingClientRect();
  const R = r.width / 2;
  const s = mode === 'searching' ? { radius: R * 0.9, disperse: -0.32, dissolve: 0 }
          : mode === 'found' ? { radius: R * 1.04, disperse: 0, dissolve: 0 }
          : { radius: R, disperse: 0, dissolve: 0 };
  field.set({ x: r.left + R, y: r.top + R, fade: 1, ...s }, immediate);
}
place(true);
addEventListener('resize', () => place(true));
addEventListener('scroll', () => place(true), { passive: true });
voidBtn.addEventListener('pointerenter', () => mode === 'idle' && field.setStyle({ glow: 0.95 }));
voidBtn.addEventListener('pointerleave', () => field.setStyle({ glow: 0.72 }));

/* Ranked controls */
function segmented(el, onChange) {
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    onChange?.(b);
  });
}
const kindEl = document.getElementById('kind');
const chosen = document.getElementById('chosen');
const chosenProp = document.getElementById('chosen-prop');
const hint = document.getElementById('kind-hint');
let proposition = FEATURED[0].proposition;
function setKind(kind) {
  kindEl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.kind === kind)));
  chosen.hidden = kind !== 'choose';
  hint.hidden = kind === 'choose';
  chosenProp.textContent = proposition;
  strip.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(kind === 'choose' && b.dataset.prop === proposition)));
}
segmented(kindEl, b => setKind(b.dataset.kind));
segmented(document.getElementById('side'));
segmented(document.getElementById('time'));

/* Matchmaking (mock) */
const title = document.getElementById('void-title');
const action = document.getElementById('void-action');
const meta = document.getElementById('void-meta');
const cancelBtn = document.getElementById('cancel');
const controls = [kindEl, chosen, hint];
let cancel = null;
function reset() {
  mode = 'idle';
  voidBtn.removeAttribute('aria-busy');
  title.textContent = 'Ranked'; action.textContent = 'Find an opponent'; meta.textContent = '05:00 each';
  cancelBtn.hidden = true;
  kindEl.hidden = false;
  setKind(kindEl.querySelector('[aria-pressed="true"]').dataset.kind);
  place();
}
voidBtn.addEventListener('click', () => {
  if (mode !== 'idle') return;
  mode = 'searching';
  voidBtn.setAttribute('aria-busy', 'true');
  title.textContent = 'Searching';
  action.textContent = `Opponents near ${PLAYER.elo}`;
  controls.forEach(c => (c.hidden = true));
  cancelBtn.hidden = false;
  place();
  cancel = mockSearch({
    onTick: s => { meta.textContent = fmtClock(s); },
    onFound: o => {
      mode = 'found';
      title.textContent = o.name;
      action.textContent = `Rated ${o.elo}. Opening the debate.`;
      meta.textContent = '';
      cancelBtn.hidden = true;
      place();
      setTimeout(reset, 3200);
    },
  });
});
cancelBtn.addEventListener('click', () => { cancel?.(); reset(); voidBtn.focus(); });

/* Strip of propositions */
const strip = document.getElementById('strip');
const rotation = [...FEATURED, ...TOPICS.filter(t => !FEATURED.includes(t)).slice(0, 6)];
strip.innerHTML = rotation.map(t => `
  <li><button type="button" aria-pressed="false" data-prop="${escapeHTML(t.proposition)}">
    <span class="c">${escapeHTML(t.category)}</span><span class="p">${escapeHTML(t.proposition)}</span>
  </button></li>`).join('');
strip.addEventListener('click', e => {
  const b = e.target.closest('button[data-prop]');
  if (!b || mode !== 'idle') return;
  proposition = b.dataset.prop;
  setKind('choose');
  voidBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

/* Private debate (mock) */
const invite = document.getElementById('invite');
document.getElementById('create').addEventListener('click', () => {
  const code = inviteCode();
  invite.innerHTML = `
    <code>${location.host}/custom-game/${code}</code>
    <button class="btn btn-secondary" type="button" id="copy">Copy link</button>
    <small>Works for 24 hours. The debate starts when they join.</small>`;
  invite.querySelector('#copy').addEventListener('click', e => {
    navigator.clipboard?.writeText(`${location.origin}/custom-game/${code}`).catch(() => {});
    e.currentTarget.textContent = 'Copied';
  });
});
