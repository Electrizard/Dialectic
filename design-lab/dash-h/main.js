import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, fmtClock, fmtDelta, escapeHTML, inviteCode, isThumb } from '../shared/lab.js';
import { FEATURED, PLAYER } from '../shared/data.js';
import { segmented, formHTML, recentHTML, mountDrawer, matchmaker, FORM } from '../shared/dash.js';
import { stateBar, toast, showCover, mountMenu, tickLoaderHTML } from '../shared/app.js';

mountSwitcher('dash-h');
const $ = id => document.getElementById(id);

/* Dashboard H: Dashboard G, unchanged in layout, with every state the app's dashboard can be in:
   the free plan and its daily limit, premium, the return from checkout, failures of checkout and
   the subscription page, a first visit, loading, and the private debate with a side and the life
   of its invite. In the app, checkout and the subscription page are Stripe's own pages. */
const LIMIT = PLAYER.dailyLimit;
const plan = { premium: false, used: PLAYER.debatesToday, fresh: false };
const limited = () => !plan.premium && plan.used >= LIMIT;

/* ---------- Left: who you are, and what today allows ---------- */
$('avatar').textContent = PLAYER.initials;
document.querySelector('.handle').textContent = PLAYER.username;
const allowanceHTML = used => `<div class="allowance" role="img" aria-label="${used} of ${LIMIT} free ranked debates used today">${Array.from({ length: LIMIT }, (_, i) => `<i class="${i < used ? 'used' : ''}"></i>`).join('')}</div>`;

function renderMe() {
  const formBox = document.querySelector('.me-form');
  if (plan.fresh) {
    $('elo').textContent = 1200;
    $('elo-sub').textContent = 'Everyone starts at 1200. Your first ranked debate moves it.';
    formBox.hidden = true;
    $('recent').innerHTML = '<li class="recent-empty">Debates you finish appear here, with the judge’s verdict and your rating change.</li>';
  } else {
    $('elo').textContent = PLAYER.elo;
    $('elo-sub').innerHTML = `<b class="up">${fmtDelta(PLAYER.weekDelta)}</b> this week. <b>${PLAYER.rank}th</b> on the leaderboard.`;
    formBox.hidden = false;
    $('form').innerHTML = formHTML();
    $('form-note').textContent = `Last ten: ${FORM.filter(f => f === 'w').length} won, ${FORM.filter(f => f === 'l').length} lost, ${FORM.filter(f => f === 'd').length} drawn`;
    $('recent').innerHTML = recentHTML(4);
  }
  if (plan.premium) {
    $('allow').innerHTML = '';
    $('allow-note').innerHTML = `Unlimited ranked debates. ${plan.used} played today.`;
  } else {
    const left = Math.max(0, LIMIT - plan.used);
    $('allow').innerHTML = allowanceHTML(plan.used);
    $('allow-note').innerHTML = left
      ? `${left} of ${LIMIT} free ranked debates left today. <a href="#" data-upgrade>Get unlimited debates</a>`
      : `No free ranked debates left today. They come back at midnight. <a href="#" data-upgrade>Get unlimited debates</a>`;
  }
  $('upgrade-link').hidden = plan.premium;
  renderMenu();
  if (typeof render === 'function') render();
}

/* ---------- The account menu ---------- */
const menu = mountMenu($('avatar'), $('acct-menu'));
function renderMenu() {
  menu.render([
    { label: 'Change password', action: () => { location.href = '../reset-a/index.html?state=change'; } },
    plan.premium
      ? { label: 'Manage subscription', note: 'Change or cancel, on Stripe', action: openPortal }
      : { label: 'Get unlimited debates', note: '$15 a month', action: startCheckout },
    'sep',
    { label: 'Sign out', action: () => { location.href = '../home-j/index.html'; } },
  ]);
}

/* ---------- Checkout and the subscription page (mock: Stripe's pages are skipped) ---------- */
const notice = $('notice');
let timer = 0;
function say(html) { notice.innerHTML = html; notice.hidden = !html; }
function becomePremium() {
  plan.premium = true;
  say('');
  renderMe();
  bar.set('premium');
  toast('Unlimited debates are on', 'Thanks for subscribing. Play ranked as often as you like.', { tone: 'live' });
}
function startCheckout() {
  $('up-dlg').open && $('up-dlg').close();
  say(`${tickLoaderHTML('Opening checkout')}<span>Opening checkout</span>`);
  // In the app this leaves for Stripe Checkout and comes back to the dashboard with a session id.
  timer = setTimeout(() => setState('checkout'), 1200);
}
function openPortal() {
  say(`${tickLoaderHTML('Opening your subscription')}<span>Opening your subscription settings</span>`);
  timer = setTimeout(() => { say(''); toast('Subscription settings opened', 'They’re in a new tab, on Stripe.'); }, 1200);
}
document.addEventListener('click', e => {
  const u = e.target.closest('[data-upgrade]');
  if (u) { e.preventDefault(); startCheckout(); }
  if (e.target.closest('[data-check]')) {
    say(`${tickLoaderHTML('Checking')}<span>Checking with Stripe</span>`);
    timer = setTimeout(becomePremium, 1000);
  }
});
$('up-later').addEventListener('click', () => $('up-dlg').close());

/* ---------- Right: the private debate, with a side, and the life of its invite ---------- */
segmented($('time'));
segmented($('pside'));
const inv = $('invite'), propBox = $('custom-prop');
const SIDE_TXT = { affirm: 'You argue for', negate: 'You argue against', any: 'Sides are drawn at random' };
function invite(st, detail = '') {
  const locked = st === 'busy' || st === 'out' || st === 'copy-failed';
  propBox.readOnly = locked;
  document.querySelectorAll('#pside button, #time button').forEach(b => { b.disabled = locked; });
  propBox.closest('.field').classList.toggle('invalid', st === 'empty');
  if (st === 'idle' || st === 'empty' || st === 'failed') {
    inv.innerHTML = `${st === 'empty' ? '<p class="err" role="alert">Write the proposition you want to debate.</p>' : ''}
      ${st === 'failed' ? '<p class="err" role="alert">The invite wasn’t created. Check your connection and try again.</p>' : ''}
      <button class="btn btn-secondary" type="button" id="create">${st === 'failed' ? 'Try again' : 'Create invite link'}</button>`;
  } else if (st === 'busy') {
    inv.innerHTML = `<button class="btn btn-secondary" type="button" aria-busy="true" disabled>${tickLoaderHTML('Creating the link')} Creating the link</button>`;
  } else {
    const side = document.querySelector('#pside [aria-pressed="true"]').dataset.side;
    inv.innerHTML = `<code id="inv-code">${location.host}/custom-game/${detail}</code>
      ${st === 'copy-failed' ? '<p class="err" role="alert">Couldn’t copy. Select the link above and copy it yourself.</p>' : ''}
      <button class="btn btn-secondary" type="button" id="copy">Copy link</button>
      <small>${SIDE_TXT[side]}. Waiting for someone to join; the debate opens here when they do. The link works for 24 hours.</small>
      <button class="btn btn-quiet" type="button" id="cancel-inv">Cancel invite</button>`;
    if (st === 'copy-failed') getSelection().selectAllChildren($('inv-code'));
  }
}
let code = inviteCode();
inv.addEventListener('click', e => {
  const id = e.target.closest('button')?.id;
  if (id === 'create') {
    if (!propBox.value.trim()) { invite('empty'); propBox.focus(); return; }
    invite('busy');
    timer = setTimeout(() => { code = inviteCode(); invite('out', code); }, 900);
  } else if (id === 'copy') {
    navigator.clipboard?.writeText($('inv-code').textContent).catch(() => {});
    toast('Link copied', 'Send it to the person you want to debate.');
  } else if (id === 'cancel-inv') {
    invite('idle');
    toast('Invite cancelled', 'The link no longer works.');
  }
});

/* ---------- States ---------- */
const STATES = [
  { id: 'free', label: 'Free plan' },
  { id: 'limit', label: 'All five used' },
  { id: 'premium', label: 'Premium' },
  { id: 'checkout', label: 'Back from checkout' },
  { id: 'checkout-slow', label: 'Payment confirming' },
  { id: 'checkout-failed', label: 'Checkout didn’t open' },
  { id: 'portal-failed', label: 'Subscription didn’t open' },
  { id: 'fresh', label: 'First visit' },
  { id: 'invite', label: 'Invite waiting' },
  { id: 'invite-failed', label: 'Invite failed' },
  { id: 'loading', label: 'Loading' },
  { id: 'load-failed', label: 'Didn’t load' },
];
function setState(id) {
  clearTimeout(timer);
  showCover(null); say('');
  if ($('up-dlg').open) $('up-dlg').close();
  Object.assign(plan, { premium: false, used: PLAYER.debatesToday, fresh: false });
  invite('idle');
  if (id === 'limit') plan.used = LIMIT;
  if (id === 'premium' || id === 'portal-failed') { plan.premium = true; plan.used = 4; }
  if (id === 'fresh') { plan.fresh = true; plan.used = 0; }
  renderMe();
  if (id === 'limit' && !isThumb) $('up-dlg').show();
  else if (id === 'checkout') {
    say(`${tickLoaderHTML('Confirming your payment')}<span>Confirming your payment</span>`);
    timer = setTimeout(becomePremium, 1800);
  } else if (id === 'checkout-slow') {
    say(`<span>Payment received. Your plan updates in a moment.</span><button class="btn btn-quiet" type="button" data-check>Check again</button>`);
  } else if (id === 'checkout-failed') {
    toast('Checkout didn’t open', 'Nothing was charged. Try again in a moment.');
  } else if (id === 'portal-failed') {
    toast('Your subscription settings didn’t open', 'Try again in a moment. Your plan hasn’t changed.');
  } else if (id === 'invite') {
    invite('out', code);
  } else if (id === 'invite-failed') {
    invite('failed');
  } else if (id === 'loading') {
    showCover({ loading: true, title: 'Opening the arena' });
  } else if (id === 'load-failed') {
    showCover({ title: 'Your arena didn’t load.', text: 'Check your connection, then reload. Your rating and your debates are safe.', actions: '<button class="btn btn-primary" type="button" data-reload>Reload</button>' });
  }
}

/* Centre: the void, in Homepage F's cobalt field */
const core = document.getElementById('core');
const voidEl = document.getElementById('void');
const satsEl = document.getElementById('sats');
const lines = document.getElementById('orbit-lines');
const foot = core.querySelector('.core-foot');
const GLOW = 0.72;
const field = createSingularity(document.querySelector('.backdrop'), {
  ink: '#ECE6D8', tint: '#3A4FB8', base: '#02030F', glow: GLOW, halftone: 0.6, dot: 5, dust: 0.6, lens: 0.4, spread: 0.3, warp: 0.03,
});

/* Six featured propositions, one from each field, evenly spaced on the orbit. */
const ORBIT = FEATURED;
satsEl.innerHTML = ORBIT.map((t, i) => `
  <li>
    <button class="sat" type="button" aria-pressed="false" data-i="${i}">
      <span class="c">${escapeHTML(t.category)}</span><span class="p">${escapeHTML(t.proposition)}</span>
    </button>
  </li>`).join('') + ORBIT.map(() => '<span class="pin"></span>').join('');
const satItems = [...satsEl.querySelectorAll('li')];
const pins = [...satsEl.querySelectorAll('.pin')];

const PERIOD = 240;                                   // seconds per revolution
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const mobile = () => innerWidth <= 760;
let phase = -Math.PI / 2 + Math.PI / 6;               // start with no label at the exact top or bottom
let orbit = null;                                     // { cx, cy, R, rx, ry, LW, LH[] } in core coordinates
let geo = null;                                       // the void in page coordinates, for the canvas

function layout(immediate = false) {
  const w = core.clientWidth, h = core.clientHeight;
  if (mobile()) {
    orbit = null;
    lines.innerHTML = '';
    voidEl.style.cssText = '';
    const r = voidEl.getBoundingClientRect();
    geo = { R: r.width / 2, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  } else {
    const LW = satItems[0].offsetWidth;
    const LH = satItems.map(li => li.offsetHeight);
    const maxLH = Math.max(...LH);
    const cy = (h - foot.offsetHeight) / 2;
    const cx = w / 2;
    // Room for a label beside the void at the sides, and above or below it at the poles.
    const R = Math.max(110, Math.min(w / 2 - LW - 20, (cy - maxLH - 18) / 1.3, 300));
    const rx = R + LW / 2 + 14;
    const ry = Math.min(R * 1.3, cy - maxLH - 18);
    orbit = { cx, cy, R, rx, ry, LW, LH };
    Object.assign(voidEl.style, { left: `${cx - R}px`, top: `${cy - R}px`, width: `${2 * R}px`, height: `${2 * R}px` });
    const cr = core.getBoundingClientRect();
    geo = { R, x: cr.left + cx, y: cr.top + cy };
  }
  draw();
  place(immediate);
}

/* Positions every satellite for the current phase. */
function draw() {
  if (!orbit) return;
  const { cx, cy, R, rx, ry, LW, LH } = orbit;
  let sel = '';
  satItems.forEach((li, i) => {
    const a = phase + i * (2 * Math.PI / ORBIT.length);
    const c = Math.cos(a), s = Math.sin(a);
    const x = cx + rx * c, y = cy + ry * s;
    // The label sits outside the orbit: above it at the top, below at the bottom, level at the sides.
    const ly = y + s * (LH[i] / 2 + 14);
    const depth = (s + 1) / 2;                          // 0 at the far side (top), 1 nearest
    li.style.transform = `translate(${x - LW / 2}px, ${ly - LH[i] / 2}px) scale(${0.94 + 0.06 * depth})`;
    li.style.opacity = String(0.66 + 0.34 * depth);
    pins[i].style.transform = `translate(${x}px, ${y}px)`;
    if (i === selected) {
      const t = Math.atan2(y - cy, x - cx);
      sel = `<line x1="${x}" y1="${y}" x2="${cx + Math.cos(t) * (R + 24)}" y2="${cy + Math.sin(t) * (R + 24)}"/>`;
    }
  });
  lines.innerHTML = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>${sel}`;
}

/* The drift. It stops while you point at or focus a proposition, while you choose a side,
   while the list of all propositions is open, and for people who prefer reduced motion. */
const drawerOpen = () => !!document.querySelector('.drawer.open');
const held = () => reduced.matches || !pop.hidden || drawerOpen() || satsEl.matches(':hover') || satsEl.matches(':focus-within');
let last = performance.now();
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (orbit && !held() && !document.hidden) {
    phase += dt * 2 * Math.PI / PERIOD;
    draw();
  }
  requestAnimationFrame(tick);
}

let mode = 'idle';
function place(immediate = false) {
  if (!geo) return;
  const { R, x, y } = geo;
  const s = mode === 'searching' ? { radius: R * 0.9, disperse: -0.28 }
          : mode === 'found' ? { radius: R * 1.04, disperse: 0 }
          : { radius: R, disperse: 0 };
  // A tighter halo than D, so the orbiting labels sit on dark sky rather than on the light.
  field.setStyle({ spread: Math.min(0.22, 30 / R) });
  field.set({ x, y, dissolve: 0, fade: 1, ...s }, immediate);
}
addEventListener('resize', () => layout(true));
addEventListener('scroll', () => layout(true), { passive: true });
voidEl.addEventListener('pointerenter', () => mode === 'idle' && field.setStyle({ glow: 0.9 }));
voidEl.addEventListener('pointerleave', () => field.setStyle({ glow: GLOW }));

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
resetBtn.addEventListener('click', () => { choice = null; selected = -1; render(); layout(); vCta.focus(); });

const SIDE = { for: 'You argue for', against: 'You argue against', either: 'Either side' };
function render(detail) {
  vCta.textContent = limited() ? 'Get unlimited debates' : 'Find an opponent';
  voidEl.classList.toggle('chosen', !!choice && mode === 'idle');
  voidEl.classList.toggle('busy', mode === 'searching');
  voidEl.classList.toggle('found', mode === 'found');
  satsEl.querySelectorAll('.sat').forEach((b, i) => b.setAttribute('aria-pressed', String(i === selected)));
  pins.forEach((p, i) => p.classList.toggle('on', i === selected));
  resetBtn.hidden = !choice || mode !== 'idle';
  browseBtn.hidden = mode !== 'idle';
  vCta.hidden = mode !== 'idle';
  cancelBtn.hidden = mode !== 'searching';
  if (mode === 'searching') {
    vMode.textContent = 'Searching';
    vProp.textContent = `Opponents near ${PLAYER.elo}`;
    vSub.textContent = choice ? `${SIDE[choice.side]}: ${choice.topic.proposition}` : 'Quick play';
    vMeta.textContent = fmtClock(detail?.seconds ?? 0);
  } else if (mode === 'found') {
    vMode.textContent = detail.name;
    vProp.textContent = `Rated ${detail.elo}`;
    vSub.textContent = 'Opening the debate.';
    vMeta.textContent = '';
  } else if (choice) {
    vMode.textContent = SIDE[choice.side];
    vProp.textContent = choice.topic.proposition;
    vSub.textContent = choice.topic.category;
    vMeta.textContent = '05:00 each';
  } else if (limited()) {
    vMode.textContent = 'Ranked';
    vProp.textContent = 'Five of five today';
    vSub.textContent = 'Free ranked debates come back at midnight. Private debates are always open.';
    vMeta.textContent = '';
  } else {
    vMode.textContent = 'Ranked';
    vProp.textContent = 'Quick play';
    vSub.textContent = `Dialectic chooses the proposition and your side, or pick one ${mobile() ? 'below' : 'from the orbit'}.`;
    vMeta.textContent = '05:00 each';
  }
}

const mm = matchmaker((state, detail) => {
  const was = mode;
  mode = state;
  render(detail);
  place();
  if (state === 'searching' && was !== 'searching') cancelBtn.focus();
  if (state === 'idle' && was !== 'idle' && document.activeElement === document.body) vCta.focus();
});
const start = () => { if (limited()) { $('up-dlg').showModal(); return; } if (mode === 'idle') mm.start(); };
vCta.addEventListener('click', start);
// The whole disc is a target too; the button inside it is what keyboards and screen readers use.
voidEl.addEventListener('click', e => { if (!e.target.closest('button')) start(); });
cancelBtn.addEventListener('click', () => { mm.cancel(); vCta.focus(); });

render();
document.fonts.ready.then(() => layout(true));
layout(true);
requestAnimationFrame(tick);

const bar = stateBar(STATES, setState, { initial: 'free' });
