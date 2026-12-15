# Dialectic roadmap

The living plan for the project. Read it before starting work, and update it in the
same commit as any change that finishes, starts, adds or reorders an item.
Background: the full repository audit of 2026-12-14 (sections 9–10 hold the original priorities).

## Done

- [x] **Tooling baseline** — npm only, Vitest, typecheck scripts, Supabase CLI, local Docker stack, Gitleaks pre-commit hook. *(2026-12-14)*
- [x] **Database security** — clients only read game tables; every write goes through `SECURITY DEFINER` RPCs checking `auth.uid()`; anon has no table access; invites looked up by RPC. *(deployed 2026-12-14)*
- [x] **Server-side game rules** — matchmaking, turns and clocks, timeouts, agreed end, forfeit, abort and custom games all run in the database. *(deployed 2026-12-14)*
- [x] **Reliable judging** — exactly-once results and Elo, 3 retries then "no contest", a timeout sweeper in the every-minute job. *(deployed 2026-12-14)*
- [x] **Frontend on the new rules** — route guard, error boundary, TopicSelection crash fixed, abort and no-contest shown correctly, Realtime fixed, judgment page shows only the judge's words. *(deployed 2026-12-14, commit `45885f3`)*

## Open items

- [ ] **Confirm the Vercel deploy** of `45885f3` succeeded, and sign in to the live site once. *(owner: user; Claude can't see Vercel)*
- [ ] **AI judge model** — `gpt-3.5-turbo` was shut down by OpenAI on 2026-10-23, so live judging currently ends as "no contest". *Deferred by the user's choice; options and prices were discussed on 2026-12-14 (recommended `gpt-6.2-sol`, cheapest `gpt-6-luna`).*

## Next, in order

1. [ ] **Payments** — *code done 2026-12-15 (commit `bd2753b`); migration and functions deployed 2026-12-15; Stripe **sandbox** webhook set up 2026-12-15; waiting for a test purchase.*
   - [x] Signed `stripe-webhook` function re-reads the customer's subscriptions from Stripe and sets `is_premium` (active/trialing only; past_due loses it).
   - [x] Server-only `billing_customers` table links each user to one Stripe customer; checkout tags the session and subscription with the user ID; no second subscription; portal uses the stored customer.
   - [x] Return from checkout reconciles with the session ID (only the user who started it may claim it); the app no longer calls Stripe on every sign-in.
   - [x] Customers from before this change are linked by **confirmed** email, by the webhook or by Refresh Status.
   - [x] Tests: `02_billing.test.sql` (24 checks) and `tests/integration/billing.test.ts` (14, against a fake Stripe).
   - [x] **Deployed with approval (2026-12-15):** migration `20261216000000_stripe_billing.sql`; functions `stripe-webhook`, `create-checkout`, `check-subscription`, `customer-portal`. Until `STRIPE_WEBHOOK_SECRET` is set the webhook answers 500 "Webhook not configured" (Stripe retries); checkout, portal and Refresh Status already work.
   - [x] **Stripe sandbox webhook** (2026-12-15): endpoint `.../functions/v1/stripe-webhook`, snapshot payloads, the 6 events; signing secret set as `STRIPE_WEBHOOK_SECRET`. Checked 2026-12-15: `STRIPE_SECRET_KEY` is the sandbox key, the $15/month price exists and is active, the customer portal is activated with cancellation on. Going live later needs a new endpoint, secret, key and price in live mode.
   - [ ] One sandbox checkout (card 4242 4242 4242 4242) and cancel on the live site; webhook deliveries should show 200 in Stripe.
2. [ ] **One topic source** — the database's 10 hardcoded Quick Play topics vs `src/data/debate-prompts.json`.
3. [ ] **Password reset**.
4. [ ] **Leaderboard and debate history**.
5. [ ] **Metadata and branding** — page title, social images, README, footer year.
6. [ ] **Cleanup** — unused dependencies and shadcn UI files, `App.css`, split large pages, stricter TypeScript.
7. [ ] *(optional)* **Commit the two-browser game test** — needs `playwright-core` as a devDependency (ask first).
