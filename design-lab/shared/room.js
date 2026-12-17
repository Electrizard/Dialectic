// Round six: the debate room's mock game, shared by rooms A, B and C.
// The rules follow Debate.tsx and the database: one turn at a time, the writer's clock runs,
// abort only before your first argument, end by agreement, forfeit at any time.
// Nothing is sent anywhere; theo.v is played by a timer using DEBATE's turns.

import { ROOM } from './data.js';
import { toast } from './app.js';

export const MAX = 2000;   // as the database allows (debate_messages_length_check)
export const ME = 'affirm', THEM = 'negate';
export const TOTAL = ROOM.minutes * 60;

export const ROOM_STATES = [
  { id: 'opening', label: 'Opening' },
  { id: 'your-turn', label: 'Your turn' },
  { id: 'their-turn', label: 'Their turn' },
  { id: 'time-low', label: 'Time low' },
  { id: 'end-them', label: 'They ask to end' },
  { id: 'end-you', label: 'You asked to end' },
  { id: 'sending', label: 'Sending' },
  { id: 'limit', label: 'At the limit' },
  { id: 'forfeit', label: 'Forfeit' },
];

const LIMIT_TEXT = (() => {
  const base = ROOM.turns[8].text + ' ' + ROOM.turns[10].text + ' ';
  let s = '';
  while (s.length < MAX) s += base;
  return s.slice(0, MAX);
})();

// A fallback for theo.v once DEBATE's turns run out.
const SPARE = 'You keep restating the criterion instead of defending it. Show me one judgment that cannot be made without words, and I will concede the point.';

/** Where each result kind goes: the result prototype, opened in that state. */
export const RESULT_URL = kind => `../result-a/index.html?state=${kind}`;

export function createRoom(onRender, { onEnd, agreeToEnd = false } = {}) {
  const s = {
    turns: [], clocks: { affirm: TOTAL, negate: TOTAL }, turn: ME,
    endRequest: null, sending: false, draft: '', quote: null, over: null, confirmForfeit: false,
  };
  let reply = 0, decline = 0, sendT = 0, turnStart = performance.now();
  const emit = change => onRender(s, change);

  function config(n, clocks, extra = {}) {
    clearTimeout(reply); clearTimeout(decline); clearTimeout(sendT);
    s.turns = ROOM.turns.slice(0, n).map((t, i) => ({ ...t, n: i + 1 }));
    s.clocks = { ...clocks };
    s.turn = n % 2 === 0 ? ME : THEM;
    Object.assign(s, { endRequest: null, sending: false, draft: '', quote: null, over: null, confirmForfeit: false }, extra);
    turnStart = performance.now();
    if (s.turn === THEM) scheduleReply();
  }

  function apply(id) {
    const at8 = { affirm: 119, negate: 104 };
    if (id === 'opening') config(0, { affirm: TOTAL, negate: TOTAL });
    else if (id === 'your-turn') config(8, at8);
    else if (id === 'their-turn') config(9, { affirm: 66, negate: 104 });
    else if (id === 'time-low') config(10, { affirm: 18, negate: 63 });
    else if (id === 'end-them') config(8, at8, { endRequest: 'them' });
    else if (id === 'end-you') config(9, { affirm: 66, negate: 104 }, { endRequest: 'me' });
    else if (id === 'sending') config(8, at8, { draft: ROOM.turns[8].text, sending: true });
    else if (id === 'limit') config(8, at8, { draft: LIMIT_TEXT });
    else if (id === 'forfeit') config(8, at8, { confirmForfeit: true });
    emit('state');
  }

  function scheduleReply() {
    clearTimeout(reply);
    reply = setTimeout(() => {
      if (s.over || s.turn !== THEM) return;
      const src = ROOM.turns[s.turns.length];
      const t = src && src.side === THEM ? src : { side: THEM, text: SPARE };
      s.turns.push({ ...t, n: s.turns.length + 1, used: Math.round((performance.now() - turnStart) / 1000) });
      turnStart = performance.now();
      s.turn = ME;
      emit('received');
    }, 5200 + Math.random() * 2500);
  }

  // The writer's clock runs in real seconds.
  let last = performance.now();
  setInterval(() => {
    const now = performance.now(), dt = (now - last) / 1000;
    last = now;
    if (s.over || s.sending) return;
    s.clocks[s.turn] = Math.max(0, s.clocks[s.turn] - dt);
    if (s.clocks[s.turn] <= 0) {
      s.over = s.turn === ME ? 'time' : 'their-time';
      clearTimeout(reply);
      if (s.over === 'time') toast('Time’s up', 'Your clock ran out before the argument arrived.');
      else toast('theo.v ran out of time', 'The judge will read the debate as it stands.');
      emit('over');
      return;
    }
    emit('tick');
  }, 250);

  return {
    s,
    apply,
    get myTurn() { return !s.over && s.turn === ME; },
    get canAbort() { return !s.over && !s.turns.some(t => t.side === ME); },
    setDraft(v) { s.draft = v.slice(0, MAX); },
    setQuote(q) { s.quote = q; emit('quote'); },
    send() {
      const text = s.draft.trim();
      if (!text || s.turn !== ME || s.sending || s.over) return false;
      s.sending = true;
      emit('sending');
      sendT = setTimeout(() => {
        s.turns.push({ side: ME, text, replyTo: s.quote || undefined, n: s.turns.length + 1, used: Math.round((performance.now() - turnStart) / 1000) });
        turnStart = performance.now();
        s.sending = false; s.draft = ''; s.quote = null; s.turn = THEM;
        emit('sent');
        scheduleReply();
      }, 650);
      return true;
    },
    requestEnd() {
      if (s.endRequest || s.over) return;
      s.endRequest = 'me';
      toast('End requested', 'Waiting for theo.v to agree.', { tone: 'live' });
      emit('state');
      clearTimeout(decline);
      // Whole-match previews: theo.v agrees, so the journey can go on to the result.
      if (agreeToEnd) { decline = setTimeout(() => { if (s.endRequest === 'me') onEnd?.('judging'); }, 2400); return; }
      decline = setTimeout(() => {
        if (s.endRequest !== 'me') return;
        s.endRequest = null;
        toast('theo.v wants to keep debating', 'The debate goes on.');
        emit('state');
      }, 9000);
    },
    respondEnd(accept) {
      if (accept) return onEnd?.('judging');
      s.endRequest = null;
      toast('You kept the debate going');
      emit('state');
    },
    abort() { onEnd?.('aborted'); },
    askForfeit() { s.confirmForfeit = true; emit('state'); },
    cancelForfeit() { s.confirmForfeit = false; emit('state'); },
    forfeit() { onEnd?.('you-forfeit'); },
  };
}

/** The status line under the clocks, in words. */
export function statusText(room) {
  const s = room.s;
  if (s.over === 'time') return 'Your clock ran out. The judge will read the debate as it stands.';
  if (s.over === 'their-time') return 'theo.v’s clock ran out. The judge will read the debate as it stands.';
  if (s.sending) return 'Sending your argument';
  if (s.endRequest === 'me') return 'End requested. Waiting for theo.v.';
  if (s.turn === ME) return s.turns.length === 0 ? 'You open the debate. Your clock is running.' : 'Your turn. Your clock is running.';
  return 'theo.v is writing.';
}

/** Seconds a turn took. The mock debate's earlier turns have none recorded, so they are estimated
    from their length; turns played on the page carry the real figure. */
export function turnSeconds(t) {
  return t.used ?? Math.round(16 + t.text.length / 13);
}
