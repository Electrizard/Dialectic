// What a buyer agrees to at checkout. The app shows the same words
// (src/lib/consent.ts; a unit test keeps the two identical). Change both and
// bump the version together: create-checkout refuses any other version.
export const CONSENT_VERSION = "premium-2026-12-20";

export const CONSENT_DISCLOSURE =
  "Dialectic Premium is $15 a month, charged today and then every month on the same date until you cancel. " +
  "You can cancel any time from your account page; you keep Premium until the end of the month you've paid for. " +
  "Payments aren't refunded, except as described in section 8 of the Terms of Service.";
