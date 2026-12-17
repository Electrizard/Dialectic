// Pure helpers for Debate room F: the status line, how long turns took, the pace line and the
// "Answer in my reply" insertion. No network, no storage.

export const MAX_ARGUMENT = 2000;   // debate_messages' length check and submit_turn's limit
/** Must match private.match_start_grace() (20261217000000_match_start_grace.sql). */
export const START_GRACE_S = 8;

export interface StatusInput {
  myTurn: boolean;
  turns: number;
  opponent: string;
  sending: boolean;
  endRequestedByMe: boolean;
  /** Seconds until the first clock starts (the grace period after the match), or 0 once running. */
  startsIn: number;
  connection: 'ok' | 'reconnecting' | 'offline';
}

/** The status line under the clocks, in words, and how it reads. */
export function statusLine(s: StatusInput): { text: string; tone: 'live' | 'wait' | 'warn' | '' } {
  // A connection problem never hides that it's your turn: your clock runs either way.
  const live = s.myTurn && s.startsIn === 0;
  if (s.connection === 'offline') {
    return live
      ? { text: 'Your turn, and you’re offline. Your clock is running; your draft is kept here.', tone: 'warn' }
      : { text: 'You’re offline. The debate goes on, and so does the clock of whoever’s turn it is. Your draft is kept here.', tone: 'warn' };
  }
  if (s.connection === 'reconnecting') {
    return live
      ? { text: 'Your turn. Your clock is running. Reconnecting; you can still send.', tone: 'warn' }
      : { text: 'Reconnecting. The server keeps the clocks; nothing you’ve sent is lost.', tone: 'warn' };
  }
  if (s.sending) return { text: 'Sending your argument', tone: '' };
  if (s.startsIn > 0) {
    const who = s.myTurn ? 'You open' : `${s.opponent} opens`;
    return { text: `${who} the debate. The clocks start in ${s.startsIn} ${s.startsIn === 1 ? 'second' : 'seconds'}.`, tone: 'wait' };
  }
  if (s.endRequestedByMe) return { text: `End requested. Waiting for ${s.opponent}.`, tone: '' };
  if (s.myTurn) return { text: s.turns === 0 ? 'You open the debate. Your clock is running.' : 'Your turn. Your clock is running.', tone: 'live' };
  return { text: `${s.opponent} is writing.`, tone: '' };
}

/**
 * Seconds each turn took, from the messages' times: the first from the debate's start (its
 * created time plus the start grace), each later one from the previous message.
 */
export function turnDurations(startedAt: string | null, createdAts: string[], graceS = START_GRACE_S): number[] {
  let prev = startedAt ? new Date(startedAt).getTime() + graceS * 1000 : null;
  return createdAts.map((c) => {
    const t = new Date(c).getTime();
    const d = prev === null ? 0 : Math.max(0, Math.round((t - prev) / 1000));
    prev = t;
    return d;
  });
}

/** "Your turns take 0:42 on average. At that pace your clock covers about 3 more." (null under two turns). */
export function paceLine(myDurations: number[], myClockSeconds: number): { avg: number; more: string } | null {
  if (myDurations.length < 2) return null;
  const avg = Math.round(myDurations.reduce((a, b) => a + b, 0) / myDurations.length);
  const left = Math.floor(myClockSeconds / Math.max(avg, 1));
  return { avg, more: left === 0 ? 'less than one more' : left === 1 ? 'about one more' : `about ${left} more` };
}

/** "0:42" for the outline and pace line. */
export function shortClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function firstSentence(s: string): string {
  const m = s.match(/^.*?[.?!](?=\s|$)/s);
  return (m ? m[0] : s).trim();
}

/** The first words of a turn, for the outline. */
export function openingWords(s: string, n = 7): string {
  const w = s.trim().split(/\s+/);
  return w.length > n ? `${w.slice(0, n).join(' ')}…` : w.join(' ');
}

/**
 * Starts a line of the reply on a pinned phrase, at the caret: `On “phrase”: `. Returns the new
 * draft (never past the limit) and where the caret goes.
 */
export function answerLine(draft: string, caret: number, phrase: string, max = MAX_ARGUMENT): { draft: string; caret: number } {
  const at = Math.max(0, Math.min(caret, draft.length));
  const before = draft.slice(0, at), after = draft.slice(at);
  const sep = before && !/\n$/.test(before) ? '\n\n' : '';
  const lead = `On “${phrase.replace(/…$/, '')}”: `;
  const next = (before + sep + lead + after).slice(0, max);
  return { draft: next, caret: Math.min(max, (before + sep + lead).length) };
}

/** A pinned phrase, tidied and capped. */
export function pinText(phrase: string): string {
  const t = phrase.replace(/\s+/g, ' ').trim();
  return t.length > 180 ? `${t.slice(0, 177).trimEnd()}…` : t;
}

/**
 * The full length of each clock, which the debates row doesn't keep: what a player has left plus
 * what their finished turns took, snapped up to the lengths games use (1, 3 or 5 minutes).
 */
export function clockTotal(left: [number, number], used: [number, number]): number {
  const raw = Math.max(left[0] + used[0], left[1] + used[1]);
  return [60, 180, 300].find((t) => t >= raw - 2) ?? raw;
}
