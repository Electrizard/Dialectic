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
- [x] **Payments** — signed Stripe webhook is the source of truth for `is_premium` (re-reads subscriptions from Stripe; active/trialing only); server-only `billing_customers` links each user to one customer; checkout tagged with the user ID, no second subscription; return from checkout reconciles by session ID; pre-existing customers linked by confirmed email. Stripe **sandbox**: webhook endpoint + `STRIPE_WEBHOOK_SECRET` set, key/price/portal checked; sandbox purchase and cancel confirmed working by the user. *(deployed 2026-12-15, commit `bd2753b`)* Going live later needs a live-mode endpoint, signing secret, key and price.

## Open items

- [ ] **Confirm the Vercel deploy** of `45885f3` succeeded, and sign in to the live site once. *(owner: user; Claude can't see Vercel)*
- [ ] **AI judge model** — `gpt-3.5-turbo` was shut down by OpenAI on 2026-10-23, so live judging currently ends as "no contest". *Deferred by the user's choice; options and prices were discussed on 2026-12-14 (recommended `gpt-6.2-sol`, cheapest `gpt-6-luna`).*

## Next, in order

1. [ ] **One topic source** — *code done and tested locally 2026-12-15 (branch `one-topic-source`); waiting for approval to push the migration, then merge (the new frontend needs the table, so the migration goes first).*
   - [x] `debate_topics` table seeded with the 30 curated topics (6 categories); signed-in users read active topics only; no client writes.
   - [x] Quick Play draws a random active topic from it; the 10 old hardcoded Quick Play topics are retired (past debates keep their text).
   - [x] `join_queue` only accepts listed, active propositions (no more made-up topics via the URL). Custom games still take free text.
   - [x] Topic selection loads from the table; `src/data/debate-prompts.json` and its test removed. Add or retire topics with SQL (`active = false` hides one).
   - [x] Tests: `03_topics.test.sql` (12 checks); 126 database and 24 end-to-end tests pass.
2. [ ] **Password reset**.
3. [ ] **Leaderboard and debate history**.
4. [ ] **Metadata and branding** — page title, social images, README, footer year.
5. [ ] **Cleanup** — unused dependencies and shadcn UI files, `App.css`, split large pages, stricter TypeScript.
6. [ ] *(optional)* **Commit the two-browser game test** — needs `playwright-core` as a devDependency (ask first).
