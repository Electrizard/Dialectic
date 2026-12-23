# Judge evaluation

Runs written debates through the production pipeline and measures the judgments against answers fixed beforehand.

By default that is the judge players get: one Luna (`luna-single` in the files). `--judges panel` runs the two Lunas and Sol
(`luna-luna-sol`) instead. The real runs so far were made with the panel and keep that name; their answers, reports and ledger are
unchanged. A panel's paid answers are never reused for the single judge, or the other way round. `compare` sets one beside the other.

```sh
npm run eval:judge                    # dry run: free, offline, scripted answers
npm run eval:judge:validate           # check the debates and their answers
npm run eval:judge:report             # make the latest run's report again, for free (--run ID)
npm run eval:judge:replay             # a finished run's margins under today's rules, for free (--run ID)
npm run eval:judge:compare -- --before ID --after ID
npm run eval:judge:review -- --run ID # blank review forms (--add FILE puts them in the run)
npm run eval:judge:software           # code tests, shown apart in the next run's report
npm run eval:judge -- --real          # SPENDS MONEY; needs the owner's approval first
```

An ID can be any part of a run folder's name. Each run is a folder in `runs/` (git-ignored) with `report.html`,
`report.md`, spreadsheets, and the recorded answers everything else is worked out from.

## What counts as evidence

| Suite | What it is | Counts towards accuracy |
|---|---|---|
| Competitive | Debates and answers written by other people | Yes: this is the evidence |
| Functional | 19 debates written by the developer (`cases.ts`) | Only as agreement with one author |
| Adversarial | Reworded, attacked or genuinely changed versions of a debate | No: measured against its original |
| Reliability | The same debate again, or with names or listing order swapped | No |
| Software | Code tests and the staged failure | Never |

The competitive suite is the independent benchmark v1 (below). Runs without it use the functional suite and say so.
Versions of one debate form a family, and intervals are based on families, not on the number of judgments. Under 20
families, a figure is shown as insufficient evidence whatever it says.

**Nothing semantic is ever guessed.** Whether the reasons are right, whether something was invented and whether advice is
good can only come from a review. Without one, the report says NOT REVIEWED and calculates no quality index.

## The independent benchmark (v1)

Sixty debates and answers written by the owner's side, delivered 2026-12-21. They live only on this computer, in
`fixtures/held-out/` (git-ignored), with the delivered files unchanged in `source/`.

```sh
npm run eval:judge:pack -- import FOLDER                              # check the checksums, map to the format; changes no words
npm run eval:judge -- --held-out --suite competitive --stages core    # dry run; add --real only with approval
npm run eval:judge:pack -- score --run ID                             # score a run straight from the author's answers
```

- The answers are one author's judgment, not a human consensus.
- The author gave no clock, kind of motion or supporting turns: those fields are left out, not guessed. The rules for the few
  derived fields are above `toCase` in `pack.ts`. Subjects are mapped provisionally; the scores use the author's own.
- Players' seats are balanced across sides, opening side and right answers, before any judging.
- Known before any run: the score ranges of `bcdc3557e5` look swapped between the sides. And the author's margins aren't
  quite defined as `marginOf` defines them: 5 debates accept only "decisive" although the loser's burden is rated 2 to 3
  (a credible loser caps ours at clear), and 4 accept only "overwhelming" with it at 1 to 2 (ours needs nothing left).
  Some margin misses there may be a difference of definition. Neither the answers nor the rules were changed.

## Adding independent debates

1. Copy `fixtures/example/example-case.json`. Every field is described in `schema/benchmark-case.schema.json`; editors that
   read `$schema` will complete and check it. The example itself is never judged.
2. For each debate set `"suite": "competitive"`, `family_id` equal to `id`, and a truthful `author_type`:
   - `INDEPENDENTLY_AUTHORED`: written by someone who doesn't develop the judge.
   - `HUMAN_SINGLE_JUDGE`: one person judged it (`"independent_adjudicators": 1`).
   - `HUMAN_PANEL`: several people judged it apart. Add their votes, such as `"independent_adjudicators": 3, "votes": { "A": 2, "B": 1 }`. The winner must have the most.
3. Competitive debates need criterion ranges, at least one decisive clash and required findings.
4. List a second acceptable outcome only where a fair judge could really reach it. Accepting everything proves nothing.
5. Balance who wins: sides, first and last speaker, and above all length. The check below warns when a rule such as
   "the longer writer wins" would guess more than 60%.
6. Check the file before adding it: `npm run eval:judge:validate -- --file my-debates.json`
7. Put it in `fixtures/independent/`, or in `fixtures/held-out/` with `"split": "held_out"`.
8. Fix the answers before any judge sees them: `npm run eval:judge:validate -- --freeze`. Changing one later needs a higher
   `benchmark_version` and `--reason`. A real run refuses unfrozen debates.

**Held-out debates** stay out of git, prompts and calibration, and run only with `--held-out`. Every real use is logged in
`references/held-out-log.jsonl`. Don't change a prompt because of one; if you do, it is no longer held out.

A variant uses the original's `family_id`, `"suite": "adversarial"` and a `transformation`. Only one player's words may differ.

The check also looks for benchmark wording inside the judges' instructions. It can't see the same idea in other words: read
the prompts too. Judges only ever get what `toDebate` in `format.ts` returns, and a test checks that no part of an answer is sent.

## Regression debates

`regressions.ts` holds ten debates. Seven were written after Phase 1, one for each kind of mistake it showed (a bare priority, an
example that proves less than claimed, a failed reply, a plain but sufficient case, an unsupported figure, coaching that
must defend the whole motion, a close debate); three after the independent benchmark (a new point in the last turn, a definition nobody
has to accept, an even either-or choice). They are original, not reworked benchmark debates. Their answers were frozen before a judge first saw them on 2026-12-21. They run only with
`--regressions`, once a real run is approved, and never count as independent evidence.

## Recalculating margins

`eval:judge:replay` applies today's margin rules to the findings a run already recorded and writes the result to
`runs/recalculations/`. It works on single-judge runs (every repeat) and on panel runs from policy 1.0. It asks no model and leaves the run as it was. It is not an evaluation: the judges answered older
instructions, and if the new rules would have asked Sol, it says so instead of guessing.

## Reviewing judgments

`eval:judge:review` writes `review-sheet.md` (to read) and `review-forms.json` (to fill in) in the run's folder. Follow
`reviewers/RUBRIC.md`; `reviewers/review-template.json` shows the empty form. Hand in completed forms only: `--add FILE`
refuses incomplete ones and updates the report.

Judgments have neutral names, but a determined reader can still look up which model wrote one. With several reviewers, each
works alone first; disagreements count as not reviewed until one version is marked `final`.

`--assess-with MODEL --real` has another model fill in the forms. It costs money from the same $3, can't be a model that
judged in that run, and is always labelled as a model's opinion.

## Real runs

1. Get the owner's approval. Put `OPENAI_API_KEY=...` in `.env.eval` (git-ignored; never in chat).
2. Check OpenAI's prices against `pricing.ts` and update `PRICES_CHECKED`. A real run refuses prices over a week old.
3. Start with `--real --stages core --only narrow-win,concise-rebuttal` and compare the ledger with OpenAI's usage page.
4. Then the rest. Answers already paid for are reused, so a stopped run continues where it was.

**The $3 limit is cumulative.** Before each request, corrections and simultaneous ones included, the most it could
cost is written to `ledgers/real.jsonl`, and settled to the actual cost afterwards. Errors and missing usage count
in full. A request that could pass the limit isn't sent. A damaged or missing ledger stops the run. `--limit` can
only lower it.

| Stage | What it does | Dry-run cost |
|---|---|---|
| `core` | Every original debate once | $0.36 |
| `staged` | Panel only: one judge's answer replaced by a wrong one, to test the safety net | $0.08 |
| `variants` | Every reworded, attacked or changed version | $0.15 |
| `labels`, `order` | Names swapped; listing order swapped (`--swap-cases N` for a sample) | $0.19, $0.20 |
| `repeat` | A fixed sample again (`--repeat-cases 8 --repeats 2`) | $0.19 |
| `audit` | Sol alone on every debate judged wrong without it, and as many they got right (at least 4) | $0.40 |
| `compare`, `compare-sol` | Terra alone, Sol alone on every original (only if asked for) | about $0.76 and $1.52 |

These costs are for the panel. For the single judge a dry run gives $0.26 for `core` on the 60 independent debates; the saved real
answers suggest about $0.13. `staged` and `audit` run by default only with `--judges panel`.

Dry-run costs assume output lengths (`ASSUMED` in `stand-in.ts`) and staged disputes. Real ones could differ a lot.
Choose debates with `--suite competitive` or `--only id,id`, and stages with `--stages core,labels`.

**Sixty independent debates, with the panel**, at a dry run's $0.0065 for two Lunas, $0.078 for each dispute and $0.08 for each audit:

| Plan | Judgments | 10% disputed | 20% disputed |
|---|---|---|---|
| Each debate once | 60 | $0.86 | $1.33 |
| And 10 with names and 10 with order swapped, 5 repeated twice, 4 audited | 90, and 4 audits | $1.61 | $2.31 |
| And everything swapped, 8 repeated twice, 6 audited | 196, and 6 audits | $3.28 | $4.81 |

The first two fit the $3 limit if little else has been spent; the last doesn't. The middle one is
`--suite competitive --stages core,labels,order,repeat,audit --swap-cases 10 --repeat-cases 5 --repeats 2`.
The audit has no upper limit: it includes every debate both Lunas got wrong.

## Comparing runs

`eval:judge:compare` uses only debates that both runs judged and nobody changed, lists the rest, and shows new failures,
new fixes and what the difference costs. Two runs with the same prompts differ by chance too: look at the interval.

## Targets

`targets.json` holds the goals; change them there. Goals about shared errors and the chief are left out
of a single judge's report. With a panel, cost and time goals never justify sending fewer disputes to Sol.

## Files

`format.ts` the debate format; `pack.ts` the independent benchmark's import and scores; `load.ts` reading, freezing, contamination; `run.ts` runs; `stand-in.ts` dry-run answers;
`regressions.ts` debates for a later run; `replay.ts` recalculated margins; `metrics/` the figures (pure functions); `reporting/` the reports; `reviewers/` reviews; `budget.ts` the spending guard.
