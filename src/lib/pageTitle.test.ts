import { describe, expect, it } from 'vitest';
import { titleFor } from './pageTitle';

describe('titleFor', () => {
  it('names the homepage plainly', () => expect(titleFor('/')).toBe('Dialectic'));
  it('names each screen', () => {
    expect(titleFor('/dashboard')).toBe('Dashboard · Dialectic');
    expect(titleFor('/match/abc')).toBe('Match found · Dialectic');
    expect(titleFor('/debate/abc')).toBe('Debate · Dialectic');
    expect(titleFor('/judgment/abc')).toBe('Judgment · Dialectic');
    expect(titleFor('/custom-game/XYZ')).toBe('Invite · Dialectic');
    expect(titleFor('/reset-password')).toBe('Password · Dialectic');
    expect(titleFor('/leaderboard')).toBe('Leaderboard · Dialectic');
    expect(titleFor('/history')).toBe('History · Dialectic');
    expect(titleFor('/account')).toBe('Account · Dialectic');
    expect(titleFor('/terms')).toBe('Terms of Service · Dialectic');
    expect(titleFor('/privacy')).toBe('Privacy Policy · Dialectic');
  });
  it('names old addresses that redirect, and ignores case as the routes do', () => {
    for (const path of ['/debate-entry', '/topic-selection', '/queue']) expect(titleFor(path)).toBe('Dashboard · Dialectic');
    expect(titleFor('/Privacy')).toBe('Privacy Policy · Dialectic');
  });
  it('falls back to not found', () => expect(titleFor('/nope')).toBe('Not found · Dialectic'));
});
