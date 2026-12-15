# Project implementation rules

- `roadmap.md` is the living plan. Read it before starting work. Update it in the same commit as any change that finishes, starts, adds or reorders an item (tick boxes, add dates and commits), so the next session knows where things stand.
- Database changes are migrations in `supabase/migrations`. Test them on the local stack first (`npx supabase db reset`, then `npx supabase test db`) before pushing to the live project.
- Keep database permission and game-rule regression tests in `supabase/tests/database` as pgTAP files. Each file runs in one transaction and rolls back, so tests never leave data behind.
- Clients only read game tables; every write goes through a `SECURITY DEFINER` RPC that checks `auth.uid()`. Never grant table writes or internal functions to `anon` or `authenticated`.
- Edge Functions import `npm:` packages (esm.sh resolves nested dependencies unreliably). Type-check them with `npm run typecheck:functions`.
- End-to-end checks run through the real HTTP APIs of the local stack: `npx supabase start`, `npx supabase functions serve` in another terminal, then `npm run test:integration`. They refuse to run against anything but `127.0.0.1`.
- To use the app against the local stack, put the local `API_URL` and `ANON_KEY` (from `npx supabase status -o env`) into an ignored `.env.localstack` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then `npm run dev:local`. Without them the app talks to production.
- Realtime: subscribe to `postgres_changes` without `filter` and pick rows out in the browser. Row-level security already limits events to the player's own rows, and Realtime checks filter columns against the `anon` role, which cannot read game tables. `useAuth` hands the session token to Realtime so channels never join as anon.
