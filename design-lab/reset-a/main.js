import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher } from '../shared/lab.js';
import { FIELD, brandHTML, topBarHTML, stateBar, toast, ARENA } from '../shared/app.js';

mountSwitcher('reset-a');
const $ = id => document.getElementById(id);
const top = $('top'), body = $('body'), mark = $('mark');

/* A still, distant singularity above a narrow column. */
const field = createSingularity($('cosmos'), { ...FIELD, glow: 0.55, dust: 0.16, speed: 0.25 });
let lit = false;
function place(immediate = true) {
  const r = mark.getBoundingClientRect();
  field.setStyle({ spread: 0.2, glow: lit ? 0.85 : 0.55 });
  field.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width / 2, fade: 1 }, immediate);
}
addEventListener('resize', () => place());
addEventListener('scroll', () => place(), { passive: true });

const STATES = [
  { id: 'set', label: 'Choose a password' },
  { id: 'mismatch', label: 'Passwords differ' },
  { id: 'expired', label: 'Link expired' },
  { id: 'change', label: 'Signed in' },
  { id: 'done', label: 'Changed' },
];

const pw = (id, label, value = '', hint = '') => `
  <label class="field ui" for="${id}"><span>${label}</span>
    <span class="pw"><input id="${id}" type="password" autocomplete="new-password" value="${value}">
      <button class="reveal" type="button" aria-pressed="false">Show</button></span>
    ${hint ? `<span class="hint-line">${hint}</span>` : ''}<span class="err" id="${id}-err"></span></label>`;

const form = (title, lead, action, a = '', b = '') => `
  <h1>${title}</h1>
  ${lead ? `<p class="lead">${lead}</p>` : ''}
  <form id="form" novalidate>
    ${pw('pw1', 'New password', a, 'At least 8 characters.')}
    ${pw('pw2', 'Confirm new password', b)}
    <button class="btn btn-primary" type="submit" id="save">${action}</button>
  </form>`;

let signedIn = false;
function show(id) {
  signedIn = id === 'change';
  top.innerHTML = signedIn ? topBarHTML(null) : `${brandHTML()}<span></span><span></span>`;
  top.classList.toggle('out', !signedIn);
  lit = id === 'done';
  if (id === 'set' || id === 'mismatch') {
    body.innerHTML = form('Choose a new password', 'For <b>mara.k@example.com</b>. You’ll be signed in when it’s saved.', 'Save new password',
      id === 'mismatch' ? 'correct horse' : '', id === 'mismatch' ? 'correct hors' : '');
    if (id === 'mismatch') setErr('pw2', 'The two passwords don’t match.');
  } else if (id === 'change') {
    body.innerHTML = form('Change your password', 'You’re signed in as <b>mara_k</b>. Other devices stay signed in.', 'Change password')
      + `<p class="back"><a class="linkish" href="${ARENA}">Back to the arena</a></p>`;
  } else if (id === 'expired') {
    body.innerHTML = `<h1>This link no longer works</h1>
      <p class="lead">Reset links work once, for an hour, and only the newest one counts. Ask for another and open the latest email.</p>
      <div class="acts"><a class="btn btn-primary" href="../auth-a/index.html?state=forgot">Send a new link</a><a class="btn btn-quiet" href="../auth-a/index.html?state=in">Sign in</a></div>`;
  } else if (id === 'done') {
    body.innerHTML = `<h1>Password changed</h1>
      <p class="lead">Use it the next time you sign in.</p>
      <div class="acts"><a class="btn btn-primary" href="${ARENA}">Go to the arena</a></div>`;
  }
  requestAnimationFrame(() => place(false));
  body.querySelector('.field.invalid input, input')?.focus({ preventScroll: true });
}

function setErr(id, msg) {
  const f = $(id)?.closest('.field');
  if (!f) return;
  f.classList.toggle('invalid', !!msg);
  f.querySelector('.err').textContent = msg || '';
  $(id).setAttribute('aria-invalid', String(!!msg));
}

body.addEventListener('click', e => {
  const r = e.target.closest('.reveal');
  if (!r) return;
  const i = r.previousElementSibling, on = i.type === 'password';
  i.type = on ? 'text' : 'password';
  r.textContent = on ? 'Hide' : 'Show';
  r.setAttribute('aria-pressed', String(on));
});
body.addEventListener('submit', e => {
  e.preventDefault();
  const a = $('pw1').value, b = $('pw2').value;
  setErr('pw1', a.length < 8 ? 'Use at least 8 characters.' : '');
  setErr('pw2', a.length >= 8 && a !== b ? 'The two passwords don’t match.' : '');
  if (a.length < 8 || a !== b) return;
  const btn = $('save');
  btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Saving';
  setTimeout(() => {
    if (signedIn) toast('Password changed');
    bar.set('done'); const u = new URL(location.href); u.searchParams.set('state', 'done'); history.replaceState(null, '', u);
    show('done');
  }, 800);
});

const bar = stateBar(STATES, show, { thumb: 'set' });
document.fonts.ready.then(() => place());
