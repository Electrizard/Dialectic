// Round six: the parts of the debate room every direction shares. Each page lays out its own
// transcript; this wires the composer, the More menu, the forfeit dialog, the end request, the
// status line and the clocks to the mock game in room.js.

import { ROOM } from './data.js';
import { clockHTML, setClock, mountMenu, brandHTML, showCover, toast } from './app.js';
import { createRoom, statusText, ROOM_STATES, RESULT_URL, MAX, TOTAL, ME } from './room.js';
import { stateBar } from './app.js';

/**
 * mountRoom({ onRender, clockOpts }) -> room
 * Expects these ids on the page: brand, prop, more, menu, c-me, c-opp, end-ask, end-yes, end-no,
 * status, composer, composer-text, count, send, over, forfeit-dlg, ff-yes, ff-no.
 * onRender(s, change) runs after the shared parts update, for everything but clock ticks;
 * onTick(s) runs on ticks.
 */
export function mountRoom({ onRender, onTick, clockOpts = {}, resultUrl = RESULT_URL, agreeToEnd = false, menuExtra = [] } = {}) {
  const $ = id => document.getElementById(id);
  $('brand').outerHTML = brandHTML();
  $('prop').textContent = ROOM.proposition;
  $('c-me').outerHTML = clockHTML('affirm', ROOM.me, { you: true, ...clockOpts }).replace('class="clock', 'id="c-me" class="clock');
  $('c-opp').outerHTML = clockHTML('negate', ROOM.opp, clockOpts).replace('class="clock', 'id="c-opp" class="clock');

  const text = $('composer-text'), count = $('count'), send = $('send'), status = $('status');
  const endAsk = $('end-ask'), over = $('over'), form = $('composer'), dlg = $('forfeit-dlg');

  const room = createRoom(render, { onEnd: kind => { location.href = resultUrl(kind); }, agreeToEnd });
  const menu = mountMenu($('more'), $('menu'));

  function clocks(s) {
    setClock($('c-me'), s.clocks.affirm, TOTAL, { running: !s.over && !s.sending && s.turn === ME });
    setClock($('c-opp'), s.clocks.negate, TOTAL, { running: !s.over && s.turn !== ME });
  }

  function render(s, change) {
    clocks(s);
    if (change === 'tick') { onTick?.(s); return; }
    status.textContent = statusText(room);
    status.classList.toggle('live', room.myTurn);
    endAsk.hidden = s.endRequest !== 'them' || !!s.over;

    // The composer: you can draft during theo.v's turn; only Send waits for yours.
    form.hidden = !!s.over;
    over.hidden = !s.over;
    if (document.activeElement !== text || change === 'state' || change === 'sent') text.value = s.draft;
    text.placeholder = room.myTurn
      ? (s.turns.length ? 'Answer theo.v' : 'Make your opening argument')
      : 'You can draft while theo.v writes';
    text.readOnly = s.sending;
    updateCount();
    send.textContent = s.sending ? 'Sending' : 'Send';
    send.setAttribute('aria-busy', String(s.sending));

    menu.render([
      ...menuExtra,
      { label: 'Request end', note: 'Ends the debate if theo.v agrees', action: () => room.requestEnd(), hidden: !!s.endRequest || !!s.over },
      { label: 'Abort', note: 'Only before your first argument. No result is recorded.', action: () => room.abort(), hidden: !room.canAbort },
      'sep',
      { label: 'Forfeit…', note: 'Counts as a loss', action: () => room.askForfeit(), hidden: !!s.over },
    ]);
    if (s.confirmForfeit && !dlg.open) dlg.showModal();
    if (!s.confirmForfeit && dlg.open) dlg.close();
    onRender?.(s, change);
  }

  function updateCount() {
    const n = text.value.length;
    count.textContent = n >= MAX ? `${MAX} / ${MAX}, the limit` : `${n} / ${MAX}`;
    count.classList.toggle('near', n >= MAX * 0.9);
    count.classList.toggle('full', n >= MAX);
    send.disabled = !room.myTurn || !text.value.trim() || room.s.sending;
  }

  text.addEventListener('input', () => { room.setDraft(text.value); updateCount(); });
  text.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener('submit', e => { e.preventDefault(); room.send(); });
  $('end-yes').addEventListener('click', () => room.respondEnd(true));
  $('end-no').addEventListener('click', () => room.respondEnd(false));
  $('ff-yes').addEventListener('click', () => room.forfeit());
  $('ff-no').addEventListener('click', () => room.cancelForfeit());
  dlg.addEventListener('cancel', () => room.cancelForfeit());

  // Round nine: the room before it loads, when it can't load, and when an action fails.
  const EXTRA = [
    { id: 'loading', label: 'Loading' },
    { id: 'load-failed', label: 'Didn’t load' },
    { id: 'action-failed', label: 'Action failed' },
  ];
  stateBar([...ROOM_STATES, ...EXTRA], id => {
    showCover(null);
    if (id === 'loading') {
      room.apply('your-turn');
      showCover({ loading: true, title: 'Opening the debate' });
    } else if (id === 'load-failed') {
      room.apply('your-turn');
      showCover({
        title: 'The debate didn’t load.',
        text: 'It is still running, and so is the clock of whoever’s turn it is. Reload to get back to it.',
        actions: '<button class="btn btn-primary" type="button" data-reload>Reload</button><a class="btn btn-secondary" href="../dash-h/index.html">Back to the arena</a>',
      });
    } else if (id === 'action-failed') {
      room.apply('your-turn');
      toast('Your end request wasn’t sent', 'Check your connection and try again. The debate goes on.');
    } else room.apply(id);
  }, { initial: 'your-turn' });
  return { room, text, render: () => render(room.s, 'state') };
}
