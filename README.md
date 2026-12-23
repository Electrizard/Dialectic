# Dialectic

Live one-on-one debates on a chess-style clock, judged by AI, with Elo ratings.

Two players are matched on a proposition—one arguing for, one against—and trade timed turns enforced by the server. When a debate finishes, a background AI judge evaluates the transcript across six criteria, validates quotes against the record, and updates ranked Elo ratings.

**Live preview:** https://dialectic-delta.vercel.app *(Stripe billing currently runs in sandbox mode)*

<!-- Optional: add a single clean screenshot of an active debate room here -->

## Stack

- **Frontend:** React 18, TypeScript, Vite, React Router, TanStack Query, custom CSS design system
- **Backend:** Supabase (PostgreSQL, Auth, Realtime) and Deno Edge Functions (AI judge, timeout/retry sweeper, Stripe checkout/portal/webhooks)
- **Testing & Hosting:** Vitest, pgTAP, Docker (local Supabase stack), Vercel

## Engineering Highlights

- **Server-Enforced Game Rules & Least-Privilege Data Layer:** Direct client writes (`INSERT`/`UPDATE`/`DELETE`) are revoked on public game tables. Row-Level Security scopes client reads, while caller-verified `SECURITY DEFINER` PostgreSQL RPCs enforce turn order, server-authoritative clocks, and all state transitions.
- **Race-Safe Elo Finalization:** Debate finalization acquires a transactional row lock and checks a processed-result flag to guarantee at most one rating update per debate under concurrent requests. Rating mutations lock both players' profiles in a deterministic order to serialize updates across overlapping debates.
- **Resilient Background AI Judging:** Judging runs asynchronously (`202 Accepted`) using 5-minute expiring worker claims, persisted intermediate progress, and scheduled retries—falling back to an unrated result after 5 failed attempts. Player text is escaped, returned quotes are verified against the transcript, and margins/ratings are computed in code.
- **Serialized Ranked Matchmaking & Webhook Sync:** Ranked matchmaking serializes queue claims in PostgreSQL to prevent competing requests from matching the same player, and signed Stripe webhooks reconcile subscription state by re-reading authoritative data from Stripe to handle duplicate or out-of-order deliveries.

## Local Development

Running the full stack locally requires **Node.js** and **Docker**.

```sh
# 1. Install dependencies
npm install

# 2. Start the local Supabase stack (PostgreSQL, Auth, Realtime, Edge runtime)
npx supabase start

# 3. Copy API_URL and ANON_KEY into .env.localstack as
#    VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npx supabase status -o env

# 4. Launch the frontend against the local backend (http://localhost:8080)
npm run dev:local
