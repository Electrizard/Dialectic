import { describe, expect, it } from 'vitest';
import { judgmentView } from './judgment';
import { scored } from './scored.fixture';

const full = {
  winner: 'Player 2',
  reasoning: 'Player 2 wins. Player 1 never answered the evidence.',
  criteria_assessments: {
    player1: { clarity: 'High', relevance: 'On-topic', coherence: 'Logical', responsiveness: 'Avoided', justification: 'Partial', logical_validity: 'Questionable' },
    player2: { clarity: 'High', relevance: 'On-topic', coherence: 'Logical', responsiveness: 'Engaged', justification: 'Well-supported', logical_validity: 'Valid' },
  },
  detailed_analysis: {
    player1_strengths: 'P1 good', player1_weaknesses: 'Player 1 narrowed the test.',
    player2_strengths: 'Player 2 brought evidence.', player2_weaknesses: 'P2 weak',
    overall_assessment: 'First paragraph about Player 2.\n\nSecond paragraph.',
  },
  minimum_standards_met: { player1: true, player2: false },
};
const row = {
  player1_id: 'me', player2_id: 'opp', player1_side: 'affirm', player2_side: 'negate', source: 'ranked',
  ai_judgment: JSON.stringify(full), winner_id: 'opp', ended_at: '2026-12-16T20:00:00Z', player1_elo_change: -15, player2_elo_change: 15,
};
const names = { me: 'mara_k', opp: 'theo_v' };

describe('judgmentView', () => {
  it('a decided judgment with names, feedback, standards and the six criteria', () => {
    const v = judgmentView(row, 'me', names)!;
    expect(v.meta).toBe('Ranked debate with theo_v, 16 December 2026');
    expect(v.winner).toEqual({ name: 'theo_v', side: 'against' });
    expect(v.sub).toBe('You argued for. Your rating changed by −15.');
    expect(v.reasoning).toBe('theo_v wins. mara_k never answered the evidence.');
    expect(v.overall).toEqual(['First paragraph about theo_v.', 'Second paragraph.']);
    expect(v.feedback).toEqual([
      { side: 'against', title: 'What theo_v did well', text: 'theo_v brought evidence.' },
      { side: 'for', title: 'What mara_k could improve', text: 'mara_k narrowed the test.' },
    ]);
    expect(v.standards).toBe('Minimum standards: mara_k met them, theo_v did not meet them.');
    expect(v.criteria).toHaveLength(6);
    expect(v.criteria![0].comparison).toBe('Level: both High.');
    expect(v.criteria![3].comparison).toBe('theo_v ahead: Engaged to Avoided.');
    expect(v.criteria![4].scores).toEqual([{ level: 2, word: 'Partial' }, { level: 3, word: 'Well-supported' }]);
    expect(v.sideOf.opp.side).toBe('against');
  });
  it('a draw gives both players’ feedback', () => {
    const v = judgmentView({ ...row, winner_id: null }, 'me', names)!;
    expect(v.winner).toBeNull();
    expect(v.sub).toBe('The judge found neither case decisive. Your rating changed by −15.');
    expect(v.feedback.map((f) => f.title)).toEqual(['mara_k: strengths', 'mara_k: to improve', 'theo_v: strengths', 'theo_v: to improve']);
  });
  it('the for side comes first even when it is player 2', () => {
    const v = judgmentView({ ...row, player1_side: 'negate', player2_side: 'affirm' }, 'me', names)!;
    expect(v.criteria![3].scores[0].word).toBe('Engaged');
    expect(v.sub).toMatch(/^You argued against/);
  });
  it('older rows: no analysis, no criteria, no standards, no recorded change', () => {
    const v = judgmentView({ ...row, ai_judgment: JSON.stringify({ winner: 'Player 2', reasoning: 'Short.' }), player1_elo_change: null }, 'me', names)!;
    expect(v.criteria).toBeNull();
    expect(v.feedback).toEqual([]);
    expect(v.overall).toEqual([]);
    expect(v.standards).toBeNull();
    expect(v.sub).toBe('You argued for.');
  });
  it('a missing or unknown level is said plainly', () => {
    const odd = { ...full, criteria_assessments: { player1: { clarity: 'Splendid' }, player2: { clarity: 'Low' } } };
    const v = judgmentView({ ...row, ai_judgment: JSON.stringify(odd) }, 'me', names)!;
    expect(v.criteria![0].comparison).toBe('Not assessed for mara_k.');
    expect(v.criteria![1].comparison).toBe('Not assessed for either player.');
  });
  it('private debates are not rated; unreadable judgments give null', () => {
    expect(judgmentView({ ...row, source: 'custom' }, 'me', names)!.sub).toBe('You argued for. Private debates aren’t rated.');
    expect(judgmentView({ ...row, ai_judgment: '{"reasoning":"x"}' }, 'me', names)).toBeNull();
  });
});

describe('a verdict by the current judge', () => {
  const at = (over = {}, r = {}) => judgmentView({ ...row, ai_judgment: JSON.stringify(scored(over)), ...r }, 'me', names)!;
  it('names, the reason, the margin and the clashes', () => {
    const v = at();
    expect(v.full).toMatchObject({ headline: 'theo_v answered the central objection.', margin: 'Clear victory', decisiveTurns: [2], reviewed: false, held: false });
    expect(v.reasoning).toBe('theo_v engaged; mara_k restated their case.');
    expect(v.full!.clashes[0]).toEqual({ question: 'Does mara_k’s claim survive?', finding: 'It did not.', winner: { name: 'theo_v', side: 'against' }, turns: [2] });
  });
  it('older verdicts by two judges, or settled by a third, read the same way', () => {
    const by = (review_status: 'agreement' | 'reviewed') => at({ adjudication: { rubric_version: '1.0', review_status, requires_review: false } });
    expect(by('agreement')).toEqual(at());
    expect(by('reviewed').full).toEqual({ ...at().full, reviewed: true });
  });
  it('six criteria scored 0 to 4, for side first, with findings and turns', () => {
    const v = at();
    expect(v.criteria!.map((c) => c.name)).toEqual(['Engagement', 'Reasoning', 'Justification', 'Burden', 'Weighing', 'Clarity']);
    expect(v.criteria![0]).toMatchObject({ max: 4, comparison: '', scores: [{ level: 0, word: null }, { level: 4, word: 'Excellent' }] });
    // Not assessed is not a zero.
    expect(v.criteria![0].findings[0]).toEqual({ name: 'mara_k', side: 'for', text: 'mara_k never had a turn after theo_v.', turns: [] });
    expect(v.criteria![1].scores[0]).toEqual({ level: 0, word: 'Missing' });
    const swapped = at({}, { player1_side: 'negate', player2_side: 'affirm' });
    expect(swapped.criteria![0].scores[0].word).toBe('Excellent');
    expect(swapped.full!.diagnostic).toEqual([90, 40]);
  });
  it('coaching keeps the judge’s order of importance and marks the example', () => {
    const me = at().full!.coaching.find((c) => c.name === 'mara_k')!;
    expect(me.improvements.map((x) => x.title)).toEqual(['First', 'Second']);
    expect(me.improvements[0]).toMatchObject({ criterion: 'Engagement', example: 'You could say this.' });
    expect(at().full!.diagnostic).toEqual([40, 90]);
  });
  it('held words are hidden everywhere; the result, scores and turns stay', () => {
    const v = at({ moderation_hold: true });
    const all = JSON.stringify(v);
    for (const word of ['answered the central', 'restated', 'survive', 'It did not', 'You could say this', 'First', 'never had a turn']) expect(all).not.toContain(word);
    expect(v.full).toMatchObject({ held: true, margin: 'Clear victory', clashes: [], coaching: [] });
    expect(v.criteria![0].scores[1].level).toBe(4);
    expect(v.reasoning).toMatch(/being reviewed/);
  });
});
