import { createSingularity } from '../shared/singularity.js';
import { mountSwitcher, motionAllowed, inviteCode } from '../shared/lab.js';
import { FIELD, brandHTML, topBarHTML, stateBar, tickLoaderHTML, toast, ARENA } from '../shared/app.js';
import { ROOM } from '../shared/data.js';

mountSwitcher('join-a');
const $ = id => document.getElementById(id);
const main = $('main'), voidEl = $('void'), top = $('top');
const mode = $('v-mode'), prop = $('v-prop'), sub = $('v-sub'), act = $('v-act');
const field = createSingularity($('cosmos'), FIELD);

/* The invite is an open seat at Match A's table: the proposition in the void, the two sides at
   its rim, one of them waiting for you. */
let look = { scale: 1, disperse: 0, glow: 0.72 };
function place(immediate = false) {
  const r = voidEl.getBoundingClientRect();
  const R = r.width / 2, y = r.top + R;
  field.setStyle({ spread: Math.min(0.2, 30 / R), glow: look.glow });
  field.set({ x: r.left + R, y, radius: R * look.scale, disperse: look.disperse, fade: 1 }, immediate);
  main.style.setProperty('--off', `${R * 1.42 + 24}px`);
  main.style.setProperty('--cy', `${y - main.getBoundingClientRect().top}px`);
}
addEventListener('resize', () => place(true));

const STATES = [
  { id: 'checking', label: 'Checking' },
  { id: 'valid', label: 'Open invite' },
  { id: 'signed-out', label: 'Signed out' },
  { id: 'own', label: 'Your own invite' },
  { id: 'expired', label: 'Can’t be used' },
  { id: 'joining', label: 'Joining' },
];
const LINK = `${location.host}/custom-game/${inviteCode()}`;
let timer = 0;

function show(id) {
  clearTimeout(timer);
  const signedOut = id === 'signed-out';
  top.innerHTML = signedOut
    ? `${brandHTML()}<span></span><div class="account"><a class="btn btn-quiet" href="../auth-a/index.html?state=in">Sign in</a></div>`
    : topBarHTML(null);
  voidEl.className = `void ${id}`;
  main.classList.toggle('met', ['valid', 'signed-out', 'joining', 'own'].includes(id));
  $('me-name').textContent = id === 'own' ? 'Open' : signedOut ? 'You' : 'You';
  $('me-elo').textContent = id === 'own' ? 'Whoever accepts' : signedOut ? 'once you sign in' : 'mara_k, 1486';
  prop.textContent = id === 'expired' || id === 'checking' ? '' : ROOM.proposition;
  look = { scale: 1.04, disperse: 0, glow: 0.72 };

  if (id === 'checking') {
    mode.innerHTML = `${tickLoaderHTML('Checking the invite')}`;
    sub.textContent = 'Checking the invite';
    act.innerHTML = '';
    look = { scale: 0.92, disperse: -0.24, glow: 0.6 };
    timer = setTimeout(() => go('valid'), 1600);
  } else if (id === 'valid') {
    mode.textContent = 'theo.v invites you to debate';
    sub.textContent = 'Five minutes each. A private debate, so it isn’t rated.';
    act.innerHTML = `<button class="v-btn primary" type="button" data-act="accept">Accept and start</button><a class="v-link" href="${ARENA}">Not now</a>`;
  } else if (id === 'signed-out') {
    mode.textContent = 'theo.v invites you to debate';
    sub.textContent = 'Five minutes each. Sign in or create an account to take the other side.';
    act.innerHTML = `<a class="v-btn primary" href="../auth-a/index.html?state=in">Sign in to accept</a><a class="v-link" href="../auth-a/index.html?state=up">Create an account</a>`;
  } else if (id === 'own') {
    mode.textContent = 'This is your invite';
    sub.textContent = 'Send the link to the person you want to debate. It starts when they accept, and works for 24 hours.';
    act.innerHTML = `<code class="link">${LINK}</code><button class="v-btn" type="button" data-act="copy">Copy link</button>`;
    look = { scale: 1, disperse: -0.1, glow: 0.66 };
  } else if (id === 'expired') {
    mode.textContent = 'This invite can’t be used';
    sub.textContent = 'It has expired, someone has already accepted it, or the link is incomplete. Ask whoever sent it for a new one.';
    act.innerHTML = `<a class="v-btn primary" href="${ARENA}">Back to the arena</a>`;
    look = { scale: 0.96, disperse: 0.12, glow: 0.36 };
  } else if (id === 'joining') {
    mode.textContent = 'Opening the debate';
    sub.innerHTML = tickLoaderHTML('Opening the debate');
    act.innerHTML = '';
    look = { scale: 0.98, disperse: -0.3, glow: 0.8 };
    timer = setTimeout(() => { location.href = '../room-d/index.html?state=opening&enter'; }, motionAllowed() ? 1700 : 600);
  }
  place();
}

act.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'accept') go('joining');
  if (b.dataset.act === 'copy') { navigator.clipboard?.writeText(LINK).catch(() => {}); b.textContent = 'Copied'; toast('Link copied', 'Send it to the person you want to debate.'); }
});

function go(id) {
  bar.set(id);
  const u = new URL(location.href); u.searchParams.set('state', id); history.replaceState(null, '', u);
  show(id);
}
const bar = stateBar(STATES, show, { initial: 'checking', thumb: 'valid' });
document.fonts.ready.then(() => place(true));
place(true);
