import { mountSwitcher, dotsHTML, escapeHTML } from '../shared/lab.js';
import { topBarHTML, brandHTML, tickLoaderHTML, clockHTML, setClock, toast, mountSheet, mountMenu } from '../shared/app.js';
import { ME, OPP, ROOM, PLAYER } from '../shared/data.js';

mountSwitcher('sheet-a');
const $ = id => document.getElementById(id);
$('top').innerHTML = topBarHTML(null);

/* Each section: what the piece is, the one rule for using it, then its states side by side.
   Specimens are the real classes from shared/app.css, so this page breaks when they do. */
const spec = (label, html, cls = '') => `<figure class="spec ${cls}"><div class="spec-in">${html}</div><figcaption>${label}</figcaption></figure>`;
const SECTIONS = [
  ['colour', 'Colour', 'Ivory on blue-black. Cobalt is the side arguing against, everywhere sides appear: clocks, arguments, the beam, the judge’s levels. Whose turn it is shows as brightness, never as colour. Where no sides appear, cobalt is the interface accent. Nothing is ever green, red or yellow.', () => `
    <div class="swatches">
      ${[['--bg', '#01020A', 'Ground'], ['--void', '#000000', 'Inside the singularity only'], ['--ivory', '#ECE6D8', 'Text, the ring, primary buttons'],
        ['--ivory-2', '#BDB7AA', 'Secondary text'], ['--ash', '#8E8B83', 'Tertiary text, labels'], ['--accent', '#93A4F0', 'The against side; elsewhere the accent']]
        .map(([v, hex, role]) => `<div class="sw"><span class="chip" style="background:${hex}"></span><b>${role}</b><code>${v} ${hex}</code></div>`).join('')}
    </div>`],
  ['type', 'Type', 'Cormorant for what people argue; Plex for the interface; Plex Mono only for clocks and ratings; Gloock for the one dramatic word on a screen.', () => `
    <div class="types">
      ${spec('Gloock, the one word: a verdict', `<span class="t-gloock">Won</span>`)}
      ${spec('Cormorant Garamond 500: propositions, arguments, titles', `<span class="t-serif">${escapeHTML(ROOM.proposition)}</span>`)}
      ${spec('IBM Plex Sans: the interface', `<span class="t-sans">Find a ranked debate. Five minutes each.</span>`)}
      ${spec('IBM Plex Mono: clocks, ratings, changes', `<span class="t-mono">04:12 &nbsp;1486 &nbsp;+16</span>`)}
    </div>`],
  ['bar', 'Top bar', 'Three places and your account. Signed out, the middle is empty and the only action is to sign in.', () => `
    ${spec('Signed in, on the leaderboard', `<div class="top mock">${topBarHTML('leaderboard')}</div>`, 'wide')}
    ${spec('Signed out', `<div class="top mock">${brandHTML()}<span></span><div class="account"><a class="btn btn-quiet" href="#">Sign in</a></div></div>`, 'wide')}
    ${spec('Account menu, open', `<div class="menu static" role="menu">
        <button type="button" role="menuitem">mara_k<small>1486, 37th on the leaderboard</small></button><hr>
        <button type="button" role="menuitem">Manage subscription</button><button type="button" role="menuitem">Change password</button><hr>
        <button type="button" role="menuitem">Sign out</button></div>`)}
    ${spec('Menu, working', `<div class="menu-wrap"><button class="btn btn-secondary" type="button" id="menu-btn">More</button><div class="menu" id="menu"></div></div>`)}`],
  ['buttons', 'Buttons', 'One primary per screen, named for what it does. Danger is outlined, never red, and always asks first.', () => `
    <div class="row-specs">
      ${spec('Primary', `<button class="btn btn-primary" type="button">Find a ranked debate</button>`)}
      ${spec('Secondary', `<button class="btn btn-secondary" type="button">Copy link</button>`)}
      ${spec('Quiet', `<button class="btn btn-quiet" type="button">Not now</button>`)}
      ${spec('Danger', `<button class="btn btn-danger" type="button">Forfeit</button>`)}
      ${spec('Disabled', `<button class="btn btn-primary" type="button" disabled>Send</button>`)}
      ${spec('Busy', `<button class="btn btn-primary busy-btn" type="button" aria-busy="true" disabled>${tickLoaderHTML('Sending')} Sending</button>`)}
      ${spec('Live, in the bar', `<a class="upgrade" href="#">Get unlimited debates</a>`)}
      ${spec('Link in text', `<span class="t-small">Already have an account? <a class="linkish" href="#">Sign in</a></span>`)}
    </div>`],
  ['fields', 'Fields', 'A visible label above every field. Errors are ivory words on an ivory rule, placed under the field, and say how to fix it.', () => `
    <div class="col-specs">
      ${spec('Text', `<label class="field ui"><span>Email</span><input type="email" value="mara@example.com" autocomplete="off"></label>`)}
      ${spec('Password, with show and hide', `<label class="field ui"><span>Password</span><span class="pw"><input type="password" value="correct horse" id="pw-demo" autocomplete="off"><button class="reveal" type="button" aria-pressed="false" id="pw-btn">Show</button></span><span class="hint-line">At least 8 characters.</span></label>`)}
      ${spec('Invalid', `<label class="field ui invalid"><span>Email</span><input type="email" value="mara@" aria-invalid="true" aria-describedby="e1" autocomplete="off"><span class="err" id="e1">That doesn’t look like an email address.</span></label>`)}
      ${spec('Whole-form error', `<p class="form-err" role="alert"><b>Email or password is wrong.</b> Check both, or reset your password.</p>`)}
      ${spec('Argument, with its limit', `<label class="field"><span>Your argument</span><textarea id="ta" rows="3" maxlength="2000">Caused, yes. Compelled, no. A thought can be shaped by words without being made of them.</textarea><span class="counter num" id="ta-n"></span></label>`, 'span2')}
    </div>`],
  ['choices', 'Choices', 'A segmented control for two or three options that change what follows. The pressed option is ivory.', () => `
    <div class="row-specs">
      ${spec('Two options', `<div class="seg" role="group" aria-label="Account" data-seg><button type="button" aria-pressed="true">Sign in</button><button type="button" aria-pressed="false">Create account</button></div>`)}
      ${spec('Three options', `<div class="seg" role="group" aria-label="Time each" data-seg><button type="button" aria-pressed="false">3 min</button><button type="button" aria-pressed="true">5 min</button><button type="button" aria-pressed="false">10 min</button></div>`)}
      ${spec('Side', `<div class="seg" role="group" aria-label="Your side" data-seg><button type="button" aria-pressed="true">For</button><button type="button" aria-pressed="false">Against</button></div>`)}
    </div>`],
  ['clocks', 'Clocks', 'Ticks for time left, mono for the exact time. Each clock wears its side’s colour; the running one is at full strength, the waiting one dimmed. Under 20 seconds it blinks once a second.', () => `
    <div class="clock-specs">
      ${spec('Yours, running', clockHTML('affirm', ME, { you: true }), 'c-run')}
      ${spec('Theirs, running (against: cobalt at full strength)', clockHTML('negate', OPP), 'c-opp')}
      ${spec('Yours, waiting', clockHTML('affirm', ME, { you: true }), 'c-wait')}
      ${spec('Theirs, waiting', clockHTML('negate', OPP), 'c-opp-wait')}
      ${spec('Under 20 seconds', clockHTML('affirm', ME, { you: true }), 'c-low')}
    </div>`],
  ['levels', 'Judge’s levels', 'Three dots per criterion: the only other circles on the site, after the singularity. Always shown with the words.', () => `
    <div class="row-specs">
      ${[3, 2, 1, 0].map(n => spec(['Not shown', 'Weak', 'Adequate', 'Strong'][n], `<span class="lvl">${dotsHTML(n)}<span>${['Not shown', 'Weak', 'Adequate', 'Strong'][n]}</span></span>`)).join('')}
    </div>`],
  ['dialogs', 'Dialogs', 'Only to confirm something that can’t be undone. The safe choice is focused first; the title states the consequence.', () => `
    <div class="col-specs">
      ${spec('Confirm forfeit', `<div class="dlg static" role="dialog" aria-label="Forfeit this debate?"><h2>Forfeit this debate?</h2>
        <p>theo.v wins and your rating drops as for a loss. You can’t undo this.</p>
        <div class="acts"><button class="btn btn-primary" type="button">Keep debating</button><button class="btn btn-danger" type="button">Forfeit</button></div></div>`)}
      ${spec('Working', `<button class="btn btn-secondary" type="button" id="dlg-open">Open the forfeit dialog</button>
        <dialog class="dlg" id="dlg"><h2>Forfeit this debate?</h2><p>theo.v wins and your rating drops as for a loss. You can’t undo this.</p>
        <form method="dialog" class="acts"><button class="btn btn-primary" value="keep" autofocus>Keep debating</button><button class="btn btn-danger" value="forfeit">Forfeit</button></form></dialog>`)}
    </div>`],
  ['drawer', 'Drawer', 'From the right, for long reading beside the page: the transcript, the proposition list. Escape and the scrim close it.', () => `
    ${spec('Working', `<button class="btn btn-secondary" type="button" id="drawer-open">Open the transcript</button>`)}`],
  ['toasts', 'Toasts', 'Short confirmations at the top right that leave by themselves, named after the action. Live news takes the cobalt rule.', () => `
    <div class="row-specs">
      ${spec('Neutral', `<div class="toast static"><b>Link copied</b><span>Send it to the person you want to debate.</span></div>`)}
      ${spec('Live', `<div class="toast live static"><b>theo.v asked to end the debate</b><span>Accept or keep debating.</span></div>`)}
      ${spec('Failed', `<div class="toast static"><b>Your argument wasn’t sent</b><span>It’s still in the box. Check your connection and send again.</span></div>`)}
      ${spec('Working', `<div class="acts"><button class="btn btn-secondary" type="button" data-toast="n">Neutral</button><button class="btn btn-secondary" type="button" data-toast="l">Live</button></div>`)}
    </div>`],
  ['loading', 'Loading and empty', 'Clock ticks lighting in sequence, never a spinner. Skeletons are still. Empty says what to do next.', () => `
    <div class="row-specs">
      ${spec('Tick loader', `<span class="loading-line">${tickLoaderHTML('Finding an opponent')} Finding an opponent</span>`)}
      ${spec('Skeleton lines', `<div class="skel-stack"><span class="skel" style="width:70%;height:1.1em"></span><span class="skel" style="width:92%"></span><span class="skel" style="width:58%"></span></div>`)}
      ${spec('Empty', `<div class="empty"><p>No finished debates yet.</p><a class="btn btn-primary" href="#">Play one from the arena</a></div>`, 'span2')}
    </div>`],
  ['allowance', 'Allowance and upgrade', 'Free players see what’s left today as plain segments. The upgrade asks once, when the last one is used, and is easy to decline.', () => `
    <div class="row-specs">
      ${spec('Today’s allowance', `<div class="allow"><div class="allowance">${Array.from({ length: PLAYER.dailyLimit }, (_, i) => `<i class="${i < PLAYER.debatesToday ? 'used' : ''}"></i>`).join('')}</div>
        <p class="t-small">${PLAYER.dailyLimit - PLAYER.debatesToday} of ${PLAYER.dailyLimit} free ranked debates left today.</p></div>`)}
      ${spec('All used', `<div class="allow"><div class="allowance">${'<i class="used"></i>'.repeat(PLAYER.dailyLimit)}</div>
        <p class="t-small">No free ranked debates left today. More at midnight.</p></div>`)}
      ${spec('Upgrade prompt', `<div class="dlg static up" role="dialog" aria-label="Get unlimited debates"><h2>You’ve used today’s five free debates.</h2>
        <p>Unlimited ranked and private debates for $15 a month. Cancel any time. Free debates come back at midnight.</p>
        <div class="acts"><button class="btn btn-primary" type="button">Get unlimited debates</button><button class="btn btn-quiet" type="button">Not now</button></div></div>`, 'span2')}
    </div>`],
];

$('nav').innerHTML = SECTIONS.map(([id, name]) => `<a href="#${id}">${name}</a>`).join('');
$('body').innerHTML = SECTIONS.map(([id, name, rule, html]) => `
  <section class="sh-sec" id="${id}" aria-labelledby="${id}-h">
    <div class="sh-label"><h2 id="${id}-h">${name}</h2><p>${rule}</p></div>
    <div class="sh-specs">${html()}</div>
  </section>`).join('');

/* ---------- Make the working specimens work ---------- */
const m = mountMenu($('menu-btn'), $('menu'));
m.render([{ label: 'Request end', note: 'theo.v has to agree', action: () => toast('End requested', 'theo.v can accept or keep debating.') }, 'sep',
  { label: 'Forfeit', action: () => $('dlg').showModal() }]);

$('pw-btn').addEventListener('click', e => {
  const show = $('pw-demo').type === 'password';
  $('pw-demo').type = show ? 'text' : 'password';
  e.currentTarget.textContent = show ? 'Hide' : 'Show';
  e.currentTarget.setAttribute('aria-pressed', String(show));
});
const count = () => { const n = $('ta').value.length; $('ta-n').textContent = `${n} / 2000`; $('ta-n').classList.toggle('near', n > 1800); };
$('ta').addEventListener('input', count); count();

document.querySelectorAll('[data-seg]').forEach(seg => seg.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) seg.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
}));

const clocks = { 'c-run': [212, true], 'c-opp': [96, true], 'c-wait': [180, false], 'c-opp-wait': [132, false], 'c-low': [14, true] };
for (const [cls, [s, run]] of Object.entries(clocks)) setClock(document.querySelector(`.${cls} .clock`), s, 300, { running: run });

$('dlg-open').addEventListener('click', () => $('dlg').showModal());
$('dlg').addEventListener('close', () => { if ($('dlg').returnValue === 'forfeit') toast('You forfeited', 'In the app this ends the debate.'); });

const sheet = mountSheet('Transcript');
sheet.body.innerHTML = `<ol class="transcript">${ROOM.turns.slice(0, 4).map((t, i) => `<li class="${i % 2 ? 'against' : 'for'}">
  <span class="by"><b>${i % 2 ? OPP.name : ME.name}</b>, turn ${i + 1}</span><p>${escapeHTML(t.text || t)}</p></li>`).join('')}</ol>`;
$('drawer-open').addEventListener('click', e => sheet.open(e.currentTarget));

document.addEventListener('click', e => {
  const b = e.target.closest('[data-toast]');
  if (!b) return;
  if (b.dataset.toast === 'n') toast('Link copied', 'Send it to the person you want to debate.');
  else toast('theo.v asked to end the debate', 'Accept or keep debating.', { tone: 'live' });
});
// Static specimens are pictures of a state: keep their buttons out of the tab order.
document.querySelectorAll('.static button, .static a, .mock a, .mock button').forEach(el => el.setAttribute('tabindex', '-1'));
