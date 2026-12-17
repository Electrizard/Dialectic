import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, escapeHTML } from '../shared/lab.js';
import { FIELD, brandHTML, stateBar, toast, ARENA } from '../shared/app.js';

mountSwitcher('auth-a');
const $ = id => document.getElementById(id);
$('brand').outerHTML = brandHTML();

/* The homepage's horizon, low and still, behind the dialog. */
const field = createSingularity($('cosmos'), { ...FIELD, glow: 0.6, dust: 0.4, speed: 0.4 });
function place() { field.set({ x: innerWidth / 2, y: innerHeight * 1.12, radius: Math.min(innerWidth * 0.46, 760), fade: 1 }, true); }
addEventListener('resize', place);
place();

const dlg = $('auth'), paneEl = $('pane'), tabs = $('tabs'), scrim = $('scrim');
const EMAIL = 'mara.k@example.com';

const STATES = [
  { id: 'in', label: 'Sign in' },
  { id: 'up', label: 'Create account' },
  { id: 'forgot', label: 'Forgot password' },
  { id: 'sent', label: 'Reset link sent' },
  { id: 'confirm', label: 'Confirm your email' },
  { id: 'error', label: 'Sign in failed' },
  { id: 'username', label: 'Username missing' },
  { id: 'busy', label: 'Signing in' },
];

const pw = (id, label, { value = '', autocomplete, hint = '', extra = '' } = {}) => `
  <label class="field ui" for="${id}">
    <span class="lbl-row"><span>${label}</span>${extra}</span>
    <span class="pw"><input id="${id}" name="${id}" type="password" autocomplete="${autocomplete}" value="${escapeHTML(value)}" required>
      <button class="reveal" type="button" aria-controls="${id}" aria-pressed="false">Show</button></span>
    ${hint ? `<span class="hint-line">${hint}</span>` : ''}
    <span class="err" id="${id}-err"></span>
  </label>`;
const text = (id, label, { type = 'text', value = '', autocomplete, hint = '' } = {}) => `
  <label class="field ui" for="${id}">
    <span>${label}</span>
    <input id="${id}" name="${id}" type="${type}" autocomplete="${autocomplete}" value="${escapeHTML(value)}" required spellcheck="false">
    ${hint ? `<span class="hint-line">${hint}</span>` : ''}
    <span class="err" id="${id}-err"></span>
  </label>`;

/* Each pane: a title, what to fill in, one action and the way back. */
const PANES = {
  in: v => `
    <h2 id="auth-title">Sign in</h2>
    <form class="a-form" data-kind="in" novalidate>
      ${v.formErr ? `<p class="form-err" role="alert">${v.formErr}</p>` : ''}
      ${text('email', 'Email', { type: 'email', value: v.email ?? '', autocomplete: 'email' })}
      ${pw('password', 'Password', { value: v.password ?? '', autocomplete: 'current-password', extra: '<button class="linkish" type="button" data-go="forgot">Forgot password?</button>' })}
      <button class="btn btn-primary submit" type="submit"${v.busy ? ' aria-busy="true" disabled' : ''}>${v.busy ? 'Signing in' : 'Sign in'}</button>
    </form>
    <p class="a-foot">New to Dialectic? <button class="linkish" type="button" data-go="up">Create an account</button></p>`,
  up: v => `
    <h2 id="auth-title">Create your account</h2>
    <form class="a-form" data-kind="up" novalidate>
      ${text('username', 'Username', { value: v.username ?? '', autocomplete: 'username', hint: 'Opponents and the leaderboard see this. Letters, numbers, dots and underscores.' })}
      ${text('email', 'Email', { type: 'email', value: v.email ?? '', autocomplete: 'email' })}
      ${pw('password', 'Password', { value: v.password ?? '', autocomplete: 'new-password', hint: 'At least 8 characters.' })}
      <button class="btn btn-primary submit" type="submit">Create account</button>
    </form>
    <p class="a-foot">Already have an account? <button class="linkish" type="button" data-go="in">Sign in</button></p>`,
  forgot: v => `
    <h2 id="auth-title">Reset your password</h2>
    <p class="a-lead">Enter the email you signed up with. If it has an account, we’ll send it a link to choose a new password.</p>
    <form class="a-form" data-kind="forgot" novalidate>
      ${text('email', 'Email', { type: 'email', value: v.email ?? '', autocomplete: 'email' })}
      <button class="btn btn-primary submit" type="submit">Send reset link</button>
    </form>
    <p class="a-foot"><button class="linkish" type="button" data-go="in">Back to sign in</button></p>`,
  sent: v => `
    <h2 id="auth-title">Check your email</h2>
    <p class="a-lead">If <b>${escapeHTML(v.email || EMAIL)}</b> has an account, a link to reset its password is on its way. It works once, for an hour.</p>
    <p class="a-note">Not there? Check your spam folder, or try again in a minute.</p>
    <div class="a-acts"><button class="btn btn-secondary" type="button" data-go="in">Back to sign in</button><button class="btn btn-quiet" type="button" data-go="forgot">Send it again</button></div>`,
  confirm: v => `
    <h2 id="auth-title">Confirm your email</h2>
    <p class="a-lead">We sent a link to <b>${escapeHTML(v.email || EMAIL)}</b>. Open it to confirm your account, then sign in.</p>
    <p class="a-note">Not there? Check your spam folder, or try again in a minute.</p>
    <div class="a-acts"><button class="btn btn-secondary" type="button" data-go="in">Back to sign in</button></div>`,
};
const TAB_OF = { in: 'in', up: 'up', error: 'in', busy: 'in', username: 'up' };

let current = 'in';
function show(id, v = {}) {
  const preset = {
    error: { pane: 'in', email: EMAIL, formErr: 'That email and password don’t match an account. Check them, or <button class="linkish" type="button" data-go="forgot">reset your password</button>.' },
    busy: { pane: 'in', email: EMAIL, password: 'correct horse', busy: true },
    username: { pane: 'up', email: EMAIL, password: 'correct horse', invalid: { username: 'Choose a username to create your account.' } },
  }[id] || {};
  const st = { pane: id, ...preset, ...v };
  current = st.pane;
  tabs.hidden = !TAB_OF[id] && !TAB_OF[st.pane];
  tabs.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pane === (TAB_OF[id] || st.pane))));
  paneEl.innerHTML = PANES[st.pane](st);
  for (const [k, msg] of Object.entries(st.invalid || {})) setErr(k, msg);
  if (st.busy) paneEl.querySelectorAll('input').forEach(i => { i.readOnly = true; });
  if (!dlg.open) { dlg.show(); scrim.hidden = false; }
  const first = paneEl.querySelector('.field.invalid input') || paneEl.querySelector('input:not([value]), input[value=""]') || paneEl.querySelector('input, .btn');
  first?.focus({ preventScroll: true });
}

function setErr(name, msg) {
  const f = paneEl.querySelector(`#${name}`)?.closest('.field');
  if (!f) return;
  f.classList.toggle('invalid', !!msg);
  f.querySelector('.err').textContent = msg || '';
  f.querySelector('input').setAttribute('aria-invalid', String(!!msg));
  if (msg) f.querySelector('input').setAttribute('aria-describedby', `${name}-err`);
}

/* Mock checks, in the words the page would use. */
paneEl.addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target, kind = form.dataset.kind;
  const val = n => form.querySelector(`#${n}`)?.value.trim() ?? '';
  const errs = {};
  if (kind === 'up' && !val('username')) errs.username = 'Choose a username to create your account.';
  else if (kind === 'up' && !/^[A-Za-z0-9._]{3,20}$/.test(val('username'))) errs.username = 'Use 3 to 20 letters, numbers, dots or underscores.';
  if (!val('email')) errs.email = 'Enter your email.';
  else if (!/^\S+@\S+\.\S+$/.test(val('email'))) errs.email = 'That doesn’t look like an email address.';
  if (kind !== 'forgot' && !val('password')) errs.password = 'Enter your password.';
  else if (kind === 'up' && val('password').length < 8) errs.password = 'Use at least 8 characters.';
  ['username', 'email', 'password'].forEach(n => setErr(n, errs[n]));
  if (Object.keys(errs).length) { form.querySelector('.field.invalid input')?.focus(); return; }

  const email = val('email');
  if (kind === 'forgot') return go('sent', { email });
  if (kind === 'up') return go('confirm', { email });
  show('in', { email, password: val('password'), busy: true });
  setTimeout(() => {
    if (val('password') === 'wrong') return go('error', { email });
    toast('Signed in', 'Welcome back, mara_k.');
    setTimeout(() => { location.href = ARENA; }, 900);
  }, 900);
});

paneEl.addEventListener('click', e => {
  const r = e.target.closest('.reveal');
  if (r) {
    const input = r.previousElementSibling, showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    r.textContent = showing ? 'Show' : 'Hide';
    r.setAttribute('aria-pressed', String(!showing));
    return;
  }
  const g = e.target.closest('[data-go]');
  if (g) go(g.dataset.go, { email: paneEl.querySelector('#email')?.value.trim() });
});
tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.pane, { email: paneEl.querySelector('#email')?.value.trim() }); });
document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => go(b.dataset.open)));
// Lab note: the dialog opens without the browser's modal lock so the state bar stays usable;
// the app's dialog would be modal (focus kept inside, Escape closes).
const close = () => { dlg.close(); scrim.hidden = true; };
$('close').addEventListener('click', close);
scrim.addEventListener('click', close);
dlg.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

function go(id, v) {
  bar.set(id);
  const u = new URL(location.href); u.searchParams.set('state', id); history.replaceState(null, '', u);
  show(id, v);
}
const bar = stateBar(STATES, id => show(id), { thumb: 'in' });
