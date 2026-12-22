# Deployment plan: legal compliance and the AI judge

Prepared 2026-12-22. **Nothing here has been run.** Each step marked **[OK]** needs the owner's go-ahead at that moment.
It ships as one release: `adjudication-engine` already contains all of `legal-compliance`, and merges into `main`
without conflicts (checked 2026-12-22).

## What goes live

| Part | Change |
|---|---|
| Database | 6 migrations, in order: `20261220000000`, `20261220000100`, `20261221000000`, `20261221000100`, `20261221000200`, `20261221000300` |
| Edge Functions | 6 updated (`ai-judge`, `auto-abort-check`, `check-subscription`, `create-checkout`, `customer-portal`, `stripe-webhook`) and 2 new (`delete-account`, `admin-account`) |
| Function secrets | New: `CRON_SECRET`, `ALLOWED_ORIGINS`. `JUDGE_MODE` stays unset (one judge) |
| Cron | The live `auto-abort-check` job gets the `x-cron-secret` header. The migrations add two jobs of their own |
| Site | Merging to `main` deploys it through Vercel, and publishes `/terms` and `/privacy` |
| Stripe (sandbox) | Webhook events `charge.succeeded` and `charge.dispute.created`; portal and receipt settings |

## Why the order matters

- **The database goes first.** The new site and functions call database functions that don't exist live yet.
- **From the migrations until the new site is up, nobody can start a debate or buy Premium.** The database then requires
  accepted terms, and only the new site can ask for them. Debates already under way can be finished. So do steps 3 to 6 in one sitting.
- **The cron header goes in before the new function.** Today's function ignores the header; the new one refuses calls without it.
  The other way round, clocks and judging retries would stop.

## Before the day

Blocking:

1. **Owner: the documents.** Only the effective date is left to fill in. The lawyer's review should come before publication; the
   questions are in the internal notes. For now (owner's choice, 2026-12-22) they name only "Dialectic" and give no email
   address: players reach us through **Report** in a debate, so reports must be read daily.
2. **Assistant: the final versions**, once 1 is done. Replace `draft-2026-12-20` in both documents and `LEGAL_VERSIONS`; add a
   migration with the final `legal_documents` rows, effective no later than the release; update `src/lib/legal.test.ts`, which
   compares with the first migration.
3. **Owner: look at the new screens** locally, on desktop and phone: sign-up, acceptance, account, report and block, waiting,
   result, judgment. The compliance screens have never been checked in a browser.
4. **Owner: OpenAI.** Confirm that the project behind the live `OPENAI_API_KEY` can use `gpt-6-luna`, has credit and a monthly limit.
   That key dates from July 2025 and may not be the one used for the evaluations. Data controls: no logging for all projects, no
   sharing for training.
5. ~~**Rehearse**~~ Done 2026-12-22 on a private copy of the live database: the live structure matches the repository, the six
   migrations took about 2 seconds, every account, rating, debate, argument and billing record came through identical, all
   accounts could accept the documents and queue, and the database tests passed on the copy. Rehearse again if a migration changes.
6. **Assistant: every check on the exact commit** to be released: unit, database, integration in both judge modes, type checks,
   lint, build, `eval:judge:validate`. The panel's integration tests haven't run since the last judge changes.

Not blocking this release, but blocking a public launch: Stripe live mode, our own email sender, CyberTipline registration, and naming the
legal operator (a company or a person) with a support email, address, phone number and copyright contact in the documents.

## On the day

Stop at the first check that fails.

| # | Step | Check before going on |
|---|---|---|
| 1 | Back up roles, schema and data to `Desktop\Dialectic\backups\<date>-before-release\` (`npx supabase db dump --remote`, three times, **one after the other**, since they share a temporary login: `--role-only`, plain, `--data-only --use-copy`) | Three files, none empty |
| 2a | **[OK]** Set the secrets: `CRON_SECRET` (long and random, never in chat or git) and `ALLOWED_ORIGINS=https://dialectic-delta.vercel.app` | `npx supabase secrets list` shows both names |
| 2b | **[OK]** Add the `x-cron-secret` header to the live job (SQL in the runbook), same name and schedule | One job of that name; its latest calls still return 200 |
| 3 | No debate is active, being judged or waiting in the queue. `npx supabase db push --remote --dry-run` lists exactly the expected migrations. **[OK]** Then push without `--dry-run` | `migration list` matches; `cron.job` holds the two old jobs plus `finalize-account-deletions` and `forget-old-adjudication-text`; profile and debate counts unchanged |
| 4 | **[OK]** Deploy the 8 functions by name, from the release commit | The next cron calls return 200; a call to `auto-abort-check` without the header returns 401; `ai-judge` answers GET with 405 |
| 5 | **[OK]** Merge `adjudication-engine` into `main` and push | Vercel's build succeeds; `/terms` and `/privacy` show no "Draft" notice |
| 6 | Sign in on the live site with a test account and accept the documents | The dashboard opens and a debate can be started: the pause is over |
| 7 | **[OK]** Turn on the age check for Mississippi and Tennessee, as the documents say. First the same random secret as Vercel's `REGION_TOKEN_SECRET` (then redeploy the site) and in `private.app_settings`; last, `insert into public.age_check_states values ('MS'), ('TN');` | A test account elsewhere can still start a debate and saw no question. From then on **every** player needs `/api/region` to work |
| 8 | **Owner: Stripe sandbox.** Add the two events; cancel at the end of the period; retries, then cancel; receipts on | A test purchase and cancellation work, and the events show 200 |

Never use `supabase config push`.

## Trying it live

With two test accounts, in a **private** debate, so no rating moves:

1. Finish a short debate. A verdict appears, normally within a minute.
2. `select status, route, last_error from public.adjudications order by started_at desc limit 1;` gives `final`, `single`, no error.
3. `select public.admin_judge_report(1);` shows a cost of roughly $0.003.
4. Report and block from the result page; the report shows in `public.reports`.
5. Close one test account on the account page. The other player still sees the debate.

Then for the first day, look at `adjudications.last_error`, no contests, `billing_alerts` and the cron calls' status codes.

## If something goes wrong

| Problem | What to do |
|---|---|
| A migration fails | Stop. Earlier ones stay applied. Correct the failing one and push again; the old site can't start new debates meanwhile |
| Cron calls return 401 | The header and `CRON_SECRET` differ. Set both again |
| Verdicts fail | Read `last_error`. A debate gets five tries, about five minutes apart, then a no contest with no rating change. Fix the key, credit or limit. The old judge is no fallback: its model no longer exists |
| A billing function fails | Redeploy that one from the previous `main` (`4fcbdd8`). That also drops its consent and closure checks, so fix it soon |
| Players are told their location can't be checked | The two secrets differ or `/api/region` fails. `delete from public.age_check_states;` lets everyone play again; put it right the same day, since the documents promise the check |
| The site is broken | Vercel can restore the previous build at once, but that build can't ask for acceptance: only players who already accepted could start debates. Prefer a quick fix |
| Data is damaged | Restoring the backup is the last resort, and the owner's decision: everything since is lost |

There is no automatic way back for the database, which is why the rehearsal and the backup matter.
