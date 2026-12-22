import { describe, expect, it } from 'vitest';
import { clocksAt, formatClock, getOutcome, HELD_REASONING, mergeMessages, parseJudgment, withUsernames, type DebateMessage } from './debate';

const me = 'me';
const them = 'them';
const finished = { status: 'finished', winner_id: null, ended_reason: null, result_processed: false };

describe('getOutcome', () => {
  it('reports running debates as active', () => {
    expect(getOutcome({ ...finished, status: 'active' }, me).kind).toBe('active');
  });

  it('waits for the judge until the result is recorded', () => {
    expect(getOutcome({ ...finished, ended_reason: 'timeout' }, me).kind).toBe('judging');
    expect(getOutcome({ ...finished, ended_reason: 'agreed_end' }, me).kind).toBe('judging');
  });

  it('distinguishes wins, losses and draws', () => {
    const judged = { ...finished, result_processed: true, ended_reason: 'timeout' };
    expect(getOutcome({ ...judged, winner_id: me }, me).kind).toBe('win');
    expect(getOutcome({ ...judged, winner_id: them }, me).kind).toBe('loss');
    expect(getOutcome(judged, me).kind).toBe('draw');
  });

  it('never shows an abort or a no contest as a draw', () => {
    expect(getOutcome({ ...finished, result_processed: true, ended_reason: 'abort' }, me).kind).toBe('aborted');
    expect(getOutcome({ ...finished, result_processed: true, ended_reason: 'no_contest' }, me).kind).toBe('no_contest');
  });

  it('shows forfeits from each side', () => {
    const forfeit = { ...finished, status: 'forfeited', ended_reason: 'forfeit', result_processed: true };
    expect(getOutcome({ ...forfeit, winner_id: me }, me).kind).toBe('opponent_forfeited');
    expect(getOutcome({ ...forfeit, winner_id: them }, me).kind).toBe('you_forfeited');
  });
});

describe('parseJudgment', () => {
  it('keeps a held verdict\'s result and levels but not its words', () => {
    const held = parseJudgment(JSON.stringify({
      winner: 'Player 2', reasoning: 'flagged words', moderation_hold: true,
      criteria_assessments: { player1: { clarity: 'High' } }, detailed_analysis: { overall_assessment: 'flagged too' },
    }));
    expect(held?.winner).toBe('Player 2');
    expect(held?.reasoning).toBe(HELD_REASONING);
    expect(held?.criteria_assessments?.player1?.clarity).toBe('High');
    expect(held?.detailed_analysis).toBeUndefined();
  });

  it('accepts stored judgments and rejects anything else', () => {
    expect(parseJudgment('{"winner":"Player 1","reasoning":"r"}')?.winner).toBe('Player 1');
    expect(parseJudgment(null)).toBeNull();
    expect(parseJudgment('not json')).toBeNull();
    expect(parseJudgment('{"reasoning":"no winner field"}')).toBeNull();
  });
});

describe('withUsernames', () => {
  it('replaces the judge labels when both names are known', () => {
    expect(withUsernames('Player 1 beat Player 2', 'ann', 'bo')).toBe('ann beat bo');
    expect(withUsernames('Player 1 beat Player 2', 'ann')).toBe('Player 1 beat Player 2');
  });
});

describe('mergeMessages', () => {
  const msg = (id: string, turn: number): DebateMessage =>
    ({ id, turn_number: turn, debate_id: 'd', user_id: me, message: id, created_at: '', redacted_at: null });

  it('drops duplicates and keeps turn order', () => {
    const merged = mergeMessages([msg('b', 2), msg('a', 1)], [msg('b', 2), msg('c', 3)]);
    expect(merged.map((m) => m.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('clocksAt', () => {
  const base = {
    status: 'active',
    player1_id: 'p1',
    current_turn: 'p1',
    player1_time_remaining: 300,
    player2_time_remaining: 200,
    turn_started_at: '2026-01-01T00:00:00Z',
  };
  const start = Date.parse('2026-01-01T00:00:00Z');

  it('counts down only the player whose turn it is', () => {
    expect(clocksAt(base, start + 61_500)).toEqual({ player1: 239, player2: 200 });
    expect(clocksAt({ ...base, current_turn: 'p2' }, start + 10_000)).toEqual({ player1: 300, player2: 190 });
  });

  it('never shows more time than the clock had (browser clock behind the server)', () => {
    expect(clocksAt(base, start - 2_000).player1).toBe(300);
  });

  it('stops at zero and keeps a real zero', () => {
    expect(clocksAt(base, start + 999_000).player1).toBe(0);
    expect(clocksAt({ ...base, status: 'finished', player1_time_remaining: 0 }, start).player1).toBe(0);
  });

  it('formats clocks', () => {
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(-3)).toBe('0:00');
  });
});
