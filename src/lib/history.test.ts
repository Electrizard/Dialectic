import { describe, expect, it } from 'vitest';
import { describeResult, formatEloChange, sideLabel, winRate } from './history';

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
