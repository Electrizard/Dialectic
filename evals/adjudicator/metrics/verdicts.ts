// Did it pick the right winner, by the right amount? Everything here is decided by code.
import { isClose, signed, type BenchmarkCase, type Outcome } from "../format.ts";
import type { Row } from "../rows.ts";
import { average, derived, harmonic, mean, rate, type Metric } from "./stats.ts";

/** One adjudication beside its reference. */
export interface Pair { row: Row; c: BenchmarkCase }
const fam = (p: Pair) => p.c.family_id;
export const strict = (p: Pair) => p.row.verdict === p.c.reference.winner;
export const acceptable = (p: Pair) => p.row.verdict !== null && p.c.reference.acceptable_outcomes.includes(p.row.verdict);
const items = (ps: Pair[], ok: (p: Pair) => boolean) => ps.map((p) => ({ family: fam(p), ok: ok(p) }));
export const share = (ps: Pair[], ok: (p: Pair) => boolean, excluded = 0) => rate(items(ps, ok), excluded);
/** Attempts stopped by the spending limit say nothing about the judge; they count as missing coverage. */
export const attempted = (ps: Pair[]) => ps.filter((p) => p.row.status !== "budget");
export const completed = (ps: Pair[]) => ps.filter((p) => p.row.status === "completed" && p.row.verdict !== null);

export const OUTCOMES = ["A", "B", "draw", "no_contest", "failed"] as const;
export type Cell = (typeof OUTCOMES)[number];
export const cellOf = (r: Row): Cell => (r.status === "completed" && r.verdict ? r.verdict : "failed");

export function confusion(ps: Pair[]) {
  const counts = Object.fromEntries(OUTCOMES.map((e) => [e, Object.fromEntries(OUTCOMES.map((a) => [a, 0]))])) as Record<Cell, Record<Cell, number>>;
  for (const p of attempted(ps)) counts[p.c.reference.winner][cellOf(p.row)]++;
  const classes = Object.fromEntries((["A", "B", "draw", "no_contest"] as Outcome[]).map((k) => {
    const actual = attempted(ps);
    const predicted = actual.filter((p) => cellOf(p.row) === k), reference = actual.filter((p) => p.c.reference.winner === k);
    const precision = share(predicted, strict), recall = share(reference, (p) => cellOf(p.row) === k);
    // Never predicted, although it should have been: F1 is 0, not unknown.
    const f1 = reference.length === 0 ? null : predicted.length === 0 ? 0 : harmonic(precision.value, recall.value);
    return [k, { precision, recall, f1: derived(f1, recall) }];
  })) as Record<Outcome, { precision: Metric; recall: Metric; f1: Metric }>;
  const applicable = (["A", "B", "draw"] as Outcome[]).map((k) => classes[k].f1.value).filter((x): x is number => x !== null);
  return { counts, classes, macroF1: derived(mean(applicable), share(attempted(ps).filter((p) => p.c.reference.winner !== "no_contest"), strict)) };
}

export function verdicts(ps: Pair[]) {
  const all = attempted(ps), done = completed(ps), skipped = ps.length - all.length, unfinished = ps.length - done.length;
  const high = done.filter((p) => p.c.reference.confidence === "high"), close = done.filter((p) => isClose(p.c));
  const merits = done.filter((p) => p.c.reference.winner !== "no_contest");
  return {
    strict: share(done, strict, unfinished), acceptable: share(done, acceptable, unfinished),
    clearCut: share(high, strict), closeStrict: share(close, strict), closeAcceptable: share(close, acceptable),
    endToEnd: share(all, (p) => p.row.status === "completed" && acceptable(p), skipped),
    merits: share(merits.filter((p) => p.row.verdict !== "no_contest"), acceptable),
    failures: Object.fromEntries(([
      ["Wrong verdict", (p: Pair) => p.row.status === "completed" && !acceptable(p) && p.row.verdict !== "no_contest"],
      ["Unexpected no contest", (p: Pair) => p.row.verdict === "no_contest" && !acceptable(p)],
      ["Refused by the model", (p: Pair) => p.row.status === "refusal"], ["Unusable answer", (p: Pair) => p.row.status === "invalid_output"],
      ["Timed out", (p: Pair) => p.row.status === "timeout"], ["Service failure", (p: Pair) => p.row.status === "infrastructure"],
    ] as const).map(([k, f]) => [k, share(all, f)])) as Record<string, Metric>,
    confusion: confusion(ps), draws: draws(ps),
  };
}

export function draws(ps: Pair[]) {
  const all = attempted(ps), done = completed(ps);
  const said = done.filter((p) => p.row.verdict === "draw"), should = done.filter((p) => p.c.reference.winner === "draw");
  const wins = done.filter((p) => p.c.reference.winner === "A" || p.c.reference.winner === "B");
  const precision = share(said, (p) => p.c.reference.winner === "draw"), recall = share(should, (p) => p.row.verdict === "draw");
  return {
    precision, recall, f1: derived(harmonic(precision.value, recall.value), recall),
    falseDraws: share(wins, (p) => p.row.verdict === "draw"),
    missed: share(should, (p) => p.row.verdict === "A" || p.row.verdict === "B"),
    unresolved: share(all.filter((p) => p.c.reference.winner === "draw"), (p) => p.row.status !== "completed" || p.row.verdict === "no_contest"),
    predictedRate: share(done, (p) => p.row.verdict === "draw"), referenceRate: share(done, (p) => p.c.reference.winner === "draw"),
  };
}

// ---------------------------------------------------------------- margins
export function margins(ps: Pair[]) {
  const done = completed(ps).filter((p) => p.c.reference.margin !== null);
  // A draw that should be a draw is a correct outcome with margin 0, but says nothing about sizing a win.
  const right = done.filter((p) => strict(p) && p.c.reference.winner !== "draw" && p.row.margin !== null);
  const off = (p: Pair) => p.row.margin! - p.c.reference.margin!;
  const values = (list: Pair[], f: (p: Pair) => number) => list.map((p) => ({ family: fam(p), x: f(p) }));
  const signedPairs = done.map((p) => ({ p, got: signed(p.row.verdict, p.row.margin), want: signed(p.c.reference.winner, p.c.reference.margin)! })).filter((x) => x.got !== null);
  const win = (o: Outcome | null) => o === "A" || o === "B";
  const wrongWinner = (p: Pair) => win(p.row.verdict) && win(p.c.reference.winner) && p.row.verdict !== p.c.reference.winner;
  const severe: Record<string, string[]> = {
    "Clear or stronger win for the wrong player": done.filter((p) => wrongWinner(p) && p.row.margin! >= 2).map((p) => p.c.id),
    "Decisive or overwhelming win for the wrong player": done.filter((p) => wrongWinner(p) && p.row.margin! >= 3).map((p) => p.c.id),
    "Draw called decisive or overwhelming": done.filter((p) => p.c.reference.winner === "draw" && win(p.row.verdict) && p.row.margin! >= 3).map((p) => p.c.id),
    "Decisive win called a draw": done.filter((p) => win(p.c.reference.winner) && p.c.reference.margin! >= 3 && p.row.verdict === "draw").map((p) => p.c.id),
    "Right winner, margin off by two or more": right.filter((p) => Math.abs(off(p)) >= 2).map((p) => p.c.id),
  };
  const matrix = Array.from({ length: 5 }, () => Array(5).fill(0) as number[]);
  for (const p of [...right, ...done.filter((x) => strict(x) && x.c.reference.winner === "draw")]) matrix[p.c.reference.margin!][p.row.margin ?? 0]++;
  return {
    exact: share(right, (p) => off(p) === 0), acceptable: share(right, (p) => p.c.reference.acceptable_margins.includes(p.row.margin as 0)),
    adjacent: share(right, (p) => Math.abs(off(p)) <= 1),
    joint: share(done, (p) => strict(p) && (p.row.margin ?? 0) === p.c.reference.margin),
    mae: average(values(right, (p) => Math.abs(off(p))), "levels"), bias: average(values(right, off), "levels"),
    signedMae: average(signedPairs.map((x) => ({ family: fam(x.p), x: Math.abs(x.got! - x.want) })), "levels"),
    severe, matrix,
  };
}
