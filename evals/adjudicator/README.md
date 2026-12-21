# Judge evaluation

Runs written debates through the production pipeline and compares the verdicts with ones decided beforehand.

```sh
npm run eval:judge                                  # dry run: free, offline, scripted answers
npm run eval:judge -- --stages core --only narrow-win
npm run eval:judge -- --real                        # SPENDS MONEY; needs the owner's approval first
```

## Dry runs

A scripted stand-in answers, with a few staged mistakes, to test the suite and estimate its cost. The report is
marked SIMULATED and says nothing about the judge. Dry runs keep their own ledger, start it afresh each time
and can't open the real one.

## Real runs

1. Get the owner's approval. Put `OPENAI_API_KEY=...` in `.env.eval` (git-ignored; never in chat).
2. Check OpenAI's prices against `pricing.ts` and update `PRICES_CHECKED`. A real run refuses prices over a week old.
3. Start with `--real --stages core --only narrow-win,concise-rebuttal` and compare the ledger with OpenAI's usage page.
4. Then `--real`. Answers already paid for are reused, so a stopped run continues where it was.

**The $3 limit is cumulative.** Before each request, corrections and simultaneous ones included, the most it could
cost is written to `ledgers/real.jsonl`, and settled to the actual cost afterwards. Errors and missing usage count
in full. A request that could pass the limit isn't sent. A damaged or missing ledger stops the run. `--limit` can
only lower it.

## Stages

| Stage | What it does | Estimate |
|---|---|---|
| `core` | Every debate once | $0.40 |
| `mirrored` | Again with players' labels and order swapped | $0.32 |
| `repeat` | Eight debates twice more | $0.43 |
| `audit` | The chief alone on every debate both judges got wrong together, and on as many they got right | $0.43 |
| `compare` | Terra alone on the original debates (not run unless asked for) | $0.86 |

Estimates come from a dry run with assumed output lengths (`ASSUMED` in `run.ts`). Real ones could differ a lot.

**Shared errors.** Two judges on the same model can make the same mistake, and an agreed mistake is never sent to
the chief. The report counts them apart, compares them with what chance would give, groups them by what might have
misled the judges (length, confident tone, the judge's own opinions, the last word…), and uses `audit` to see
whether the dearer model would have caught them.

## Debates judged by people

`npm run eval:judge -- --human debates.json`, a list like this. Unanimous panels are reported as clear-cut
debates and split ones as close.

```json
[{
  "id": "club-001", "motion": "Zoos should be closed.", "field": "ethics", "skill": "novice", "minutes": 5,
  "a": "affirmative", "first": "A", "turns": ["…", "…"], "votes": { "A": 2, "B": 1 }
}]
```
