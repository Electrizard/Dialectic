# Dialectic — Persistent Project Context

Last reviewed: **2026-12-05 (UTC)**. This is a documentation-only snapshot, not a release certification.

**2026-12-14 verification follow-up:** The auth watchdog timer annotation was changed from `NodeJS.Timeout` to `ReturnType<typeof setTimeout>` to match the available timer typings without changing runtime behavior. References below to TS2503 describe the December 5 snapshot, not an outstanding error after this correction; consult the latest preview verification output for current status. No gameplay, authentication flow, or payment behavior was changed.

**2026-12-14 selected security fixes:** The five security-definer functions `increment_debate_counts`, `handle_new_user`, `check_and_reset_daily_debates`, `update_elo_ratings`, and `reset_daily_debates` now have an empty fixed search path; their bodies already qualify application tables. The debate creation policy now applies only to authenticated participants, while trusted service-role matchmaking remains allowed. Rollback-only regression checks verified anonymous/nonparticipant denial, creation and readback for either participant, and trusted ranked creation; no test debates remained. The basic rescan no longer reports the six selected findings, and finding management confirmed they were resolved. Historical descriptions below of these mutable lookup paths and unrestricted debate insertion are superseded by this note. Other permissions, custom-join defects, and all unselected findings were left unchanged.

## 1. Evidence, scope, and how to use this document

Dialectic already has substantial implementations. Read them before adding replacements. This document consolidates the preceding comprehensive audit, but corrects it using current repository files and read-only queries against the connected Supabase project.

Evidence used for this snapshot:

- Current frontend, hooks, design configuration, all six Edge Function source files, package scripts, database migrations, and generated Supabase configuration/types.
- Live database columns, constraints, RLS policies, selected RPC definitions, and the `auto-abort-check` cron registration.
- Git history and the recorded conversation for recent product decisions and stopping points.
- Available preview verification output: the latest observed type-check reports `src/hooks/useAuth.tsx(33,36): error TS2503: Cannot find namespace 'NodeJS'`.

Status terms throughout this document:

- **Source-confirmed:** the implementation exists and was inspected; this is not proof that a real user can complete the flow.
- **Database-confirmed:** the relevant live schema/policy/function/job was inspected with a read-only query.
- **Known defect:** current code or database definitions demonstrate a conflict or missing safeguard. Some resulting behavior still needs a reproduction.
- **Unverified:** deployment, external settings, successful execution, or multi-user behavior was not exercised in this documentation session.

No sign-in, purchase, two-player debate, OpenAI request, database mutation, migration, deployment, or application fix was performed for this document. A successful end-to-end flow must not be inferred from source presence, a commit title, or earlier assistant completion claims. Future sessions should refresh this snapshot where they work.

## 2. Product purpose and target audience

**Dialectic** is a competitive, real-time, one-to-one debate platform. Users take opposing positions on a proposition, exchange timed arguments, and receive an AI assessment. Ranked matches maintain an Elo rating; custom games support private debates shared by invite link.

The apparent target audience, inferred from gameplay and topic content, is people interested in philosophy, ethics, society, technology, and improving argumentation: students, debate enthusiasts, and informal competitive debaters. No independently validated audience research is present in the inspected materials.

The intended value is structured intellectual practice, fair turn-taking, clear feedback, and repeatable competition—not an open-ended chatbot or a public discussion feed.

## 3. Core gameplay and user workflows

### Account and dashboard

1. Visit `/`, which currently presents a product introduction and opens a sign-in/sign-up dialog.
2. Sign in with email/password, or register with email/password/username. Registration supplies username metadata to Supabase Auth; the database registration trigger creates the profile.
3. The signed-in user reaches `/dashboard`, which loads profile statistics and attempts a daily-count reset.
4. The dashboard checks for an existing active/waiting debate and redirects back to it.

### Ranked modes

1. Dashboard → `/debate-entry` → Quick Play or Choose Topic.
2. Quick Play opens `/queue?type=quick_play`.
3. Choose Topic opens `/topic-selection`; select a proposition and **Affirm**, **Negate**, or **Any**, then open `/queue?type=choose_topic&topic=...&side=...`.
4. The user still clicks **Find Opponent** to insert a queue entry. The frontend invokes the matchmaking function once after joining.
5. Realtime debate insertion redirects the matched participants to `/debate/:debateId`.

Ranked debates use the database's default **300 seconds per player**. The affirming participant starts in the matchmaking implementation. The queue captures Elo, but the current matching algorithm does **not** filter or compare Elo ratings.

### Custom games

1. Dashboard → Create Game dialog; enter a free-text topic, side preference, and **1, 3, or 5 minutes per player**.
2. Generate a code stored as `custom_games.invite_link`; the displayed URL is `${window.location.origin}/custom-game/${code}`.
3. A friend opens the invitation. Joining requires a signed-in user who is not the creator.
4. The joiner creates a custom debate, assigns opposing sides, and attempts to link it back to the custom game. Explicit creator preferences are honored by this frontend branch; Any is assigned randomly.
5. The creator starts the custom debate regardless of side. The creator's dashboard polling can discover the new debate; the modal itself does not subscribe to a lobby-start event.

Invitations expire after 24 hours according to the row default and frontend check. Closing a generated-link dialog attempts to mark a waiting invitation cancelled. Custom joining currently has database/RLS conflicts described below; do not call it working end-to-end.

### Debate actions and endings

- Only the active player's composer is intended to permit a message. A local sending flag and local turn marker discourage double submissions.
- A message insertion is followed by a separate debate update: deduct the active player's elapsed time, switch `current_turn`, refresh `turn_started_at`, and clear `end_requested_by`.
- Early-end request/accept/decline controls are rendered. Tie request/response handlers exist, but the inspected action area does not render controls that call them; an accessible tie-voting workflow is not currently confirmed.
- An accepted early end or a clock expiry marks the debate finished and invokes AI judgment.
- An accepted tie writes a synthetic judgment and calls the Elo RPC directly; it does not request an AI evaluation.
- Forfeit gives the opponent the win; the client calls the Elo RPC for ranked games.
- Manual abort is offered while the current user has not sent their own first message. This is a per-user UI condition, not a check that both participants are still on their first moves; the write path is not independently server-enforced.
- Scheduled first-move inactivity checks can abort a debate without applying Elo.
- A finished/forfeited debate displays the result screen. A stored judgment enables **View Full Judgment** at `/judgment/:debateId`.

## 4. Technology stack and architecture

This is a **React 18 + TypeScript + Vite 5 single-page application**, not Next.js. It uses React Router 6 for browser routes, Tailwind CSS 3 for styling, and shadcn/Radix UI components. Lucide supplies icons. The package manifest includes TanStack React Query 5, Zod, React Hook Form, and other shadcn-related packages; presence in the manifest does not mean every feature uses them.

```text
React pages / hooks
  ├─ Supabase Auth → shared AuthProvider
  ├─ Supabase PostgREST → profiles, queue, debates, messages, custom games
  ├─ Supabase Realtime → debate/message/queue events
  └─ Supabase Edge Functions (Deno)
       ├─ matchmaking → debate creation / count RPC
       ├─ ai-judge → OpenAI → stored judgment / Elo RPC
       ├─ auto-abort-check ← Postgres cron + pg_net
       └─ Stripe checkout / subscription lookup / customer portal
```

`src/App.tsx` creates a QueryClient, wraps the app in AuthProvider, supplies tooltips/toasts, and registers routes. Much of the actual data fetching is direct Supabase calls with component-local state, not React Query-managed queries. Do not assume global query invalidation updates every screen.

The backend is hosted Supabase: Postgres, Auth, Realtime, SQL RPCs/triggers, and Deno Edge Functions. Vercel serves the frontend only. There is no project-owned persistent Node/Python server. Edge Function dependency versions differ from the frontend and from one another; do not update them incidentally.

## 5. Important directories and file responsibilities

| Path | Responsibility |
| --- | --- |
| `src/main.tsx` | React mount and global CSS import. |
| `src/App.tsx` | Shared providers and all React Router routes. |
| `src/pages/Index.tsx` | Public introduction, auth dialog entry, dashboard navigation. |
| `src/pages/Dashboard.tsx` | Profile/statistics, daily-count reset, mode entry, premium controls. |
| `src/pages/DebateEntry.tsx` | Quick Play / Choose Topic selection. |
| `src/pages/TopicSelection.tsx` | Category grouping, collapsible topic list, side dialog. |
| `src/pages/Queue.tsx` | Queue insertion/deletion, matchmaking invocation, realtime match navigation. |
| `src/pages/Debate.tsx` | Debate/transcript fetches, subscriptions, turn submission, votes, abort, forfeit, results. |
| `src/pages/Judgment.tsx` | Stored judgment rendering, criteria badges, feedback and selected transcript excerpts. |
| `src/pages/CustomGameJoin.tsx` | Invitation lookup, expiry check, login gate, side assignment and custom debate creation. |
| `src/pages/NotFound.tsx` | Catch-all route. |
| `src/hooks/useAuth.tsx` | Auth state, session refresh/watchdog, sign-in/up/out, subscription checking. |
| `src/hooks/useDebateTimer.tsx` | Local countdown derived from stored remaining time and turn timestamp. |
| `src/hooks/useDebateStatus.tsx` | Active/waiting debate lookup immediately and every 10 seconds on dashboard. |
| `src/components/auth/AuthModal.tsx` | Email/password registration and login forms. |
| `src/components/CustomGameModal.tsx` | Invitation generation, copying, and cancellation attempt on close. |
| `src/components/ui/` | Existing shadcn controls; reuse instead of creating competing controls. |
| `src/data/debate-prompts.json` | 30 `{ category, question, proposition }` records for Choose Topic. |
| `src/integrations/supabase/client.ts` | Generated typed Supabase client with currently embedded public project configuration. |
| `src/integrations/supabase/types.ts` | Generated database types; not proof of deployed policies or constraints. |
| `src/integrations/supabase/previewAuthStorage.ts` | Generated preview/editor auth-storage bridge; local storage fallback outside supported framed previews. |
| `src/index.css`, `tailwind.config.ts`, `components.json` | Semantic theme tokens, Tailwind mapping, shadcn configuration. |
| `supabase/functions/` | Six hosted Deno function implementations. |
| `supabase/migrations/` | Schema/RPC/RLS/trigger/realtime/cron migration history. |
| `supabase/config.toml` | Project reference and explicit JWT verification settings for three functions. |
| `vite.config.ts` | React/SWC, `@` alias, development tagging, port 8080. |
| `vercel.json`, `VERCEL_DEPLOYMENT.md`, `.vercelignore` | Vercel SPA deployment configuration and instructions. |
| `package.json`, `bun.lockb`, `package-lock.json` | Commands, dependencies, two existing lockfiles. |
| `README.md` | Mostly generic Lovable guidance; this document is the app-specific context. |

Routes: `/`, `/dashboard`, `/debate-entry`, `/topic-selection`, `/queue`, `/debate/:debateId`, `/judgment/:debateId`, `/custom-game/:inviteCode`, and `*`.

## 6. Database schema, relationships, and access model

The following tables and key columns were confirmed against the live database. UUID primary keys are generated; timestamps generally default to `now()`.

### `profiles`

- `id`, unique `user_id`, unique `username`.
- `elo_rating` defaults to 1200.
- `debates_today`, `total_debates`, `wins`, `losses`, `ties` default to 0.
- `is_premium` defaults to false; `last_debate_played_at` is a date.
- `created_at`, `updated_at`.
- `user_id` references `auth.users(id)`.

Preserve the inspected column name `debates_today`; do not invent a replacement such as `debates_today_count` when connecting existing profile views and RPCs.

### `debates`

- Identity/topic: `id`, `topic`.
- Participants/positions: `player1_id`, `player2_id`, nullable `player1_side`, `player2_side`.
- Clock: `current_turn`, `player1_time_remaining`, `player2_time_remaining`, `turn_started_at`.
- Outcome: `status`, `winner_id`, `ai_judgment` (TEXT containing JSON), `result_processed` (default false).
- Votes: `tie_requested_by`, `end_requested_by`.
- Lifecycle: `started_at`, `ended_at`, `created_at`, `updated_at`.
- `source` defaults to `ranked`; constrained to `ranked` / `custom`.
- Status is constrained to `waiting`, `active`, `finished`, `forfeited`.
- Participant, current-turn, winner, and request-owner UUIDs reference `profiles(user_id)`.

There is no separate `judging` or `aborted` status. An abort is encoded as a finished debate with a synthetic judgment and no winner; a pending judgment can also be a finished debate with no judgment yet.

### `debate_messages`

- `id`, `debate_id`, `user_id`, `message`, `turn_number`, `created_at`.
- Foreign keys to `debates(id)` and `profiles(user_id)`.
- No inspected unique constraint on `(debate_id, turn_number)`; database policies do not enforce turn ownership or one-message-per-turn semantics.

### `matchmaking_queue`

- `id`, unique `user_id`, `elo_rating`, `created_at`, nullable `topic`, nullable `side`, `queue_type`.
- `user_id` references `profiles(user_id)`.
- Side allows null or `affirm` / `negate` / `any`.
- Queue type is `quick_play` / `choose_topic`, defaulting to `quick_play`.

### `custom_games`

- `id`, `creator_id`, `topic`, `creator_side`, `time_limit`, unique `invite_link`, `status`.
- Nullable `joiner_id`, `debate_id`; `created_at`, `expires_at`.
- Side: `affirm` / `negate` / `any`; time limit: 60 / 180 / 300 seconds.
- Status: `waiting` / `active` / `completed` / `cancelled`.
- The live constraint list shows no foreign keys for creator/joiner/debate references.

### Live RLS policies

- Profiles: read self or participants in a shared debate/custom game; insert/update own profile.
- Debates: read/update when a participant; **INSERT policy is `WITH CHECK (true)`**, despite being named “System can insert debates.”
- Messages: participants read their debate's messages; insert as oneself into a participating debate. No UPDATE/DELETE policy was returned.
- Queue: read/insert/delete one's own entry; no UPDATE policy was returned.
- Custom games: insert as creator; update as existing creator or joiner; read as creator/joiner or whenever status is waiting.

These are real restrictions on reads, not comprehensive game-integrity controls. Self-profile UPDATE is not column-specific in these policies, so premium and statistics need a permission/grant review. Participant debate UPDATE can alter more than a player's intended actions. Security-definer RPCs inspected below contain no caller/participant authorization checks. Actual EXECUTE/column grants were not queried; do not claim a proven exploitation without checking them.

Waiting custom games are readable without checking possession of the invite code; the link does not itself establish a private access boundary. Before joining, the caller is not yet a custom-game participant and may not be allowed to read the creator's profile.

### SQL routines and triggers

- `handle_new_user()` / `on_auth_user_created`: registration profile creation with a fallback username and initial Elo.
- `update_updated_at_column()`: timestamp maintenance for profiles/debates in migrations.
- `increment_debate_counts(user_ids UUID[])`: increments daily and total counts when matchmaking creates a game; does not update the last-played date.
- `check_and_reset_daily_debates(user_id_param UUID)`: resets the requested user's daily count if the stored date is null/older than `CURRENT_DATE`, then records that date. Live definition is security-definer and has no pinned search path/caller check.
- `reset_daily_debates()`: bulk daily reset routine exists in migration history; no active daily-reset schedule was verified here.
- `update_elo_ratings(winner_id, loser_id, is_tie)`: rating and win/loss/tie changes; no debate ID, source guard, or idempotency token.
- `invalidate_custom_game_on_start()`: live function assigns `NEW.status := 'finished'` when joiner/debate references first become populated. **This conflicts with the live custom-game status constraint**, which excludes `finished`. The migration defines a BEFORE UPDATE trigger for this function; trigger attachment was not separately queried in this session.

Migration history includes multiple side-value constraint corrections. Replaying the entire history on populated data is unverified; some earlier scripts add constraints or update values in incompatible order. Inspect both live definitions and migration history before writing a new migration.

## 7. Supabase Edge Functions and external integrations

Connected Supabase project reference: `mwdtotrdypexuqvnfdka`. Project references and publishable keys identify public configuration; service-role credentials must remain private.

| Function | Input and source-confirmed responsibilities | Caveats |
| --- | --- | --- |
| `matchmaking` | Reads queue using service role, selects a pair, inserts ranked debate, removes pair, increments counts. | No in-handler caller validation; nontransactional pair claiming; broad fallback; no Elo comparison. |
| `ai-judge` | JSON `{ debate_id }`; loads debate/transcript/profiles, calls OpenAI, writes judgment/result, calls Elo for ranked source. | No caller/terminal-status validation in source; non-atomic result guard; no schema validator. |
| `auto-abort-check` | One-shot scan of active games for first-move inactivity; writes synthetic aborted result. | No in-handler authorization; no interval; depends on scheduled invocation and timestamps. |
| `create-checkout` | Validates bearer token with Supabase Auth; finds Stripe customer by email; creates subscription Checkout session and returns URL. | Hardcoded price ID; origin-derived redirects; does not grant entitlement itself. |
| `check-subscription` | Validates bearer token; finds Stripe customer by email and first active subscription; updates profile premium flag; returns subscribed/product/end fields. | On-demand, no webhook; subscription-item period compatibility and update-error handling need review. |
| `customer-portal` | Validates bearer token; finds Stripe customer by email; returns Billing Portal URL. | Requires configured portal in matching Stripe mode. |

`supabase/config.toml` explicitly sets `verify_jwt = false` for matchmaking, AI judging, and auto-abort. The other three functions are not explicitly configured there. Hosted deployment settings and source equivalence were not freshly checked.

### OpenAI

- Endpoint: OpenAI Chat Completions.
- Current source model: **`gpt-3.5-turbo`**, temperature 0.3.
- An inline dual-lens philosophical prompt is sent as the **system** message; the debate transcript is the user message.
- The source does not currently load the previously requested adjudicator document verbatim, nor implement the later username-keyed structured schema. The restore history explains why newer judging changes cannot be assumed present.
- `OPENAI_API_KEY` is read only in the hosted function. No successful request was made for this snapshot.

### Stripe

Historical user requirement: **Dialectic Premium Subscription, $15 per month**. The dashboard currently says “Dialectic Premium - $15/month.” The checkout source uses `price_1SHE8sHuDOabVakywYlSyRFI`; its actual amount, currency, recurring interval, product label, and test/live mode were not checked against Stripe in this session.

Checkout success redirects to `/dashboard?session_id={CHECKOUT_SESSION_ID}` and cancellation to `/dashboard`. Both checkout and portal return URLs are derived from the request origin, with a localhost fallback. Dashboard opens returned URLs in a new tab. No Stripe webhook function, persistent customer/subscription ID columns, or dedicated checkout-return reconciliation is present in the inspected source. Do not infer that a confirmed Stripe payment reliably activates the visible premium UI.

### Cron and Realtime

The September 9 migration enables `pg_cron` and `pg_net`, then schedules an HTTP call to auto-abort every minute. **The live job was confirmed present and active: job 1, name `auto-abort-check`, schedule `* * * * *`.** This corrects any earlier suggestion that a cron job definitely needs to be created. Inspect run history and HTTP outcomes before changing it; registration alone does not prove successful executions.

The Edge Function does one scan and exits, not `setInterval`. Minute cadence means abort detection is approximate and can occur after the exact threshold. Migration history enables realtime publication for debates, messages, and queue; live publication membership and delivery were not rechecked here.

## 8. Detailed auth, matchmaking, clocks, judging, and Elo behavior

### Authentication

`AuthProvider` holds user/session/loading and a separate `isPremium` boolean. It listens to Supabase auth changes, refreshes a session on mount, falls back to reading the current session, and tries to sign out on invalid state. A 10-second watchdog is intended to prevent an infinite auth spinner. Subscription calls are deferred out of the auth-change callback with `setTimeout`, avoiding direct asynchronous Supabase work inside that callback.

The generated client uses a preview auth-storage bridge when framed in a supported editor surface, and local storage otherwise. Do not replace that generated bridge to “fix local storage” without understanding the preview behavior.

Several protected pages redirect when `user` is absent without waiting for auth loading. `TopicSelection` also places hooks after an early auth return and sets state inside `useMemo`; these patterns merit review for auth-transition/hook-order failures. The watchdog exists, but its effectiveness is not verified, and its timer type currently causes the preview type-check error.

### Matchmaking

Current priorities are: compatible same-topic players → Quick Play plus topic player → two Quick Play players → any two queued players as fallback. The last fallback can match incompatible explicit sides or different requested topics and randomly assign sides, violating the advertised preferences. No Elo-distance boundary or expanding search radius is implemented.

Quick Play random topics come from a hardcoded ten-topic array in the Edge Function, whereas Choose Topic uses the 30-record JSON dataset. Thus the dataset is not yet the single source for all generated topics.

The queue function is invoked once on join. There is no periodic matchmaking retry loop in the inspected frontend. Queue monitoring runs every five seconds but captures `inQueue` from an effect that does not depend on it; its intended monitoring can be stale. Async unload cleanup is best effort, not reliable queue expiry. Concurrent calls can select the same pair before deletion, because pair claiming/debate creation are separate operations.

### Clocks and first-turn abort

The local display computes `stored_remaining - floor((Date.now() - turn_started_at)/1000)` for the active player and updates every second. Database clocks are written at turn completion, not continuously. `useDebateTimer` contains an unused helper that writes both clocks; do not accidentally activate it.

Matchmaking/custom creation set `started_at` but omit `turn_started_at`; the Debate page later initializes it with a browser timestamp when the debate is active. There is no actual 15-second delay branch despite a stale comment in the hook. “First clock starts immediately at match creation” is therefore not guaranteed. Clock computation uses the device time, not a server-authoritative move transaction. Passing remaining values with `|| 300` also treats a real zero as a fresh default.

The scheduled abort checks the **current player**, not only player 1. If that player has never sent a message, it compares elapsed time with `min(120 seconds, half that player's stored remaining clock)`. Once that player has moved, this first-move abort no longer applies to them. Ordinary later-turn clock expiration is handled by the browser, not this scheduled function.

### AI contract and presentation

The currently expected result shape is:

```json
{
  "winner": "Player 1 | Player 2 | No clear winner",
  "winner_id": null,
  "reasoning": "Comparative explanation",
  "criteria_assessments": {
    "player1": { "clarity": "High", "relevance": "On-topic", "coherence": "Logical", "responsiveness": "Engaged", "justification": "Well-supported", "logical_validity": "Valid" },
    "player2": { "clarity": "Medium", "relevance": "On-topic", "coherence": "Incomplete", "responsiveness": "Avoided", "justification": "Partial", "logical_validity": "Questionable" }
  },
  "detailed_analysis": {
    "player1_strengths": "...", "player1_weaknesses": "...",
    "player2_strengths": "...", "player2_weaknesses": "...", "overall_assessment": "..."
  },
  "minimum_standards_met": { "player1": true, "player2": true }
}
```

This example describes the source contract, not a guaranteed model output or a new specification. The handler strips code fences and performs `JSON.parse`; it does not request a strict response schema, validate required fields, or retry incomplete judgments. Winner UUID is actually derived from the `winner` label, ignoring any AI-supplied UUID. Unexpected winner text becomes a tie.

The result screen reads top-level reasoning. Full judgment reads the same qualitative schema and offers limited legacy `analysis`/`scores` support. It has no general normalizer for the later `summary`, username-keyed criteria/reconstruction, fallacies, tensions, and nested verdict schema previously requested.

Full judgment loads once; there is no realtime/polling refresh if judgment is still pending. It uses generic hardcoded winner/loser prose in several places and selects the first two messages per player as excerpts, rather than obtaining evidence-selected quotes from AI. Missing/wrongly shaped fields can omit criteria or fail rendering. Any no-winner judgment, including an abort, is labeled a tie in current result/full-page branches.

### Elo, statistics, and plans

The live RPC uses initial rating 1200, **K = 32**, expected score `1 / (1 + 10^((opponent - player)/400))`, and rounded deltas. Win/loss scores are 1/0; a tie scores 0.5 each. For equal 1200 ratings, a decisive result gives +16/-16 and a tie gives 0/0. The RPC also increments wins/losses/ties.

AI judging and forfeit source branches gate Elo on `source === 'ranked'`. **Accepted tie does not gate by source**, so current custom ties can still affect ratings/statistics. The displayed custom notice is an intention, not proof of universal enforcement. Elo display is a client estimate, not a stored rating-delta record.

`result_processed` prevents repeat AI processing only when read after a previous completion; it is not an atomic claim. The handler writes processed=true before calling Elo and does not handle RPC errors, so a failed Elo call can become unretryable. Concurrent judging requests can double-process. Direct tie/forfeit branches likewise lack a shared atomic outcome transaction.

Counts increment on ranked match creation, not completion. Custom creation does not increment them in its inspected branch; aborts do not roll back prior ranked counts. Win rate is `wins / total_debates`, so incomplete/aborted games influence its denominator. Daily reset uses database `CURRENT_DATE`, not an explicitly forced UTC date, and only occurs when the dashboard asks. UTC boundary behavior and all entry points need tests before calling limits accurate.

Free-plan UI allows five debates per day; premium advertises unlimited debates and an ad-free experience. The restriction is currently a dashboard-button condition, not a server-enforced queue/match limit. No ad delivery integration was identified.

Premium is represented twice: `profile.is_premium` drives main dashboard controls, while AuthProvider `isPremium` drives a separate status line. Subscription checks update the database and provider, but dashboard profile state is not refreshed by the manual status button or a profile subscription. These can disagree after a purchase or refresh.

## 9. Current UI and design system

The established visual direction is dark black/gray/white with bright monochrome primary controls. Global HSL semantic tokens live in `src/index.css`; Tailwind maps them to `background`, `foreground`, `card`, `primary`, `secondary`, `muted`, `accent`, `destructive`, border/input/ring, and sidebar roles. The existing global radius is 0.75rem (12px). Gradients, shadows, and entrance/glow animations are defined by the existing theme.

Pages use shadcn buttons, cards, dialogs, badges, inputs, radio groups, select controls, collapsibles, toasts, and Lucide icons. Existing responsive grids and constrained widths are present in source; mobile overflow and accessibility have not been freshly tested. Several feature pages still use raw green/red/yellow/blue/etc. utility colors, nested cards, and generic explanatory copy. Preserve the dominant design rather than making an unrelated redesign; improve token adherence when the requested work touches those areas.

No bespoke font was configured in the inspected global styling. Metadata remains partly template-derived: `index.html` title is `elo-dialectic-match` and description is “Lovable Generated Project.” This is recorded debt, not changed by this documentation task.

## 10. Feature inventory and verification status

| Feature | Current status |
| --- | --- |
| Email/password auth and username signup | Source-confirmed; registration schema/migration present; successful current login/signup unverified. |
| Auth restoration/watchdog | Source-confirmed; current frontend type-check fails on timer type. |
| Dashboard statistics and plan controls | Source-confirmed; consistency after purchases/results unverified and known stale-state risks exist. |
| Five-free-debates UI limit | Source-confirmed; server enforcement absent from inspected matching path. |
| Categorized topic selection | Source-confirmed; JSON parses as 30 records; hook-safety/runtime navigation not certified. |
| Quick Play and topic queues | Source-confirmed; live queue constraints confirmed; two-user completion unverified. |
| Side-aware pairing | Main branches exist; broad fallback violates strict preferences. |
| Elo-aware skill matching | Not implemented despite UI claims; stored queue Elo is unused for pairing. |
| Realtime transcript/debate updates | Source-confirmed; migration publication setup exists; reconnect/delivery unverified. |
| Turn-based clocks | Source-confirmed; no continuous persistence; timestamp initialization and authority issues remain. |
| One message per turn | Local safeguards only; missing database uniqueness/turn enforcement. |
| End/tie/forfeit actions | End/forfeit controls and all handlers are source-confirmed; tie handlers lack rendered controls, and result/idempotency/source defects remain. |
| Manual/automatic abort | Source-confirmed; live cron active; actual cron/function run success unverified. |
| Custom invitation creation/cancellation | Source-confirmed; live schema confirmed; cancellation error handling incomplete. |
| Custom join/start | Source-confirmed but known RLS/status conflict; not verified working. |
| OpenAI judgment and full page | Source-confirmed with GPT-3.5 Turbo; completeness/schema/presentation issues remain. |
| Ranked-only Elo | Implemented for AI/forfeit, not accepted custom ties; no central server guarantee. |
| Restricted profile reads | Live policies confirmed; opponent/creator visibility before joining still needs review. |
| Stripe purchase/portal/check | Source-confirmed; real price/settings, completed purchase and entitlement readback unverified. |
| Stripe webhooks / automatic entitlement reconciliation | Not present in inspected function tree. |
| Vercel SPA configuration | Source-confirmed; production deployment and deep-link behavior unverified. |
| Automated domain tests | No test script, test runner configuration, or actual test files identified. |

## 11. Known bugs, unfinished work, and technical debt

### Blocking or high-impact findings

1. **Current frontend type-check error:** `NodeJS.Timeout` in the auth hook is not resolved in the current app typing environment. Documented, not fixed here.
2. **Custom-game lifecycle mismatch:** invalidation routine writes `finished`, but live custom status constraint excludes it. Separately, a new joiner attempts UPDATE before satisfying the existing creator/joiner policy. Creation and invitation update are separate, so failures can leave an orphaned active debate.
3. **Game integrity and privilege review:** permissive debate insertion, broad participant updates, self-editable profile flags/statistics, no message-turn policy, and security-definer RPCs without caller checks. Verify effective grants before designing a focused fix.
4. **Outcome races/retries:** no atomic match claim, message-turn transaction, judgment claim, or exactly-once Elo processing. Missing RPC-error handling can hide partial failures.
5. **Premium UI synchronization:** confirmed payment may not refresh the profile-driven plan view; no webhook-backed state; first-email-customer and first-active-subscription lookup can recognize an unintended subscription product.
6. **Custom tie changes Elo:** source gate missing from accepted-tie path.
7. **Topic/side promises are not universal:** fallback bypasses requested topic/side and Elo matching is absent.

### Remaining reliability and presentation work

- Auth loading guards, conditional hook usage, stale async responses, and watchdog behavior require real session tests.
- Timer starts on page arrival rather than guaranteed creation; device-clock skew, simultaneous clients and zero fallback remain concerns.
- Realtime messages append without deduplication; refresh/reconnect can race initial fetch; full judgment does not refresh when pending.
- Aborts are mislabeled ties; manual abort write lacks complete lifecycle fields and checks its Supabase result incompletely.
- Tie-voting handlers are not connected to rendered action controls in the current Debate page.
- AI output has no strict validation; synthetic and AI result schemas differ; generic quote commentary is not actual adjudicator evidence.
- Three older Edge Functions use `error.message` on unknown catch values; matchmaking has non-null assertions and uninitialized-variable patterns. Frontend type-check configuration does not cover Deno code; a separate Edge Function check is needed.
- No tests for game rules, daily limits, Elo, subscription status, or concurrent submissions. No recorded passing test suite.
- `.env` is currently tracked, and `.gitignore` does not exclude `.env`. Its currently inspected configuration is public client configuration, but tracking environment files is unsafe for future private additions. Do not copy its values into this document or silently alter tracking in a documentation-only task.
- Generated client currently embeds public configuration instead of reading Vite env variables; setting Vercel env names alone will not rebind it.
- Dual lockfiles and legacy migration repairs need deliberate dependency/migration management, not incidental cleanup.
- No inspected debate-history dashboard, spectator mode, ad delivery, or account recovery form. These are absences, not permission to add them without a request.

## 12. Product and architectural decisions to preserve

- Keep the current React/Vite SPA, React Router, Supabase-hosted backend, and shadcn/Tailwind design unless a change is explicitly justified.
- Product is Dialectic; historical paid-plan requirement is Dialectic Premium Subscription at $15/month. Real Stripe integration superseded the earlier instant-premium MVP idea.
- Current judging source uses GPT-3.5 Turbo; do not silently switch models. Historical later prompt/schema changes were followed by a restore and are not all in the current code.
- Separate ranked and custom source. The intended rule is ranked-only Elo; document and fix exceptions rather than treating them as a new product rule.
- Any defers assignment; explicit Affirm/Negate should be honored. Current fallback inconsistency is a defect, not a reason to weaken the rule.
- Persist active clock consumption at turn end, not on every display tick. Keep first-move auto-abort one-shot in an Edge Function with an external schedule.
- Preserve result-screen and full-judgment navigation; present readable feedback, not raw JSON.
- Do not invent new tables/functions/pages that duplicate existing functionality. Current direct Supabase usage and state ownership must be considered before changing data-fetching architecture.

These summarize existing choices and historical intent. They do not authorize implementing additional features during a context-writing request.

## 13. Development setup, commands, and validation

Prerequisites: a compatible Node/Bun environment, the configured Supabase project, and separately managed hosted secrets for the external services. Vite resolves `@` to `src` and serves local development on port 8080.

Existing package scripts:

```bash
bun install                # alternatively npm install; use the chosen lockfile consistently
bun run dev                # vite development server
bun run build              # vite production bundle → dist
bun run build:dev          # development-mode bundle
bun run lint               # eslint .
bun run preview            # preview an already produced bundle
```

`package.json` has **no `test` or `typecheck` script**. There are project-reference TypeScript configurations for frontend and Vite config; the frontend includes `src`, not `supabase/functions`. A TS-only checker can use `oj typecheck -b --noEmit` (or `tsgo -b --noEmit`) where available. Verify the available tooling rather than assuming an npm script exists. Deno-specific checking/deployment must be performed separately with supported Supabase/Deno tools.

In the managed Lovable sandbox, the development server is already supervised and builds/type-checks run automatically. Do not restart it or manually run redundant builds/type-checks; inspect the latest `/tmp/observability/build-errors.log`. For behavior changes, run the relevant tests and exercise the real signed-in flow, adding focused rule tests if missing. Outside that managed environment, use the project scripts for production/lint checks and a supported TypeScript checker.

For this document, validation is source/database evidence review and document structure/path/secret checks. No application build, lint suite, or tests were manually run; the existing preview type-check failure remains outstanding. Do not describe the application as passing verification.

## 14. Environment variables and deployment requirements

Names only—never paste private values into source, chat, documentation, screenshots, or commits.

| Variable | Where it belongs / purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Frontend public Supabase endpoint; documented for Vercel, though current generated client embeds its endpoint. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend publishable/anon key, not a service-role key; currently embedded in generated client. |
| `VITE_SUPABASE_PROJECT_ID` | Public project reference used in deployment documentation. |
| `SUPABASE_URL` | Hosted Edge Function environment. |
| `SUPABASE_ANON_KEY` | Hosted auth validation in checkout function. |
| `SUPABASE_SERVICE_ROLE_KEY` | Private hosted privileged database access; never expose to the frontend or prefix with `VITE_`. |
| `OPENAI_API_KEY` | Private hosted AI judge credential. |
| `STRIPE_SECRET_KEY` | Private hosted Stripe credential; ensure price IDs and portal settings match its test/live mode. |

No Stripe publishable key is required by the currently inspected redirect-to-hosted-checkout frontend. There is no webhook secret variable in current source; introduce one only with a requested webhook implementation.

Deployment requirements:

- Vercel uses Vite, `npm run build`, and output directory `dist`; `vercel.json` rewrites routes to `/index.html` for deep links.
- Set documented public env names for the intended environments, but check generated-client binding before claiming a project switch.
- Add deployment origins to Supabase Auth site/redirect allowlists so verification/auth redirects work.
- Deploy Edge Functions to Supabase separately; Vercel SPA deployment does not deploy or configure them.
- Keep service secrets in hosted secret management; configure the Stripe Billing Portal and correct recurring price in the same mode.
- Check origin-derived checkout/portal return URLs and actual post-purchase readback.
- Recheck active cron target, function JWT/auth settings, schedule run results and Realtime publications.
- Verify production route reloads and metadata when deployment/SEO work is requested.

The existing deployment guide suggests updating a Stripe webhook, but no webhook implementation was found in this source. Treat that instruction as conditional, not as evidence of a configured endpoint. No publication or Vercel deployment was performed here.

## 15. Recent development history and previous stopping point

Supported repository/conversation milestones:

- **2025-09-09:** `36abb48`, “Fix auto-abort cron job”; migration for the one-minute scheduled call exists.
- **2025-09-22–25:** Git records later adjudicator/schema/rendering/type changes. Their commit titles do not establish their presence after restore.
- **2025-10-12:** User requested restoration to the September 9 cron-fix commit after newer changes broke the app. Git records `e78a146`, “Reverted to commit 36abb482f4c1337c30ad58c36101452853f4cad5.” Current judge resembles the earlier dual-lens contract, not the later username-keyed specification.
- **2025-10-12:** `2d6d95d`, topic system reimplementation; `d039b34`, Stripe premium subscription addition. Recorded user specified 15 per month and the premium subscription label.
- **2025-10-20:** `71c0125`, Vercel preparation; later commits addressed subscription recognition/check errors. The user reported a successful Stripe sandbox purchase that did not activate premium, followed by non-2xx subscription-check errors.
- **2025-10-21:** `8d29b45`, stale-auth infinite loading fix; `476ea88`, customer portal error handling. User reported portal non-2xx errors; prior discussion attributed them to missing Stripe portal configuration. Current external settings are unverified.
- **2026-12-05:** Git contains `df2cc2e`, “Work in progress.” The preceding chat produced a comprehensive project audit. This request asks only for persistent context; the previous stopping point was investigation/documentation, not an approved implementation backlog.

At the beginning of this documentation session, `bun.lockb`, `package.json`, `tsconfig.app.json`, and `tsconfig.json` already had working-tree changes. They were not introduced by this task and must not be bundled into a documentation commit. The latest observed preview error is the unresolved auth timer type noted above.

Important corrections to the preceding audit: a live active auto-abort cron job does exist; current matchmaking has no Elo filter; ranked-only Elo is incomplete for accepted custom ties; custom join cannot be assumed healthy; and the current schema is the older player-keyed judgment format. Earlier completion claims should be checked against actual files and runtime evidence, not repeated as verified facts.

## 16. Recommended development priorities

These are recommendations for a later approved task, not changes performed here.

1. **Restore a clean verification baseline:** resolve the auth timer typing error, check Deno functions separately, and reproduce login/session-loading behavior. Preserve valid sessions and the generated preview bridge.
2. **Repair custom join coherently:** reconcile status constraints/trigger, authorize safe invitation joining, avoid orphaned debates, preserve explicit sides, and verify both participants entering the same debate plus invitation invalidation.
3. **Secure authoritative game actions:** inspect grants/RLS/RPC exposure, then use guarded server-side actions for queue admission, turns, results, premium flags and rating changes. Add atomic/idempotent processing with tests for races and retries.
4. **Complete premium activation:** verify the actual $15/month Stripe product/price and portal mode, reproduce sandbox purchase→return→premium readback, refresh dashboard state, then consider webhook-backed reconciliation with proper signature verification if requested.
5. **Correct gameplay promises:** remove incompatible pairing fallback behavior, implement agreed skill matching if still desired, enforce limits server-side, gate all custom outcomes from Elo, and test counts/UTC reset semantics.
6. **Make clocks/abort outcomes reliable:** timestamp initialization at start, server-authoritative turn consumption, correct zero handling, inspect cron run/HTTP success, and distinguish abort from tie in UI.
7. **Choose and validate one adjudication contract:** obtain confirmation before restoring a previously reverted prompt/schema, keep GPT-3.5 Turbo unless explicitly changed, validate complete output, share normalization between views, and remove fabricated generic analysis.
8. **Add focused automated coverage and production checks:** test concrete rules, multi-client subscriptions, reconnects, deep links and responsive layouts. Address metadata, token adherence and generic documentation only in the scope of relevant requests.

## Instructions for Future AI Coding Sessions

1. Read this document, the current user request, relevant project memory, and any root/directory instructions. Treat this snapshot as context, not a substitute for current source or runtime evidence.
2. **Preserve existing architecture** unless there is a clear, stated reason to change it. Do not migrate to Next.js or add a persistent server to solve a localized issue.
3. **Inspect existing implementations before creating new ones.** Locate and read the responsible pages, hooks, Edge Functions, schema and migration history. Never edit an unseen file or assume the generated types represent deployed permissions.
4. **Avoid duplication.** Reuse auth state, existing navigation, Supabase client, UI controls, result flows and SQL routines where appropriate; do not add parallel competing versions.
5. **Follow the current design system.** Reuse shadcn controls and semantic global tokens. Maintain the existing dark direction and test touched layouts for mobile/desktop fit and accessible interactions.
6. **Avoid unnecessary dependencies.** Use the installed stack and the project's own commands. Introduce a dependency only when it materially supports the requested functionality, with a clear reason.
7. **Make no unrelated changes.** A documentation request must not fix application code, change permissions, deploy functions, publish, or clean up dependency/configuration files. Keep pre-existing work separate from the request's commit.
8. **Explain intended changes before substantial implementation.** State the user-visible outcome concisely; ask only for decisions/content that cannot be inferred safely. Do not interpret recommendations in this document as standing permission to implement them.
9. **Debug before guessing.** Check current preview build/runtime/network signals and deployed function logs when relevant. Reproduce behavior with real input and a signed-in session when required.
10. **Verify with the available build, type-check, lint and test tools.** In managed Lovable, rely on automatic build/type-check output rather than running duplicate checks; run relevant tests explicitly. Outside it, use actual package scripts and supported checkers. Check Edge Functions separately because frontend configs exclude them. Do not invent a test/typecheck script that is not in the manifest.
11. Add focused tests for changed business/game rules, asserting actual values and outcomes. Exercise the central flow end-to-end, including both users for multiplayer changes and entitlement readback for payments. Signed-out/demo rendering is not sufficient evidence.
12. **Never expose secrets or commit environment files.** Use hosted secret management; never put service-role/OpenAI/Stripe private keys in frontend code, Vite variables, documents or logs. `.env` is already tracked—do not add private values, stage it, or silently rewrite repository history. Make hygiene changes only as an authorized task.
13. For database changes, verify live constraints, policies, effective grants and caller checks; follow platform schema/role guidance before writing migrations. Use transactional, guarded operations for rules that concurrent clients must not bypass.
14. Preserve intended invariants: explicit sides honored, Any assigned later, no continuous clock persistence, one-shot externally scheduled first-move abort, ranked-only Elo, exactly-once results, readable complete judgment and synchronized premium status. Current defects must not become accidental product policy.
15. **Distinguish verified behavior from assumptions.** Report source-confirmed implementation, live configuration, observed success, known failures and untested external settings separately. Commit messages and previous assistant claims are history, not proof of correctness.
16. Update this context after material, verified changes. Record architectural rules in the appropriate project instructions and lasting product preferences in project memory, without creating conflicting sources of truth. Finish with the requested outcome and any remaining blocker; do not claim a fix, passing checks, publication or deployment without evidence.