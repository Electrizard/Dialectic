# Dialectic

Live one-on-one debates on a clock, judged by AI, with an Elo rating.

Two players are matched on a proposition, one arguing for and one against. They take turns
against a chess-style clock, and when the debate ends an AI judge reads the transcript, scores
both sides on six criteria and decides the result. Ranked debates move each player's rating.

Live site: https://dialectic-delta.vercel.app

For the product without the technical detail (what it is, who it's for, how it feels, the voice),
see [`PRODUCT.md`](PRODUCT.md).

## Stack

- **Frontend:** React 18, TypeScript, Vite, React Router, TanStack Query. The look comes from the
  prototypes in `design-lab/` (shared styles in `src/styles/`, components in `src/components/ds/`,
  visual engines in `src/visual/`).
- **Backend:** Supabase: Postgres with every game rule in the database (matchmaking, turns,
  clocks, timeouts, results and Elo), Auth, Realtime, and Edge Functions in `supabase/functions/`
  (the AI judge, the timeout sweeper, and Stripe checkout, portal and webhook).
- **Hosting:** Vercel, deployed from `main`.

## Working on it

Read [`AGENTS.md`](AGENTS.md) (the project's rules) and [`roadmap.md`](roadmap.md) (what's done
and what's next) first.

```sh
npm install
npm run dev            # the app against the live Supabase project, on http://localhost:8080
```

To work against a local copy of the backend instead (needs Docker):

```sh
npx supabase start
npx supabase status -o env     # copy API_URL and ANON_KEY into .env.localstack as
                               # VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev:local
```

## Checks

```sh
npm test                    # unit tests
npm run typecheck           # app types
npm run typecheck:functions # Edge Function types
npm run lint
npm run build
npx supabase db reset && npx supabase test db    # database rules (local stack)
npm run test:integration    # end-to-end through the local stack's APIs
```

Integration tests need `npx supabase functions serve --env-file tests/integration/functions.env`
running in another terminal. Database changes are migrations in `supabase/migrations`, tested on
the local stack before they go live.
