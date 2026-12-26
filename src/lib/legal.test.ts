import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  accountBlockOf, accountRestriction, CONSENT_DISCLOSURE, CONSENT_VERSION, LEGAL_VERSIONS, usernameProblem,
  type AccountState,
} from './legal';

const root = path.resolve(__dirname, '../..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');

describe('checkout consent', () => {
  it('shows exactly the words the server stores', () => {
    const server = read('supabase/functions/_shared/consent.ts');
    const version = server.match(/CONSENT_VERSION = "([^"]+)"/)![1];
    const pieces = [...server.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`) as string);
    expect(version).toBe(CONSENT_VERSION);
    expect(pieces.slice(1).join('')).toBe(CONSENT_DISCLOSURE);
  });

  it('states the price, the renewal and how to cancel', () => {
    expect(CONSENT_DISCLOSURE).toMatch(/\$15 a month/);
    expect(CONSENT_DISCLOSURE).toMatch(/until you cancel/);
    expect(CONSENT_DISCLOSURE).toMatch(/cancel any time/i);
  });
});

describe('legal versions', () => {
  it('match the newest versions in the migrations and the documents themselves', () => {
    const dir = path.join(root, 'supabase/migrations');
    const sql = readdirSync(dir).sort().map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n');
    for (const [kind, file, version] of [
      ['terms', 'terms-of-service', LEGAL_VERSIONS.terms_version],
      ['privacy', 'privacy-policy', LEGAL_VERSIONS.privacy_version],
    ]) {
      const seeded = [...sql.matchAll(new RegExp(`\\('${kind}', '(\\d{4}-\\d{2}-\\d{2})'`, 'g'))].map((m) => m[1]);
      expect(seeded.sort().at(-1)).toBe(version);
      expect(read(`legal/${file}.md`)).toContain(`**Version:** ${version}`);
    }
  });
});

describe('usernameProblem', () => {
  it('accepts ordinary names', () => {
    for (const n of ['ann', 'theo_v', 'Player_123', 'a'.repeat(24)]) expect(usernameProblem(n)).toBeNull();
  });
  it('refuses the wrong length or characters', () => {
    for (const n of ['ab', 'a'.repeat(25), 'with space', 'émile', 'dash-name', 'mail@x']) expect(usernameProblem(n)).not.toBeNull();
  });
  it('refuses reserved names, whatever the case', () => {
    for (const n of ['Admin', 'moderator7', 'DialecticTeam', 'judge_bot', 'former_player_1234']) {
      expect(usernameProblem(n)).toBe('That username is reserved');
    }
  });
});

describe('accountBlockOf', () => {
  it('reads the reason from an RPC hint or a function code', () => {
    expect(accountBlockOf({ code: 'P0001', hint: 'account_suspended', message: 'x' })).toBe('account_suspended');
    expect(accountBlockOf({ code: 'legal_acceptance_required' })).toBe('legal_acceptance_required');
    expect(accountBlockOf({ code: 'P0001', hint: 'something_else' })).toBeNull();
    expect(accountBlockOf(null)).toBeNull();
  });
});

describe('accountRestriction', () => {
  const base: AccountState = {
    terms_version: 'v', privacy_version: 'v', needs_acceptance: false, suspended_until: null,
    banned: false, ineligible: false, deletion_requested_at: null, age_check_required: false,
  };
  it('is silent for an ordinary account and an expired suspension', () => {
    expect(accountRestriction(base)).toBeNull();
    expect(accountRestriction({ ...base, suspended_until: '2020-01-01T00:00:00Z' })).toBeNull();
  });
  it('names each restriction, closure first', () => {
    expect(accountRestriction({ ...base, suspended_until: '2999-01-01T00:00:00Z' })).toMatch(/suspended until/);
    expect(accountRestriction({ ...base, banned: true })).toMatch(/banned.*support@dialectic\.online/);
    expect(accountRestriction({ ...base, ineligible: true })).toMatch(/age requirements/);
    expect(accountRestriction({ ...base, banned: true, deletion_requested_at: '2026-12-20T00:00:00Z' })).toMatch(/being deleted/);
  });
});
