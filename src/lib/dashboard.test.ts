import { describe, expect, it } from 'vitest';
import { categoriesOf, featuredTopics, lastTen, ordinal, recentResult, weekDelta, type Topic } from './dashboard';
import type { HistoryEntry } from './history';

const h = (over: Partial<HistoryEntry>): HistoryEntry => ({
  id: 'x', topic: 't', source: 'ranked', my_side: 'affirm', opponent_username: 'o', result: 'win',
  ended_reason: 'judged', my_elo_change: 10, has_judgment: true, ended_at: '2026-12-15T12:00:00Z', ...over,
});

describe('featuredTopics', () => {
  const topics: Topic[] = [
    { id: '1', category: 'A', proposition: 'Privacy is a fundamental human right.' },
    { id: '2', category: 'A', proposition: 'a2' },
    { id: '3', category: 'B', proposition: 'b1' },
    { id: '4', category: 'C', proposition: 'c1' },
    { id: '5', category: 'C', proposition: 'c2' },
  ];
  it('keeps the picks, then one per other field, then fills', () => {
    expect(featuredTopics(topics, 4).map((t) => t.id)).toEqual(['1', '3', '4', '2']);
  });
  it('never returns more than there are', () => {
    expect(featuredTopics(topics.slice(0, 2))).toHaveLength(2);
  });
  it('lists fields in order', () => {
    expect(categoriesOf(topics)).toEqual(['A', 'B', 'C']);
  });
});

describe('history figures', () => {
  it('counts only rated results in the last ten', () => {
    const list = [h({ result: 'win' }), h({ result: 'no_contest' }), h({ result: 'loss' }), h({ source: 'custom', result: 'win' }), h({ result: 'tie' })];
    expect(lastTen(list)).toEqual(['w', 'l', 'd']);
  });
  it('sums the week, ignoring older and unrecorded changes', () => {
    const now = Date.parse('2026-12-16T12:00:00Z');
    const list = [h({ my_elo_change: 12 }), h({ my_elo_change: -5 }), h({ my_elo_change: null }), h({ my_elo_change: 30, ended_at: '2026-12-01T00:00:00Z' })];
    expect(weekDelta(list, now)).toBe(7);
    expect(weekDelta([], now)).toBeNull();
  });
  it('writes ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 37, 102, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '37th', '102nd', '111th']);
  });
  it('labels results', () => {
    expect(recentResult(h({ result: 'win' }))).toEqual({ label: 'Won', won: true });
    expect(recentResult(h({ result: 'no_contest' })).label).toBe('No contest');
  });
});
