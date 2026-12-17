// Display helpers for the leaderboard and debate history.

export interface HistoryEntry {
  id: string;
  topic: string;
  source: string;
  my_side: string | null;
  opponent_username: string | null;
  result: string;
  ended_reason: string | null;
  my_elo_change: number | null;
  has_judgment: boolean;
  ended_at: string;
}

export interface LeaderboardRow {
  rank: number;
  username: string;
  elo_rating: number;
  wins: number;
  losses: number;
  ties: number;
  games: number;
  is_me: boolean;
}

/** Must match private.leaderboard_min_games() in the database. */
export const LEADERBOARD_MIN_GAMES = 3;

export const HISTORY_PAGE_SIZE = 20;

export type ResultTone = 'win' | 'loss' | 'neutral';

/** How a history row's result reads, e.g. "Win by forfeit". */
export function describeResult(result: string, endedReason: string | null): { label: string; tone: ResultTone } {
  switch (result) {
    case 'win':
      return { label: endedReason === 'forfeit' ? 'Win by forfeit' : 'Win', tone: 'win' };
    case 'loss':
      return { label: endedReason === 'forfeit' ? 'Forfeited' : 'Loss', tone: 'loss' };
    case 'tie':
      return { label: 'Draw', tone: 'neutral' };
    case 'aborted':
      return { label: 'Aborted', tone: 'neutral' };
    case 'no_contest':
      return { label: 'No contest', tone: 'neutral' };
    case 'pending':
      return { label: 'Being judged', tone: 'neutral' };
    default:
      return { label: result, tone: 'neutral' };
  }
}

/** "+16", "-16", "±0", or null when no rating change was recorded. */
export function formatEloChange(change: number | null): string | null {
  if (change === null || change === undefined) return null;
  if (change > 0) return `+${change}`;
  if (change < 0) return `${change}`;
  return '±0';
}

/** Win rate over rated games, as a whole percentage. */
export function winRate(wins: number, games: number): number {
  return games > 0 ? Math.round((wins / games) * 100) : 0;
}

export function sideLabel(side: string | null): string {
  if (side === 'affirm') return 'Affirm';
  if (side === 'negate') return 'Negate';
  return '—';
}

/** History A's view of one row. */
export interface RecordRow {
  id: string;
  /** "16 Dec" */
  when: string;
  /** "December 2026", for grouping by month. */
  month: string;
  topic: string;
  /** "You for, theo_v against. Ranked." as parts, so the name can be bold. */
  mySide: 'for' | 'against' | null;
  opponent: string;
  ranked: boolean;
  result: string;
  /** r-won, r-lost, r-draw or r-no-contest (the prototype's classes). */
  tone: 'r-won' | 'r-lost' | 'r-draw' | 'r-no-contest';
  delta: { text: string; up: boolean; muted: boolean; title?: string };
  /** Where the row leads, or null when there is nothing to read. */
  to: string | null;
  go: string;
  title?: string;
}

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

export function recordRow(e: HistoryEntry): RecordRow {
  const at = new Date(e.ended_at);
  const ranked = e.source !== 'custom';
  const forfeit = e.ended_reason === 'forfeit';
  const [result, tone]: [string, RecordRow['tone']] = {
    win: [forfeit ? 'Won by forfeit' : 'Won', 'r-won'],
    loss: [forfeit ? 'Forfeited' : 'Lost', 'r-lost'],
    tie: ['Draw', 'r-draw'],
    aborted: ['Aborted', 'r-no-contest'],
    no_contest: ['No contest', 'r-no-contest'],
    pending: ['Being judged', 'r-draw'],
  }[e.result] as [string, RecordRow['tone']] ?? [e.result, 'r-draw'];
  const c = e.my_elo_change;
  const delta = !ranked ? { text: 'Not rated', up: false, muted: true }
    : c === null || c === undefined
      ? { text: '–', up: false, muted: true, title: e.result === 'aborted' || e.result === 'no_contest' || e.result === 'pending' ? 'No rating change' : 'Debates before 15 December don’t record a rating change' }
      : { text: c === 0 ? '±0' : c > 0 ? `+${c}` : `−${Math.abs(c)}`, up: c > 0, muted: false };
  // Aborted and no-contest rows store a reason in the judgment column too: only verdicts link to it.
  const judged = e.has_judgment && ['win', 'loss', 'tie'].includes(e.result) && !forfeit;
  const to = judged ? `/judgment/${e.id}` : e.result === 'pending' ? `/debate/${e.id}` : null;
  const go = judged ? 'Read the judgment' : e.result === 'pending' ? 'See the result' : 'Not judged';
  const title = to ? undefined
    : e.result === 'aborted' ? 'Aborted before both sides had argued, so there is no judgment'
      : forfeit ? 'Ended by forfeit, so there is no judgment'
        : 'The judge couldn’t reach a verdict, so the debate ended without a result';
  return {
    id: e.id, when: SHORT.format(at), month: MONTH.format(at), topic: e.topic,
    mySide: e.my_side === 'affirm' ? 'for' : e.my_side === 'negate' ? 'against' : null,
    opponent: e.opponent_username ?? 'a deleted account', ranked, result, tone, delta, to, go, title,
  };
}

/**
 * Your rating before each of your last `n` rated debates and after the latest, oldest first,
 * worked back from today's rating through the recorded changes. Stops at the first rated debate
 * without a recorded change (older rows), since the line can't be traced past it.
 */
export function ratingLine(entries: HistoryEntry[], current: number, n = 20): number[] {
  const points = [current];
  let r = current;
  for (const e of entries) {
    if (e.source === 'custom' || !['win', 'loss', 'tie'].includes(e.result)) continue;
    if (e.my_elo_change === null || e.my_elo_change === undefined) break;
    r -= e.my_elo_change;
    points.push(r);
    if (points.length > n) break;
  }
  return points.reverse();
}

/** An SVG path through the values, scaled into w × h. */
export function sparkPath(values: number[], w: number, h: number, pad = 2): string {
  const min = Math.min(...values), max = Math.max(...values);
  const x = (i: number) => pad + (i / Math.max(values.length - 1, 1)) * (w - pad * 2);
  const y = (v: number) => h - pad - ((v - min) / Math.max(max - min, 1)) * (h - pad * 2);
  return values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
}
