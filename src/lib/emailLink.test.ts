import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emailLinkProblem, readEmailLink } from './emailLink';

describe('readEmailLink', () => {
  it('reads both kinds of link', () => {
    expect(readEmailLink('#token_hash=abc&type=recovery')).toEqual({ tokenHash: 'abc', type: 'recovery' });
    expect(readEmailLink('#token_hash=abc&type=email')).toEqual({ tokenHash: 'abc', type: 'email' });
  });

  it('ignores everything else, including links from the old emails', () => {
    for (const hash of ['', '#how-it-works', '#access_token=a&type=recovery', '#token_hash=&type=email', '#token_hash=abc', '#token_hash=abc&type=invite']) {
      expect(readEmailLink(hash)).toBeNull();
    }
  });
});

describe('emailLinkProblem', () => {
  it('tells a used link from one we could not check', () => {
    expect(emailLinkProblem('recovery', 'otp_expired')).toMatch(/expired or was already used/);
    expect(emailLinkProblem('email', 'otp_expired')).toMatch(/just sign in/);
    expect(emailLinkProblem('email', undefined)).toMatch(/Open it again/);
  });
});

describe('email templates', () => {
  it.each([
    ['confirm-signup', '/', 'email'],
    ['reset-password', '/reset-password', 'recovery'],
  ])('%s links only to our own site, with a link the app reads', (file, path, type) => {
    const html = readFileSync(`supabase/templates/${file}.html`, 'utf8');
    const links = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace('{{ .TokenHash }}', 'abc'));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(new URL(link).origin).toBe('https://dialectic.online');
    const url = new URL(links[0]);
    expect(url.pathname).toBe(path);
    expect(readEmailLink(url.hash)).toEqual({ tokenHash: 'abc', type });
    expect(html).not.toContain('ConfirmationURL');
  });
});
