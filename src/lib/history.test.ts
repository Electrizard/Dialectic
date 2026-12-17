import { describe, expect, it } from 'vitest';
import { describeResult, formatEloChange, ratingLine, recordRow, sideLabel, sparkPath, winRate } from './history';

describe('describeResult', () => {
  it('names wins and losses, including forfeits', () => {
    expect(describeResult('win', 'timeout')).toEqual({ label: 'Win', tone: 'win' });
    expect(describeResult('win', 'forfeit')).toEqual({ label: 'Win by forfeit', tone: 'win' });
    expect(describeResult('loss', 'agreed_end')).toEqual({ label: 'Loss', tone: 'loss' });
    expect(describeResult('loss', 'forfeit')).toEqual({ label: 'Forfeited', tone: 'loss' });
  });

  it('keeps draws, aborts, no contests and pending judging neutral', () => {
    expect(describeResult('tie', 'agreed_end').label).toBe('Draw');
    expect(describeResult('aborted', 'abort').label).toBe('Aborted');
    expect(describeResult('no_contest', 'no_contest').label).toBe('No contest');
    expect(describeResult('pending', 'timeout').label).toBe('Being judged');
    for (const r of ['tie', 'aborted', 'no_contest', 'pending']) expect(describeResult(r, null).tone).toBe('neutral');
  });
});

describe('formatEloChange', () => {
  it('signs the change', () => {
    expect(formatEloChange(16)).toBe('+16');
    expect(formatEloChange(-16)).toBe('-16');
    expect(formatEloChange(0)).toBe('±0');
  });

  it('is null when nothing was recorded', () => {
    expect(formatEloChange(null)).toBeNull();
  });
});

describe('winRate', () => {
  it('rounds to a whole percentage and handles no games', () => {
    expect(winRate(2, 3)).toBe(67);
    expect(winRate(0, 0)).toBe(0);
  });
});

describe('sideLabel', () => {
  it('capitalizes known sides', () => {
    expect(sideLabel('affirm')).toBe('Affirm');
    expect(sideLabel('negate')).toBe('Negate');
    expect(sideLabel(null)).toBe('—');
  });
});

describe('History A rows', () => {
  const base = { id: 'd1', topic: 'T', source: 'ranked', my_side: 'affirm', opponent_username: 'theo_v', result: 'win', ended_reason: 'agreed_end', my_elo_change: 17, has_judgment: true, ended_at: '2026-12-16T20:00:00Z' };
  it('a judged ranked win', () => {
    const r = recordRow(base);
    expect(r).toMatchObject({ when: '16 Dec', month: 'December 2026', result: 'Won', tone: 'r-won', mySide: 'for', to: '/judgment/d1', go: 'Read the judgment' });
    expect(r.delta).toEqual({ text: '+17', up: true, muted: false });
  });
  it('forfeits, private, older rows, aborted and pending', () => {
    expect(recordRow({ ...base, result: 'loss', ended_reason: 'forfeit', my_elo_change: -15, has_judgment: false })).toMatchObject({ result: 'Forfeited', to: null, go: 'Not judged', delta: { text: '−15' } });
    expect(recordRow({ ...base, source: 'custom', my_elo_change: null }).delta.text).toBe('Not rated');
    expect(recordRow({ ...base, my_elo_change: null }).delta).toMatchObject({ text: '–', muted: true });
    expect(recordRow({ ...base, result: 'aborted', has_judgment: false, my_elo_change: null })).toMatchObject({ result: 'Aborted', tone: 'r-no-contest', to: null });
    // The abort or no-contest reason is stored as a judgment, but there is no verdict to read.
    expect(recordRow({ ...base, result: 'aborted', has_judgment: true })).toMatchObject({ to: null, go: 'Not judged' });
    expect(recordRow({ ...base, result: 'no_contest', has_judgment: true })).toMatchObject({ to: null, go: 'Not judged' });
    expect(recordRow({ ...base, result: 'pending', has_judgment: false, my_elo_change: null })).toMatchObject({ to: '/debate/d1', go: 'See the result' });
    expect(recordRow({ ...base, opponent_username: null }).opponent).toBe('a deleted account');
  });
  it('traces the rating back through recorded changes, newest entries first', () => {
    const e = (result: string, my_elo_change: number | null, source = 'ranked') => ({ ...base, result, my_elo_change, source });
    expect(ratingLine([e('win', 17), e('aborted', null), e('loss', -15), e('win', 8, 'custom'), e('tie', 1)], 1202)).toEqual([1199, 1200, 1185, 1202]);
    expect(ratingLine([e('win', 17), e('loss', null), e('win', 5)], 1202)).toEqual([1185, 1202]);
    expect(ratingLine([e('win', 1), e('win', 1), e('win', 1)], 10, 2)).toEqual([8, 9, 10]);
  });
  it('draws a path', () => {
    expect(sparkPath([0, 10], 10, 10, 0)).toBe('M0.0 10.0 L10.0 0.0');
  });
});
