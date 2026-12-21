// Shared by the integration tests.

/** Sign-up metadata recording acceptance of the current legal documents. */
export const LEGAL = { terms_version: "draft-2026-12-20", privacy_version: "draft-2026-12-20" };

/** Header the auto-abort-check cron job sends (matches functions.env). */
export const CRON_HEADERS = { "x-cron-secret": "local-fake-cron-secret" };
