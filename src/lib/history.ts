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
