import { describe, expect, it } from 'vitest';
import { authRedirectError, newPasswordProblem } from './authRedirect';

describe('authRedirectError', () => {
  it('is null for a normal recovery redirect', () => {
    expect(authRedirectError('#access_token=abc&type=recovery')).toBeNull();
    expect(authRedirectError('', '')).toBeNull();
  });

  it('explains an expired or used link', () => {
    const hash = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';
    expect(authRedirectError(hash)).toMatch(/expired or was already used/);
  });

  it('passes on other error descriptions, from the fragment or the query', () => {
    expect(authRedirectError('#error=server_error&error_description=Something+broke')).toBe('Something broke');
    expect(authRedirectError('', '?error=access_denied&error_description=Denied')).toBe('Denied');
  });

  it('falls back to a generic message', () => {
    expect(authRedirectError('#error=access_denied')).toMatch(/not valid/);
  });
});

describe('newPasswordProblem', () => {
  it('requires the minimum length', () => {
    expect(newPasswordProblem('abc', 'abc')).toMatch(/at least 6/);
  });

  it('requires both entries to match', () => {
    expect(newPasswordProblem('abcdef', 'abcdeg')).toMatch(/don't match/);
  });

  it('accepts a valid password', () => {
    expect(newPasswordProblem('abcdef', 'abcdef')).toBeNull();
  });
});
