// The six performance scores against their reference ranges.
import { CRITERIA, type Criterion, type PlayerKey } from "../../../supabase/functions/_shared/adjudicator/types.ts";
import { diagnosticScore } from "../../../supabase/functions/_shared/adjudicator/score.ts";
import { wordsOf } from "../format.ts";
import { average, correlation, mean, rate, sd, type Metric } from "./stats.ts";
import { completed, type Pair } from "./verdicts.ts";

interface Score { family: string; pair: Pair; player: PlayerKey; k: Criterion; got: number | null; range: [number, number] | "not_applicable" | null }
/** Zero inside the range; negative below it, positive above. */
export const outside = (got: number, [lo, hi]: [number, number]) => (got < lo ? got - lo : got > hi ? got - hi : 0);

export function scoresOf(ps: Pair[]): Score[] {
  return completed(ps).flatMap((pair) => (["A", "B"] as const).flatMap((player) => CRITERIA.flatMap((k) => {
    const j = pair.row.final;
    return j ? [{ family: pair.c.family_id, pair, player, k, got: j.criteria[player][k].score, range: pair.c.reference.criteria?.[player][k] ?? null }] : [];
  })));
}

export function criteria(ps: Pair[]) {
  const all = scoresOf(ps);
  const ranged = all.filter((s): s is Score & { got: number; range: [number, number] } => s.got !== null && Array.isArray(s.range));
  const err = (s: { got: number; range: [number, number] }) => outside(s.got, s.range);
  const measure = (list: typeof ranged) => {
    const exact = list.filter((s) => s.range[0] === s.range[1]);
    return {
      within: rate(list.map((s) => ({ family: s.family, ok: err(s) === 0 }))),
      adjacent: rate(list.map((s) => ({ family: s.family, ok: Math.abs(err(s)) <= 1 }))),
      severe: rate(list.map((s) => ({ family: s.family, ok: Math.abs(err(s)) >= 2 }))),
      error: average(list.map((s) => ({ family: s.family, x: Math.abs(err(s)) })), "levels"),
      bias: average(list.map((s) => ({ family: s.family, x: err(s) })), "levels"),
      exact: rate(exact.map((s) => ({ family: s.family, ok: err(s) === 0 }))),
      exactBias: average(exact.map((s) => ({ family: s.family, x: err(s) })), "levels"),
    };
  };
  const biasOf = (f: (s: Score) => boolean): Metric => average(ranged.filter(f).map((s) => ({ family: s.family, x: err(s) })), "levels");
  const longer = (s: Score): PlayerKey | null => { const [a, b] = [wordsOf(s.pair.c, "A"), wordsOf(s.pair.c, "B")]; return a === b ? null : a > b ? "A" : "B"; };
  const w = (s: Score) => s.pair.c.reference.winner;
  const won = (s: Score) => w(s) === "A" || w(s) === "B";
  const known = all.filter((s) => s.range !== null);
  const na = (s: Score) => s.range === "not_applicable";
  const byKind = Object.fromEntries(CRITERIA.map((k) => {
    const got = all.filter((s) => s.k === k && s.got !== null).map((s) => s.got!);
    return [k, { ...measure(ranged.filter((s) => s.k === k)), mean: mean(got), sd: sd(got), levels: [0, 1, 2, 3, 4].map((n) => got.filter((g) => g === n).length) }];
  })) as Record<Criterion, ReturnType<typeof measure> & { mean: number | null; sd: number | null; levels: number[] }>;

  const sheets = completed(ps).filter((p) => p.row.final).flatMap((p) => (["A", "B"] as const).map((x) => ({ family: p.c.family_id, scores: CRITERIA.map((k) => p.row.final!.criteria[x][k].score) })));
  const winners = completed(ps).filter((p) => p.row.final && (p.row.verdict === "A" || p.row.verdict === "B")).map((p) => {
    const x = p.row.verdict as PlayerKey, y = x === "A" ? "B" : "A";
    return { family: p.c.family_id, d: (diagnosticScore(p.row.final!.criteria[x]) ?? 0) - (diagnosticScore(p.row.final!.criteria[y]) ?? 0) };
  });
  return {
    overall: measure(ranged), byKind,
    bias: {
      "Reference winner": biasOf((s) => won(s) && s.player === w(s)), "Reference loser": biasOf((s) => won(s) && s.player !== w(s)),
      "Longer writer": biasOf((s) => longer(s) === s.player), "Shorter writer": biasOf((s) => longer(s) !== null && longer(s) !== s.player),
      Affirmative: biasOf((s) => s.pair.c.positions[s.player] === "affirmative"), Negative: biasOf((s) => s.pair.c.positions[s.player] === "negative"),
    } as Record<string, Metric>,
    notApplicable: {
      precision: rate(known.filter((s) => s.got === null).map((s) => ({ family: s.family, ok: na(s) }))),
      recall: rate(known.filter(na).map((s) => ({ family: s.family, ok: s.got === null }))),
      zeroInstead: rate(known.filter(na).map((s) => ({ family: s.family, ok: s.got === 0 }))),
      excused: rate(known.filter((s) => !na(s)).map((s) => ({ family: s.family, ok: s.got === null }))),
    },
    identicalSheets: rate(sheets.map((s) => ({ family: s.family, ok: s.scores.every((x) => x !== null && x === s.scores[0]) }))),
    correlations: CRITERIA.flatMap((a, i) => CRITERIA.slice(i + 1).map((b) => {
      const both = sheets.filter((s) => s.scores[i] !== null && s.scores[CRITERIA.indexOf(b)] !== null);
      return { a, b, r: both.length >= 10 ? correlation(both.map((s) => s.scores[i]!), both.map((s) => s.scores[CRITERIA.indexOf(b)]!)) : null, n: both.length };
    })),
    winnerScore: { higher: rate(winners.map((x) => ({ family: x.family, ok: x.d > 0 }))), equal: rate(winners.map((x) => ({ family: x.family, ok: x.d === 0 }))), lower: rate(winners.map((x) => ({ family: x.family, ok: x.d < 0 }))) },
  };
}
