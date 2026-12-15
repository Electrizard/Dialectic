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

1. [ ] **Payments** — Stripe webhook as the source of truth for `is_premium`; store customer and subscription IDs; reconcile on return from checkout.
2. [ ] **One topic source** — the database's 10 hardcoded Quick Play topics vs `src/data/debate-prompts.json`.
3. [ ] **Password reset**.
4. [ ] **Leaderboard and debate history**.
5. [ ] **Metadata and branding** — page title, social images, README, footer year.
6. [ ] **Cleanup** — unused dependencies and shadcn UI files, `App.css`, split large pages, stricter TypeScript.
7. [ ] *(optional)* **Commit the two-browser game test** — needs `playwright-core` as a devDependency (ask first).
