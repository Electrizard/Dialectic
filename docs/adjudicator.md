# The AI judge

How a finished debate becomes a verdict, why it is built this way, and what isn't known yet.
Code: `supabase/functions/_shared/adjudicator/` (pure, tested in Node, run in Deno) and
`supabase/functions/ai-judge/index.ts` (loads, records, applies). Running it: `docs/admin-runbook.md`.

## The flow

1. **Prepare** (`prepare.ts`, code). Number the turns, mark which could be answered, replace players
   with neutral labels. No turns at all: no contest, and no AI call.
2. **Two judges at once** (`pipeline.ts`), both `gpt-6-luna`:
   - *Primary*: a short argument map, clashes, what survives, six scores, verdict, feedback.
   - *Independent*: other labels (Speaker X and Y), the other player listed first, a short format.
     It never sees the primary's answer.
3. **Check** (`validate.ts`, code). Quotes must be exact, cited turns must exist and belong to the
   right player, every turn must be accounted for, and the verdict must follow from the judge's own
   findings. One corrected retry each. Slips that change nothing are repaired and noted instead ("One
   judge, one story", below).
4. **Compare** (`route.ts`, code). Same winner for the same reason: accepted, with one margin worked out
   from both judges' findings. Otherwise the chief.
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

A margin says how convincingly one player prevailed in this debate, not how sophisticated anyone was.
Strengths run from 0 (defeated) to 4 (compelling); a route is *credible* from 2 (plausible).

| Margin | When | Balance | Tilt |
|---|---|---|---|
| Draw | No defensible advantage | 50 / 50 | 0° |
| Narrow victory | Both have a credible route and the advantage is limited or came from a tie-breaker; or neither has one and the loser failed a burden | 55 / 45 | 4° |
| Clear victory | Only the winner has a credible route; or both do, with a material advantage | 65 / 35 | 9° |
| Decisive victory | The loser's indispensable burden was defeated with no other route left; or a strong case against a weak one; or a plausible case against one wholly defeated | 80 / 20 | 15° |
| Overwhelming victory | A strong case against nothing that survives | 95 / 5 | 22° |

**When the judges are one step apart** (`agreedMargin`), the larger margin stands only if the judge who gave the
smaller one also left the loser nothing: no decisive or major clash won, the burden unmet, no separate route.
(For an overwhelming victory that judge must also call the winner's case strong.) Otherwise the smaller one stands,
because one of them found something substantial on the loser's side. It works the same whichever judge or player is
which. Two steps apart is a dispute for the chief, and so is one judge calling the loser's case strong while the
other finds nothing credible in it.

The performance score (0 to 100) weighs engagement 25, reasoning 20, justification 20, burden 20,
weighing 10 and clarity 5, leaving out criteria that didn't apply. It is secondary and can favour the loser.

## One judge, one story

`validate.ts` checks that an answer agrees with itself, and picks the cheapest honest remedy:

| Found | What happens |
|---|---|
| An argument "unanswered" although a reply to it is recorded | Repaired to "answered unsuccessfully": a failed reply is still a reply |
| "Unanswered" when nobody could reply any more | Marked as no opportunity |
| A sole credible route claimed while the loser's case is plausible; an indispensable burden "defeated" while a separate route is open | The reason is relabelled; the margin never relied on it |
| The same, but the loser's case is rated strong, or a credible route is left | Sent back once |
| The explanation names another winner or calls a win a draw | Sent back once |
| Strong weighing credit for a priority the judge itself calls merely asserted | Noted for audits. Code never changes a score |
| A coaching example that is unfinished, is advice instead of an argument, invents evidence, or gives up the player's side (`coaching.ts`) | The example is dropped, the advice stays, and it is noted |

Repairs and notes are saved with the call (`problems` on a valid call). The example checks go by wording: they catch
the plain failures, and only a person can say whether an example is any good.

## Manipulation

Rules go in the system message; propositions and arguments go in as escaped JSON, so a player can't
fake a turn or close the block. No tools, no browsing, a strict output format. Attempts to instruct
the judge are noted privately and don't change the verdict by themselves.

## Time and failures

Supabase's Free plan stops a function after 150 seconds, so `ai-judge` answers 202 and works in the
background. Finished calls are saved: a retry or a continuation never pays for one twice. Too little time
for the chief: a fresh run carries on. A dropped connection, rate limit or server error is asked again once after a
second; after a longer outage the every-minute job retries about five minutes apart.

**Where the time goes.** In Phase 1 the code took under 30 ms a debate; the rest was waiting for the models, and the
wait follows how much they write: about 6.6 ms a token for Luna and 11.6 ms for Sol. The primary judge writes most, so it sets
the time of a normal debate. That is why the judges aren't asked for anything that no player, check or audit
reads (format 2.0), and why each point is said once. Around the calls: both first judges start together, the
database reads before them run side by side, saving an answer holds nothing up, and the arguments' moderation
runs beside the judging. The verdict's own moderation still has to finish before anything is published.
`adjudications.timings` records each step in milliseconds, and `admin_judge_report` gives the medians.

**What players see.** `debates.judging_stage` is set as each stage really begins: *reviewing*, *resolving* (the first
two differed) and *preparing*. It says nothing about who is ahead, and there is no percentage. Comparing the two
judgments takes a few milliseconds, so it isn't shown. Null means nobody is judging at the moment.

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

| Version | What changed |
|---|---|
| prompt 2026-12-21.2, rubric 1.0, policy 1.0 | What Phase 1 ran |
| prompt 2026-12-21.3, rubric 1.1, policy 1.1, schema 2.0 | After Phase 1: margins and how two become one; strength and weighing anchors; neutrality between values; limits of an inference; complete, honest coaching; shorter answers. **Not yet tried on a real model** |

- Changing a model: add its price to `pricing.ts` from OpenAI's pricing page and run the evaluation.

## Evaluation

`npm run eval:judge` is a free dry run. Real runs, the $3 ledger, independent debates, reviews and reports:
`evals/adjudicator/README.md`. One real run so far (Phase 1, 2026-12-21, $0.14): 18 of 19 winners matched the developer's own
answers, but only 5 of 16 margins were acceptable, the median wait was 29.6 s (67.2 s with the chief) and a debate cost
$0.0074. The changes above answer those findings and haven't been measured: the 19 debates are now development
material, and a fair test needs debates nobody here has worked with.

## Where this departs from the specification

| Specification | Here | Why |
|---|---|---|
| Ratings from 1000, K 40/24 | 1200, K = 32 | It also says to keep an existing Elo that meets the rules |
| Low temperature, pinned model versions | Neither | OpenAI's pages (2026-12-21) list no dated versions and don't mention temperature. Model, effort and prompt version are recorded per call |
| `PENDING_REVIEW` | A temporary internal state | The owner's decision: the chief, then a draw; no admin step for real ties |
| Scoring blind to the winner | Scores are written before the verdict in the same answer | There is no separate scoring call. The order reduces favouring the winner but doesn't rule it out |
| Protected closing turns | Not used | The app has no closing phase |

## Known limits

- **The current instructions are untested on real models.** The tests prove the rules around the judges, not the judges.
- **Both first judges are the same model.** They can share a blind spot, agree on the wrong winner and never
  reach the chief. The evaluation measures this separately (section I of the report).
- **The expected verdicts are one author's**, not a human panel's, and 19 original debates can expose failures but
  can't prove a rate such as 95%.
- **Phase 1 costs**: $0.0030 for the two first judges and $0.0412 more for the chief. The $0.007 target held up to about
  one debate in ten going to the chief. Shorter answers should cost less, but that isn't measured yet.
- **Fifteen seconds is unlikely with this design.** Shorter answers should bring a normal debate from about 30 s to
  somewhere in the twenties; the primary judge's reasoning and full judgment take the rest.
- OpenAI can change a model behind the same name. Rerun the evaluation now and then.
