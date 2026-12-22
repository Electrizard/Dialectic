// Shared by the integration tests.

/** Sign-up metadata recording acceptance of the current legal documents. */
export const LEGAL = { terms_version: "2026-12-22", privacy_version: "2026-12-22" };

/** Header the auto-abort-check cron job sends (matches functions.env). */
export const CRON_HEADERS = { "x-cron-secret": "local-fake-cron-secret" };
