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
- [x] **One topic source** — `debate_topics` table (30 curated topics, 6 categories) feeds Choose Topic and Quick Play; `join_queue` only accepts listed, active propositions; the 10 hardcoded Quick Play topics and `src/data/debate-prompts.json` are gone. Add topics with SQL; `active = false` retires one. Custom games keep free-text topics. *(deployed 2026-12-15, commit `ce7ec12`)*
- [x] **Password reset** — "Forgot password?" in the sign-in dialog (same answer whether or not the account exists); `/reset-password` page sets the new password, explains expired/used links, and doubles as change-password for signed-in users; a recovery session that lands elsewhere is sent to `/reset-password`. Tests: `src/lib/authRedirect.test.ts`, `tests/integration/password-reset.test.ts`. *(merged 2026-12-15; emails only work once the Auth URL item below is fixed)*
- [x] **Leaderboard and debate history** — `/leaderboard` (signed-in only, 3+ rated games, top 50 plus your own row, public fields only) and `/history` (finished debates, 20 at a time, result, rating change, judgment link). Ranked results now record each player's rating change; older debates have none. 5 players qualified at launch. *(deployed 2026-12-15, commit `7d12543`)*

## Open items

- [ ] **Supabase Auth URLs** *(owner: user, in the Supabase dashboard → Authentication → URL Configuration; found 2026-12-15 with `npx supabase config diff`)* — Site URL is `http://localhost:3000` and the redirect list holds only old Lovable domains, so reset emails (and the page after confirming a sign-up) send people to localhost. Set Site URL to the Vercel production URL and add `https://<vercel-domain>/**` to Redirect URLs. Never fix this with `supabase config push`: the local config would overwrite other live auth settings (e.g. email confirmations).
- [ ] **Confirm the Vercel deploy** of `45885f3` succeeded, and sign in to the live site once. *(owner: user; Claude can't see Vercel)*
- [ ] **AI judge model** — `gpt-3.5-turbo` was shut down by OpenAI on 2026-10-23, so live judging currently ends as "no contest". *Deferred by the user's choice; options and prices were discussed on 2026-12-14 (recommended `gpt-6.2-sol`, cheapest `gpt-6-luna`).*

## Next, in order

1. [ ] **Metadata and branding** — page title, social images, README, footer year.
2. [ ] **Cleanup** — unused dependencies and shadcn UI files, `App.css`, split large pages, stricter TypeScript.
3. [ ] *(optional)* **Commit the two-browser game test** — needs `playwright-core` as a devDependency (ask first).
