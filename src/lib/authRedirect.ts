/** Where password-reset emails send the user back to. */
export const RESET_PASSWORD_PATH = '/reset-password';

/** Shortest password the app accepts (Supabase's default minimum). */
export const MIN_PASSWORD_LENGTH = 6;

/**
 * When an email link is used up or expired, Supabase redirects back with the
 * error in the URL fragment or query, e.g.
 * `#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`.
 * Returns a message to show, or null if the URL carries no error.
 */
export function authRedirectError(hash: string, search = ''): string | null {
  for (const part of [hash.replace(/^#/, ''), search.replace(/^\?/, '')]) {
    const params = new URLSearchParams(part);
    if (!params.has('error') && !params.has('error_code')) continue;
    if (params.get('error_code') === 'otp_expired') {
      return 'This reset link has expired or was already used. Request a new one.';
    }
    return params.get('error_description') || 'This reset link is not valid. Request a new one.';
  }
  return null;
}

/** A problem with the new password, or null if it is acceptable. */
export function newPasswordProblem(password: string, confirmation: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (password !== confirmation) return "The passwords don't match.";
  return null;
}
