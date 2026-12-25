/**
 * Our own emails (supabase/templates) link straight to the site with a one-time token in the
 * fragment, e.g. `/reset-password#token_hash=...&type=recovery`, instead of through Supabase's
 * address. The fragment is never sent to a server, so the token stays out of request logs.
 */
export type EmailLinkType = 'email' | 'recovery';
export interface EmailLink { tokenHash: string; type: EmailLinkType }

/** The one-time token in the page's address, or null when there is none. */
export function readEmailLink(hash: string): EmailLink | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const tokenHash = params.get('token_hash');
  const type = params.get('type');
  if (!tokenHash || (type !== 'email' && type !== 'recovery')) return null;
  return { tokenHash, type };
}

/** What to tell someone whose link was refused. */
export function emailLinkProblem(type: EmailLinkType, code: string | undefined): string {
  if (code !== 'otp_expired') return 'We couldn’t check this link. Open it again from the email.';
  return type === 'recovery'
    ? 'This reset link has expired or was already used.'
    : 'This link has expired or was already used. If you’ve confirmed your email before, just sign in.';
}
