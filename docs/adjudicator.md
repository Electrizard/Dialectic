# The AI judge

How a finished debate becomes a verdict, why it is built this way, and what isn't known yet.
Code: `supabase/functions/_shared/adjudicator/` (pure, tested in Node, run in Deno) and
`supabase/functions/ai-judge/index.ts` (loads, records, applies). Running it: `docs/admin-runbook.md`.

## The flow

One judge decides each debate. The owner chose this on 2026-12-21 after the independent benchmark ("Evaluation", below):
one `gpt-6-luna` did as well as the earlier panel of three on those debates, for about a third of the cost.

1. **Prepare** (`prepare.ts`, code). Number the turns, mark which could be answered and which each player never had a chance to answer, replace players
   with neutral labels. No turns at all: no contest, and no AI call.
2. **One judge** (`pipeline.ts`), `gpt-6-luna` at medium effort: a short argument map, clashes, what survives,
   six scores, verdict, feedback.
3. **Check** (`validate.ts`, code). Quotes must be exact, cited turns must exist and belong to the
   right player, every turn must be accounted for, and the verdict must follow from the judge's own
   findings. One corrected retry. Slips that change nothing are repaired and noted instead ("One
   judge, one story", below). Still unusable: the run fails and is tried again later with a fresh pair of answers.
4. **Publish** (`score.ts`, `publish.ts`, code). Margin, balance, performance score, moderation, then
   `apply_debate_result`, which records the result and changes ratings exactly once. No justified winner: a **rated draw**.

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
| Decisive victory | The loser's indispensable burden was defeated (by the analysis of their case, not only the verdict's word) with no other route left; or a strong case against a weak one; or a plausible case against one wholly defeated | 80 / 20 | 15° |
| Overwhelming victory | A strong case against nothing that survives | 95 / 5 | 22° |

**In a panel, when the judges are one step apart** (`agreedMargin`), the larger margin stands only if the judge who gave the
smaller one also left the loser nothing: no decisive or major clash won, the burden unmet, no separate route.
(For an overwhelming victory that judge must also call the winner's case strong.) Otherwise the smaller one stands,
because one of them found something substantial on the loser's side. It works the same whichever judge or player is
which. Two steps apart is a dispute for the chief, and so is one judge calling the loser's case strong while the
other finds nothing credible in it.

The performance score (0 to 100) weighs engagement 25, reasoning 20, justification 20, burden 20,
weighing 10 and clarity 5, leaving out criteria that didn't apply. It is secondary and can favour the loser.

## The panel (off by default)

The earlier design is kept, tested, and switched on with the function secret `JUDGE_MODE=panel`. Anything else, or
nothing, means one judge.

- **Two judges at once**, both `gpt-6-luna`. The *primary* is exactly the single judge above. The *independent* has other
  labels (Speaker X and Y), the other player listed first and a short format, and never sees the primary's answer.
- **Compare** (`route.ts`, code). Same winner for the same reason: accepted, with one margin worked out from both judges'
  findings. Otherwise the chief.
- **The chief** (`gpt-6.2-sol`), only for a real dispute. It gets the debate, the open questions and an argument map, but not
  who either judge picked. Its complete judgment replaces the primary's. No justified winner: a rated draw.

**The chief is called for:** opposite winners; a win against a draw; a different decisive reason; margins
two or more steps apart; an outcome that hangs on a fact nobody can check; an answer still invalid
after its retry; an attempt to instruct the judge by the player who came out ahead; or doubt whether
there is enough to judge. Narrow wins and agreed draws are not reasons. In a panel, the rate is measured and
must never be tuned down to save money. A single judge records the same findings with its answer, but they send nothing on.

Saved answers can be used in either mode, so changing the setting mid-debate never pays twice.

## One judge, one story

`validate.ts` checks that an answer agrees with itself, and picks the cheapest honest remedy:

| Found | What happens |
|---|---|
| An argument "unanswered" although a reply to it is recorded | Repaired to "answered unsuccessfully": a failed reply is still a reply |
| "Unanswered" or badly answered when nobody could reply any more; "no opportunity" when somebody could | Put right from the turn order. The argument's strength is left alone |
| A sole credible route claimed while the loser's case is plausible; an indispensable burden "defeated" while a separate route is open | The reason is relabelled; the margin never relied on it |
| A burden the verdict calls "defeated" although the analysis of the loser's case says it was only never met | Counts as unmet: narrow if neither side had a credible case, clear or more if the winner did |
| The same as two rows up, but the loser's case is rated strong, or a credible route is left | Sent back once |
| The explanation names another winner or calls a win a draw | Sent back once |
| Strong weighing credit for a priority the judge itself calls merely asserted | Noted for audits. Code never changes a score |
| A coaching example that is unfinished, is advice instead of an argument, invents evidence, gives up the player's side, states an amount nobody mentioned, or only repeats what the player had already sent (`coaching.ts`) | The example is dropped, the advice stays, and it is noted |
| An omission or a piece of advice about an argument the player had no turn left to answer | Removed by code. The judge is asked once to look again only if nothing fair is left: a low engagement score with no other omission, or no other advice. Its first answer stays usable |
| The same advice or the same example twice | The second is dropped |
| An example the judge itself says states an unsettled fact as settled | The example is dropped, the advice stays |
| A player called "he" or "she" (`pronouns.ts`) | Made neutral by code; asked once more only if swapping words can't fix it. People inside the debate keep the pronouns the players used |

Repairs and notes are saved with the call (`problems` on a valid call). The example checks go by wording: they catch
the plain failures, and only a person can say whether an example is any good.

## Fairness rules

- **The last turn.** What it says counts on its merits and can decide the debate; that nobody replied to it counts for nothing.
  The judge lists each argument with its turn, marks the ones nobody could reply to, and names by ID the arguments a player left
  unmet, before scoring them. Code compares those IDs with the turn order, so it needs no word matching. It can't see blame that is
  written into a sentence without an ID: the prompt forbids that, and only reading the judgments shows how well it is followed.
  Known limit: on 10 hard debates judged on 2026-12-22, 4 still had such a sentence, mostly in a score comment, and 2 needed the second look.
- **Reading a motion.** The reading comes from the motion's own words, before any turn. The form of the claim (possible, universal,
  general, sufficient, recommended, a choice between two) sets the burden, a narrower meaning must be argued for by whoever relies on
  it, and in a choice between two neither is the default. This is instructions only: code can't tell whether a reading is right.
  The 30 ranked propositions have prepared readings, so this matters for private debates.

## Manipulation

Rules go in the system message; propositions and arguments go in as escaped JSON, so a player can't
fake a turn or close the block. No tools, no browsing, a strict output format. Attempts to instruct
the judge are noted privately and don't change the verdict by themselves.

## Time and failures

Supabase's Free plan stops a function after 150 seconds, so `ai-judge` answers 202 and works in the
background. Finished calls are saved: a retry or a continuation never pays for one twice. Too little time
for a correction, or for a panel's chief: a fresh run carries on. A dropped connection, rate limit or server error is asked again once after a
second; after a longer outage the every-minute job retries about five minutes apart.

**Where the time goes.** In Phase 1 the code took under 30 ms a debate; the rest was waiting for the models, and the
wait follows how much they write: about 6.6 ms a token for Luna and 11.6 ms for Sol. The judge's full answer sets
the time of a debate; a panel's second judge finishes sooner. That is why the judges aren't asked for anything that no player, check or audit
reads (format 2.0), and why each point is said once. Around the calls: a panel's first judges start together, the
database reads before them run side by side, saving an answer holds nothing up, and the arguments' moderation
runs beside the judging. The verdict's own moderation still has to finish before anything is published.
`adjudications.timings` records each step in milliseconds, and `admin_judge_report` gives the medians.

**What players see.** `debates.judging_stage` is set as each stage really begins: *reviewing*, *resolving* (only a
panel: the first two differed) and *preparing*. It says nothing about who is ahead, and there is no percentage. Null means nobody is judging at the moment.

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
`types.ts`, schema 1.0). `adjudication.review_status` is `single`, or `agreement` or `reviewed` for a panel's verdict.
Verdicts by a panel, and those saved in the older format, still display as they did.

`adjudications.route` says the same for audits. `admin_judge_report` counts every verdict in cost, time and draw rate, gives
cost by route (`cost_usd_by_route`), and works out disagreement and escalation from panels only: null when there were none.

## Changing it

- Who judges: `JUDGE_MODE` (`single`, the default, or `panel`). It applies to every player.
- Models, effort and output limits are function secrets: `JUDGE_PRIMARY_MODEL`, `JUDGE_PRIMARY_EFFORT`,
  `JUDGE_PRIMARY_MAX_TOKENS`, and the same for `INDEPENDENT` and `CHIEF` (panel only). They apply to every player: Free
  and Premium are judged the same way.
- Changing prompts, schemas, readings or routing: bump `VERSIONS` in `config.ts` and run the evaluation.

| Version | What changed |
|---|---|
| prompt 2026-12-21.2, rubric 1.0, policy 1.0 | What Phase 1 ran |
| prompt 2026-12-21.3, rubric 1.1, policy 1.1, schema 2.0 | After Phase 1: margins and how two become one; strength and weighing anchors; neutrality between values; limits of an inference; complete, honest coaching; shorter answers. What the independent benchmark ran |
| policy 1.2 | One judge by default. Prompts, rubric, schema, margins, model and effort unchanged |
| prompt 2026-12-21.4 | Fairness on the last turn, reading motions by their form, coaching that repairs the named weakness, neutral references to players. Rubric, margins, schema, model and effort unchanged. First real run: the regression comparison of 2026-12-21 (`roadmap.md`) |
| prompt 2026-12-22.2, schema 2.2 (22.1 and 2.1 for one small run) | Omissions and advice name the argument they are about, so code can check that it could be answered; "no opportunity to answer" is a status the judge gives; coaching names unsettled facts before the example. Rubric, margins, model and effort unchanged |
| policy 1.3 | A burden counts as defeated only when the analysis of the loser's case says so, not on the verdict's word alone. Prompts, rubric, schema, winners and ratings unchanged |

- Changing a model: add its price to `pricing.ts` from OpenAI's pricing page and run the evaluation.

## Evaluation

`npm run eval:judge` is a free dry run. Real runs, the $3 ledger, independent debates, reviews and reports:
`evals/adjudicator/README.md`. Two real runs, both with the panel:

- **Phase 1** (2026-12-21, $0.14), the developer's 19 debates: 18 winners matched, but only 5 of 16 margins were acceptable.
  It led to prompt .3 and policy 1.1.
- **The independent benchmark** (`REAL-3bf3c3`, 2026-12-21, $0.36), 60 debates written by the owner's side and seen by no judge before:

| | Winner matches | Winner and acceptable margin | Average cost | Middle time |
|---|---|---|---|---|
| Panel, as it ran | 53 of 60 | 38 of 60 | $0.0059 | 28 s (58 s with Sol) |
| Its primary judge alone | 54 of 60 | 39 of 60 | $0.0021 | 28 s |

The second row is worked out from the primary judge's answers in that same run, not from a run of its own. Putting those saved
answers through today's single-judge code gives the same 60 winners and margins. One debate's difference is no difference: the figures
say that the panel didn't earn its cost here, not that one judge is better. The author's answers are one person's.

## Where this departs from the specification

| Specification | Here | Why |
|---|---|---|
| Ratings from 1000, K 40/24 | 1200, K = 32 | It also says to keep an existing Elo that meets the rules |
| Low temperature, pinned model versions | Neither | OpenAI's pages (2026-12-21) list no dated versions and don't mention temperature. Model, effort and prompt version are recorded per call |
| `PENDING_REVIEW` | A temporary internal state | The owner's decision: no justified winner is a draw; no admin step for real ties |
| Scoring blind to the winner | Scores are written before the verdict in the same answer | There is no separate scoring call. The order reduces favouring the winner but doesn't rule it out |
| Protected closing turns | Not used | The app has no closing phase |

## Known limits

- **Nobody checks the judge's verdict.** Code catches a malformed, misquoting or self-contradicting answer, not a well-argued
  wrong one. The panel caught few such mistakes in the benchmark (both Lunas shared 6 of its 7 misses), but its safety net for a
  rare, serious one is gone. The staged-failure test that shows it was only ever run with scripted answers.
- **Some doubts no longer lead anywhere.** An outcome resting on an uncheckable fact, a winner who tried to instruct the judge,
  or doubt whether there is enough to judge used to bring in the chief. They are still recorded in the saved answer.
- **Prompt .4 has only been compared on debates picked for earlier faults** (`roadmap.md`): it still blames players for the last turn at times, and its wording check misses most such cases. It was written after reading the 60 independent debates' results, so for this prompt they
  are no longer unseen: running them again can show whether these faults became rarer, not how good the judge is on new debates.
- **Close debates and draws are the weak spot**: in all 6 misses the judge gave a narrow win. The author had 3 of
  them as draws (5 of 8 draws were found), 2 as narrow wins for the other player and 1 as a clear one.
- **Margins** matched less well than winners. Some of the misses are differences of definition with the author.
- **Reasoning and coaching haven't been reviewed by a person.**
- **The reference answers are one author's**, not a human panel's, and 60 debates can't prove a rate such as 95%.
- **Fifteen seconds is out of reach with this answer**: the middle debate took 28 s, the slowest 50 s.
- OpenAI can change a model behind the same name. Rerun the evaluation now and then.
