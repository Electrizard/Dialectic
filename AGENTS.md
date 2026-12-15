# Project implementation rules

- Database changes are migrations in `supabase/migrations`. Test them on the local stack first (`npx supabase db reset`, then `npx supabase test db`) before pushing to the live project.
- Keep database permission and game-rule regression tests in `supabase/tests/database` as pgTAP files. Each file runs in one transaction and rolls back, so tests never leave data behind.
- Clients only read game tables; every write goes through a `SECURITY DEFINER` RPC that checks `auth.uid()`. Never grant table writes or internal functions to `anon` or `authenticated`.
- Edge Functions import `npm:` packages (esm.sh resolves nested dependencies unreliably). Type-check them with `npm run typecheck:functions`.
- End-to-end checks run through the real HTTP APIs of the local stack: `npx supabase start`, `npx supabase functions serve` in another terminal, then `npm run test:integration`. They refuse to run against anything but `127.0.0.1`.
