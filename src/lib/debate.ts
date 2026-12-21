import type { Tables } from '@/integrations/supabase/types';
import type { PublicJudgment } from '../../supabase/functions/_shared/adjudicator/types';

export type Debate = Tables<'debates'>;
export type DebateMessage = Tables<'debate_messages'>;

/** What the signed-in player should see for a debate. */
export type DebateOutcome =
  | { kind: 'active' }
  | { kind: 'judging' }
  | { kind: 'win' }
  | { kind: 'loss' }
  | { kind: 'draw' }
  | { kind: 'aborted' }
  | { kind: 'no_contest' }
  | { kind: 'opponent_forfeited' }
  | { kind: 'you_forfeited' };

type DebateResultFields = Pick<
  Debate,
  'status' | 'winner_id' | 'ended_reason' | 'result_processed'
>;

export function getOutcome(debate: DebateResultFields, userId: string): DebateOutcome {
  if (debate.status === 'waiting' || debate.status === 'active') return { kind: 'active' };
  if (debate.status === 'forfeited') {
    return debate.winner_id === userId ? { kind: 'opponent_forfeited' } : { kind: 'you_forfeited' };
  }
  if (debate.ended_reason === 'abort') return { kind: 'aborted' };
  if (!debate.result_processed) return { kind: 'judging' };
  if (debate.ended_reason === 'no_contest') return { kind: 'no_contest' };
  if (!debate.winner_id) return { kind: 'draw' };
  return debate.winner_id === userId ? { kind: 'win' } : { kind: 'loss' };
}

/** The judge's verdict as stored in `debates.ai_judgment`. Older rows have fewer fields. */
export interface Judgment {
  winner: string;
  reasoning?: string;
  criteria_assessments?: {
    player1?: Record<string, string>;
    player2?: Record<string, string>;
  };
  detailed_analysis?: {
    player1_strengths?: string;
    player1_weaknesses?: string;
    player2_strengths?: string;
    player2_weaknesses?: string;
    overall_assessment?: string;
  };
  minimum_standards_met?: { player1?: boolean; player2?: boolean };
  scores?: { player1?: { total?: number }; player2?: { total?: number } };
  /** The current format (schema 1.0, docs/adjudicator.md); absent on older rows. */
  full?: PublicJudgment;
  /** The moderation check is holding the words. */
  held?: boolean;
}

/** The verdict without any sentence the judge wrote: the result, scores and cited turns remain. */
function withoutWords(j: PublicJudgment): PublicJudgment {
  const player = (p: NonNullable<PublicJudgment['players']>['A']) => ({
    ...p, strengths: [], improvements: [],
    criteria: Object.fromEntries(Object.entries(p.criteria).map(([k, c]) => [k, { ...c, assessment: '', not_applicable_reason: null }])) as typeof p.criteria,
  });
  return {
    ...j, reasoning: HELD_REASONING, clashes: [],
    result: { ...j.result, headline: '', explanation: HELD_REASONING },
    players: j.players && { A: player(j.players.A), B: player(j.players.B) },
  };
}

/** Shown instead of the judge's words while the moderation check holds them for review. */
export const HELD_REASONING = 'The judge’s written comments are being reviewed and will appear here once checked. The result stands.';

export function parseJudgment(raw: string | null): Judgment | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object' || typeof value.winner !== 'string') return null;
    if (value.schema_version === '1.0' && value.result) {
      const held = !!value.moderation_hold;
      const full = held ? withoutWords(value) : (value as PublicJudgment);
      return { winner: full.winner, reasoning: full.reasoning, full, held };
    }
    // A verdict the moderation check flagged keeps its result and levels; its words wait.
    if (value.moderation_hold) {
      const { winner, criteria_assessments } = value as Judgment;
      return { winner, criteria_assessments, reasoning: HELD_REASONING };
    }
    return value;
  } catch {
    return null;
  }
}

/** Replace the judge's "Player 1"/"Player 2" labels with usernames. */
export function withUsernames(text: string, player1?: string, player2?: string): string {
  if (!player1 || !player2) return text;
  // One pass, so a username that itself reads "Player 2" isn't replaced again.
  return text.replace(/Player ([12])(?!\d)/g, (_all, n) => (n === '1' ? player1 : player2));
}

/** Add a message to a list once, keeping turn order (realtime and refetches can both deliver it). */
export function mergeMessages(existing: DebateMessage[], incoming: DebateMessage[]): DebateMessage[] {
  const byId = new Map(existing.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.turn_number - b.turn_number);
}

/** Seconds left on each clock right now, counting down whoever's turn it is. */
export function clocksAt(
  debate: Pick<
    Debate,
    'status' | 'current_turn' | 'player1_id' | 'player1_time_remaining' | 'player2_time_remaining' | 'turn_started_at'
  >,
  nowMs: number,
): { player1: number; player2: number } {
  let player1 = debate.player1_time_remaining;
  let player2 = debate.player2_time_remaining;
  if (debate.status === 'active' && debate.turn_started_at) {
    // Never negative: the browser's clock can run slightly behind the server's.
    const elapsed = Math.max(0, Math.floor((nowMs - new Date(debate.turn_started_at).getTime()) / 1000));
    if (debate.current_turn === debate.player1_id) player1 = Math.max(0, player1 - elapsed);
    else player2 = Math.max(0, player2 - elapsed);
  }
  return { player1, player2 };
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

/** The message a database function raised, for showing to the player. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message) {
    return error.message;
  }
  return fallback;
}
