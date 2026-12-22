import { describe, expect, it } from 'vitest';
import { excerpt, fmtDelta, judgingIdle, levelOf, levelsFor, resultView, storedReasoning, waitingWords } from './result';
import { scored } from './scored.fixture';

const judgment = {
  winner: 'Player 2',
  reasoning: 'Player 2 wins. Player 1 never answered the evidence.',
  criteria_assessments: {
    player1: { clarity: 'High', relevance: 'On-topic', coherence: 'Logical', responsiveness: 'Avoided', justification: 'Partial', logical_validity: 'Questionable' },
    player2: { clarity: 'High', relevance: 'On-topic', coherence: 'Logical', responsiveness: 'Engaged', justification: 'Well-supported', logical_validity: 'Valid' },
  },
};
const base = {
  player1_id: 'me', player2_id: 'opp', player1_side: 'affirm', player2_side: 'negate', source: 'ranked',
  ai_judgment: JSON.stringify(judgment), player1_elo_change: -15, player2_elo_change: 15,
};
const names = { me: 'mara_k', opp: 'theo_v' };

describe('levels', () => {
  it('maps the judge’s words to 1..3, ignoring case', () => {
    expect(levelOf('clarity', 'High')).toBe(3);
    expect(levelOf('justification', 'well-supported')).toBe(3);
    expect(levelOf('relevance', 'Tangential')).toBe(2);
    expect(levelOf('coherence', 'Contradictory')).toBe(1);
    expect(levelOf('clarity', 'Splendid')).toBe(0);
    expect(levelOf('clarity', undefined)).toBe(0);
  });
  it('reads a player’s six levels, or null for older rows', () => {
    expect(levelsFor(judgment, 'player1')).toEqual([3, 3, 3, 2, 2, 2]);
    expect(levelsFor({ winner: 'Player 1' }, 'player1')).toBeNull();
    expect(levelsFor(null, 'player2')).toBeNull();
  });
});

describe('text', () => {
  it('keeps short reasoning and cuts long reasoning at sentences', () => {
    expect(excerpt('Short.')).toBe('Short.');
    const long = `${'A sentence of moderate length here. '.repeat(12)}`;
    const out = excerpt(long, 100);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out.endsWith('.')).toBe(true);
    expect(excerpt('word '.repeat(100), 50).endsWith('…')).toBe(true);
  });
  it('reads reasoning from aborted and no-contest rows', () => {
    expect(storedReasoning(JSON.stringify({ winner: 'Aborted', reasoning: 'Game aborted by x.' }))).toBe('Game aborted by x.');
    expect(storedReasoning('not json')).toBeNull();
    expect(storedReasoning(null)).toBeNull();
  });
  it('formats rating changes', () => {
    expect(fmtDelta(17)).toBe('+17');
    expect(fmtDelta(-15)).toBe('−15');
    expect(fmtDelta(0)).toBe('±0');
  });
});

describe('resultView', () => {
  it('a loss: the judge’s words with names, the levels per side, the recorded change', () => {
    const v = resultView(base, 'loss', 'me', names, 1185, 1200);
    expect(v.sentence).toBe('theo_v wins, arguing against.');
    expect(v.line).toBe('theo_v wins. mara_k never answered the evidence.');
    expect(v.names).toEqual(['mara_k', 'theo_v']);
    expect(v.levels).toEqual([[3, 3, 3, 2, 2, 2], [3, 3, 3, 3, 3, 3]]);
    expect(v.rating).toEqual({ from: 1200, to: 1185, delta: -15 });
    expect(v.judged).toBe(true);
    expect(v.mode).toBe('Ranked debate with theo_v');
  });
  it('puts the for side on the left whichever player that is', () => {
    const v = resultView({ ...base, player1_side: 'negate', player2_side: 'affirm' }, 'loss', 'me', names, 1185, null);
    expect(v.names).toEqual(['theo_v', 'mara_k']);
    expect(v.levels?.[0]).toEqual([3, 3, 3, 3, 3, 3]);
    expect(v.sentence).toBe('theo_v wins, arguing for.');
    // Opened after the result: today's rating may include later debates, so the change stands apart.
    expect(v.rating).toEqual({ elo: 1185, note: '−15 from this debate', now: true });
  });
  it('the second player sees their own change', () => {
    const v = resultView(base, 'win', 'opp', { me: 'theo_v', opp: 'mara_k' }, 1215, 1200);
    expect(v.rating).toEqual({ from: 1200, to: 1215, delta: 15 });
    expect(v.sentence).toBe('You win, arguing against.');
  });
  it('forfeits tip the beam without levels', () => {
    const v = resultView({ ...base, ai_judgment: null }, 'opponent_forfeited', 'me', names, 1217, 1200);
    expect(v.levels).toBeNull();
    expect(v.lean).toBe(1);
    expect(v.sentence).toBe('theo_v forfeited. You win.');
    expect(resultView({ ...base, ai_judgment: null }, 'you_forfeited', 'me', names, null, null).lean).toBe(-1);
  });
  it('aborted and no contest: greyed, unchanged, with the stored reason', () => {
    const ab = resultView({ ...base, ai_judgment: JSON.stringify({ winner: 'Aborted', reasoning: 'Game aborted by theo_v before their first argument.' }), player1_elo_change: null }, 'aborted', 'me', names, 1200, 1200);
    expect(ab.void).toBe(true);
    expect(ab.line).toBe('Game aborted by theo_v before their first argument.');
    expect(ab.rating).toEqual({ elo: 1200, note: 'Unchanged' });
    expect(ab.judged).toBe(false);
    const nc = resultView({ ...base, ai_judgment: null, player1_elo_change: null }, 'no_contest', 'me', names, 1200, null);
    expect(nc.line).toMatch(/couldn’t assess/);
  });
  it('a private debate is not rated', () => {
    const v = resultView({ ...base, source: 'custom', player1_elo_change: null }, 'win', 'me', names, 1200, 1200);
    expect(v.rating).toEqual({ elo: 1200, note: 'Not rated' });
    expect(v.mode).toBe('Private debate with theo_v, not rated');
  });
  it('older rows without a recorded change fall back to the profile difference', () => {
    const v = resultView({ ...base, player1_elo_change: null }, 'draw', 'me', names, 1201, 1200);
    expect(v.rating).toEqual({ from: 1200, to: 1201, delta: 1 });
    expect(v.lean).toBe(0);
  });
});

describe('the balance', () => {
  const STEPS = [[1, 'Narrow victory', 55, 4, 11], [2, 'Clear victory', 65, 9, 13], [3, 'Decisive victory', 80, 15, 16], [4, 'Overwhelming victory', 95, 22, 19]] as const;
  const withMargin = (level: 1 | 2 | 3 | 4, label: string, share: number, rotation: number, winner: 'A' | 'B') =>
    JSON.stringify(scored({}, { winner, loser: winner === 'A' ? 'B' : 'A', margin: { level, label, scale: winner === 'A' ? { A: share, B: 100 - share } : { A: 100 - share, B: share }, rotation_degrees: rotation } }));

  it.each(STEPS)('margin %i, %s: tips to the winner, never the loser', (level, label, share, rotation, heavy) => {
    // B argues against, on the right: positive drops it.
    const v = resultView({ ...base, ai_judgment: withMargin(level, label, share, rotation, 'B') }, 'loss', 'me', names, 1185, 1200);
    expect(v.balance).toEqual({ dots: [20 - heavy, heavy], tilt: rotation });
    expect(v.margin).toBe(label);
    const forWins = resultView({ ...base, ai_judgment: withMargin(level, label, share, rotation, 'A') }, 'win', 'me', names, 1215, 1200);
    expect(forWins.balance).toEqual({ dots: [heavy, 20 - heavy], tilt: -rotation });
    // The same verdict with the sides the other way round.
    const swapped = resultView({ ...base, player1_side: 'negate', player2_side: 'affirm', ai_judgment: withMargin(level, label, share, rotation, 'B') }, 'loss', 'me', names, 1185, 1200);
    expect(swapped.balance).toEqual({ dots: [heavy, 20 - heavy], tilt: -rotation });
  });
  it('a draw is level', () => {
    const draw = JSON.stringify(scored({ winner: 'No clear winner' }, { type: 'draw', winner: null, loser: null, margin: { level: 0, label: 'Draw', scale: { A: 50, B: 50 }, rotation_degrees: 0 } }));
    expect(resultView({ ...base, ai_judgment: draw }, 'draw', 'me', names, 1200, 1200).balance).toEqual({ dots: [10, 10], tilt: 0 });
  });
  it('older verdicts keep their levels', () => {
    const v = resultView(base, 'loss', 'me', names, 1185, 1200);
    expect(v.balance).toBeNull();
    expect(v.margin).toBeNull();
  });
});

describe('a late verdict', () => {
  const late = { ...base, ai_judgment: JSON.stringify(scored()) };
  it('shows only this debate’s change when another debate finished meanwhile', () => {
    // 1200 when this page opened; +20 elsewhere, then −15 here.
    expect(resultView(late, 'loss', 'me', names, 1205, 1200).rating).toEqual({ elo: 1205, note: '−15 from this debate', now: true });
  });
  it('counts from the rating seen before while the profile is still being read again', () => {
    expect(resultView(late, 'loss', 'me', names, 1200, 1200).rating).toEqual({ from: 1200, to: 1185, delta: -15 });
  });
  it('never guesses a change that isn’t recorded yet', () => {
    expect(resultView({ ...late, player1_elo_change: null }, 'loss', 'me', names, 1220, 1200).rating).toEqual({ elo: 1220, note: '' });
  });
});

describe('the wait', () => {
  const at = (judging_stage: string | null, started: string | null = '2026-12-21T10:00:00Z') => ({ judging_stage, judging_started_at: started });
  const now = Date.parse('2026-12-21T10:01:00Z');
  it('names the stage the server recorded, and says when nothing is running', () => {
    expect(waitingWords('reviewing').title).toMatch(/is reading/);
    expect(waitingWords('resolving').title).toMatch(/third is deciding/);
    expect(waitingWords('preparing').title).toMatch(/being prepared/);
    expect(waitingWords(null).title).toBe(waitingWords('reviewing').title);
    expect(waitingWords(null, judgingIdle(at(null), now)).title).toMatch(/read it again/);
    expect([judgingIdle(at('reviewing'), now), judgingIdle(at(null, null), now), judgingIdle(at(null), now - 55_000)]).toEqual([false, false, false]);
  });
  it('never gives a percentage or hints at who is ahead', () => {
    for (const s of ['reviewing', 'resolving', 'preparing', null]) for (const idle of [true, false]) {
      const w = waitingWords(s, idle);
      expect(`${w.title} ${w.note}`).not.toMatch(/%|\d|win|ahead|lead|player/i);
    }
  });
});
