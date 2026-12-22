# The AI judge

How a finished debate becomes a verdict, why it is built this way, and what isn't known yet.
Code: `supabase/functions/_shared/adjudicator/` (pure, tested in Node, run in Deno) and
`supabase/functions/ai-judge/index.ts` (loads, records, applies). Running it: `docs/admin-runbook.md`.

## The flow

1. **Prepare** (`prepare.ts`, code). Number the turns, mark which could be answered, replace players
   with neutral labels. No turns at all: no contest, and no AI call.
2. **Two judges at once** (`pipeline.ts`), both `gpt-6-luna`:
   - *Primary*: argument map, clashes, burdens, what survives, six scores, verdict, feedback.
   - *Independent*: other labels (Speaker X and Y), the other player listed first, a short format.
     It never sees the primary's answer.
3. **Check** (`validate.ts`, code). Quotes must be exact, cited turns must exist and belong to the
   right player, every turn must be accounted for, and the verdict must follow from the judge's own
   findings. One corrected retry each.
4. **Compare** (`route.ts`, code). Same winner for the same reason: accepted, with the smaller of two
   neighbouring margins. Otherwise the chief.
5. **The chief** (`gpt-6.2-sol`), only for a real dispute. It gets the debate, the open questions and
   an argument map, but not who either judge picked. Its complete judgment replaces the primary's, so
   scores and feedback always match the verdict. No justified winner: a **rated draw**.
6. **Publish** (`score.ts`, `publish.ts`, code). Margin, balance, performance score, moderation, then
   `apply_debate_result`, which records the result and changes ratings exactly once.

**The chief is called for:** opposite winners; a win against a draw; a different decisive reason; margins
two or more steps apart; an outcome that hangs on a fact nobody can check; an answer still invalid
after its retry; an attempt to instruct the judge by the player who came out ahead; or doubt whether
there is enough to judge. Narrow wins and agreed draws are not reasons. The rate is measured and
must never be tuned down to save money.

**No contest** is only for too little argument, or five failed attempts. A technical failure is never a draw.

## What code decides, not the AI

Margins (`marginOf`), the balance, the performance score, who the winner's account is, and ratings
(start 1200, K = 32, unchanged). The AI returns findings under neutral labels.

| Margin | Balance | Tilt |
|---|---|---|
| Draw | 50 / 50 | 0° |
| Narrow victory | 55 / 45 | 4° |
| Clear victory | 65 / 35 | 9° |
| Decisive victory | 80 / 20 | 15° |
| Overwhelming victory | 95 / 5 | 22° |

The performance score (0 to 100) weighs engagement 25, reasoning 20, justification 20, burden 20,
weighing 10 and clarity 5, leaving out criteria that didn't apply. It is secondary and can favour the loser.

## Manipulation

Rules go in the system message; propositions and arguments go in as escaped JSON, so a player can't
fake a turn or close the block. No tools, no browsing, a strict output format. Attempts to instruct
the judge are noted privately and don't change the verdict by themselves.

## Time and failures

Supabase's Free plan stops a function after 150 seconds, so `ai-judge` answers 202 and works in the
background. Finished calls are saved: a retry or a continuation never pays for one twice. Too little time
for the chief: a fresh run carries on. After an outage the every-minute job retries about five minutes apart.

**Late verdicts don't hold players up.** They can start and finish other debates meanwhile. Each change is
worked out from both ratings at the moment the verdict is recorded, one debate at a time, and saved on that
debate. `tests/integration/judge.test.ts` covers a late verdict overtaken by another debate, simultaneous
requests, repeats and a backlog. (Testing this found a deadlock when several verdicts for the same player were
recorded at once, fixed in `20261221000100_rating_lock.sql`.) Two things follow: rated debates count in the
order their verdicts arrive, and the history page's rating line, drawn in the order debates ended, can show an
in-between rating that never quite existed. The changes and today's rating are always right.

## Records

`adjudications` (one per debate) and `adjudication_calls` (one per request: model, tokens, cost, time,
problems) are readable by the server only. Their text is deleted after 90 days, and at once when an
argument or proposition is redacted. Players receive `debates.ai_judgment` (`PublicJudgment` in
`types.ts`, schema 1.0). Verdicts saved in the older format still display as they did.

## Changing it

- Models, effort and output limits are function secrets: `JUDGE_PRIMARY_MODEL`, `JUDGE_PRIMARY_EFFORT`,
  `JUDGE_PRIMARY_MAX_TOKENS`, and the same for `INDEPENDENT` and `CHIEF`. They apply to every player: Free
  and Premium are judged the same way.
- Changing prompts, schemas, readings or routing: bump `VERSIONS` in `config.ts` and run the evaluation.
- Changing a model: add its price to `pricing.ts` from OpenAI's pricing page and run the evaluation.

## Evaluation

`npm run eval:judge` is a free dry run. Real runs, the $3 ledger, independent debates, reviews and reports:
`evals/adjudicator/README.md`. **No real evaluation has been run yet.**

## Where this departs from the specification

| Specification | Here | Why |
|---|---|---|
| Ratings from 1000, K 40/24 | 1200, K = 32 | It also says to keep an existing Elo that meets the rules |
| Low temperature, pinned model versions | Neither | OpenAI's pages (2026-12-21) list no dated versions and don't mention temperature. Model, effort and prompt version are recorded per call |
| `PENDING_REVIEW` | A temporary internal state | The owner's decision: the chief, then a draw; no admin step for real ties |
| Scoring blind to the winner | Scores are written before the verdict in the same answer | There is no separate scoring call. The order reduces favouring the winner but doesn't rule it out |
| Protected closing turns | Not used | The app has no closing phase |

## Known limits

- **Quality is unmeasured.** The tests prove the rules around the judges, not the judges.
- **Both first judges are the same model.** They can share a blind spot, agree on the wrong winner and never
  reach the chief. The evaluation measures this separately (section I of the report).
- **The expected verdicts are one author's**, not a human panel's, and 19 original debates can expose failures but
  can't prove a rate such as 95%.
- **Costs are estimates** until measured: about $0.006 for the two first judges and $0.08 for the chief,
  so about $0.012 a debate if 7.5% reach the chief. The target was $0.007.
- OpenAI can change a model behind the same name. Rerun the evaluation now and then.
