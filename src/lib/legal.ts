// The legal documents and consents the app asks for, and the account rules the
// server enforces, in words a player can act on.

/** Where anyone can reach us, with or without an account. Forwards to the owner's inbox. */
export const SUPPORT_EMAIL = 'support@dialectic.online';

/**
 * The versions a new account accepts at sign-up. They must match the current
 * rows of public.legal_documents: if they don't, sign-up still works and the
 * acceptance gate asks again after the first sign-in.
 */
export const LEGAL_VERSIONS = { terms_version: '2026-12-25', privacy_version: '2026-12-25' } as const;

/**
 * What a buyer agrees to before Stripe Checkout opens. Identical to
 * supabase/functions/_shared/consent.ts, which stores it with the checkout
 * (legal.test.ts checks they match). Change both, and the version, together.
 */
export const CONSENT_VERSION = 'premium-2026-12-20';
export const CONSENT_DISCLOSURE =
  'Dialectic Premium is $15 a month, charged today and then every month on the same date until you cancel. ' +
  "You can cancel any time from your account page; you keep Premium until the end of the month you've paid for. " +
  "Payments aren't refunded, except as described in section 8 of the Terms of Service.";

/**
 * The same username rules as the database (private.username_problem), minus
 * its word list, which only the server checks. Null when the name is fine.
 */
export function usernameProblem(name: string): string | null {
  if (!/^[A-Za-z0-9_]{3,24}$/.test(name)) return 'Use 3 to 24 letters, numbers or underscores';
  const n = name.toLowerCase();
  if (/^(admin|administrator|mod|moderator|support|dialectic|system|staff|official|judge|root|null|undefined)/.test(n)
    || n.startsWith('former_player')) {
    return 'That username is reserved';
  }
  return null;
}

/** Reasons the server refuses to let an account play or buy (hints from private.assert_can_play). */
export type AccountBlock =
  | 'account_closed' | 'account_closing' | 'account_banned' | 'account_ineligible'
  | 'account_suspended' | 'legal_acceptance_required' | 'age_check_required';

const BLOCKS: readonly string[] = [
  'account_closed', 'account_closing', 'account_banned', 'account_ineligible',
  'account_suspended', 'legal_acceptance_required', 'age_check_required',
];

/** The account reason behind an RPC or function error, if it is one. */
export function accountBlockOf(error: unknown): AccountBlock | null {
  if (!error || typeof error !== 'object') return null;
  const e = error as { hint?: unknown; code?: unknown };
  for (const v of [e.hint, e.code]) if (typeof v === 'string' && BLOCKS.includes(v)) return v as AccountBlock;
  return null;
}

export interface AccountState {
  terms_version: string | null;
  privacy_version: string | null;
  needs_acceptance: boolean;
  suspended_until: string | null;
  banned: boolean;
  ineligible: boolean;
  deletion_requested_at: string | null;
  age_check_required: boolean;
}

/** One line about a restriction on the account, or null when there is none. */
export function accountRestriction(s: AccountState | null | undefined, now = Date.now()): string | null {
  if (!s) return null;
  if (s.deletion_requested_at) return 'Your account is being deleted. You can\u2019t start new debates.';
  if (s.banned) return `This account has been banned for breaking the rules. To appeal, email ${SUPPORT_EMAIL}.`;
  if (s.ineligible) return 'This account can\u2019t play because of the age requirements in our Terms of Service.';
  if (s.suspended_until && new Date(s.suspended_until).getTime() > now) {
    const until = new Date(s.suspended_until).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    return `Your account is suspended until ${until}. You can still read your history. To appeal, email ${SUPPORT_EMAIL}.`;
  }
  return null;
}
