import { CASES } from "../../evals/adjudicator/cases.ts";
import type { BenchmarkCase, Outcome, Reference } from "../../evals/adjudicator/format.ts";
import type { Pair } from "../../evals/adjudicator/metrics/verdicts.ts";
import { PRODUCTION, type CallRow, type Opinion, type Row } from "../../evals/adjudicator/rows.ts";
import { CRITERIA, type FullJudgment } from "../../supabase/functions/_shared/adjudicator/types.ts";

const BASE = CASES.find((c) => c.id === "concise-rebuttal")!;
type Extra = Partial<Omit<BenchmarkCase, "reference">> & { reference?: Partial<Reference> };
/** An original debate with the given right answer. */
export function debate(id: string, winner: Outcome, margin: 0 | 1 | 2 | 3 | 4 | null = winner === "draw" ? 0 : winner === "no_contest" ? null : 2, { reference, ...extra }: Extra = {}): BenchmarkCase {
  return { ...BASE, id, family_id: id, ...extra, reference: { ...BASE.reference, winner, acceptable_outcomes: [winner], margin, acceptable_margins: margin === null ? [] : [margin], criteria: null, ...reference } };
}
export const op = (winner: Outcome, margin: number | null = winner === "draw" ? 0 : 2): Opinion => ({ winner, margin });
export const call = (over: Partial<CallRow> = {}): CallRow => ({ role: "primary", attempt: 1, model: "gpt-6-luna", effort: "medium", valid: true, problems: [], refused: false, error: null, input: 0, cached: 0, output: 0, reasoning: 0, cost: 0, latency_ms: 0, raw: null, judgment: null, ...over });
export function row(c: BenchmarkCase, verdict: Outcome | null, margin: number | null = verdict === "draw" ? 0 : verdict === "no_contest" ? null : 2, over: Partial<Row> = {}): Row {
  const r: Row = { key: "", case: c.id, input_hash: "", config: PRODUCTION, variant: "original", repeat: 0, status: verdict === null ? "timeout" : "completed", verdict, margin, route: "agreement", reasons: [], primary: null, independent: null, chief: null, final: null, wall_ms: 0, calls: [], error: null, ...over };
  return { ...r, key: [r.case, r.config, r.variant, r.repeat].join("|") };
}
export const pair = (c: BenchmarkCase, ...rest: Parameters<typeof row> extends [unknown, ...infer R] ? R : never): Pair => ({ c, row: row(c, ...rest) });
/** A judgment that holds nothing but scores. */
export const scored = (a: (number | null)[], b: (number | null)[]) => ({ criteria: Object.fromEntries([["A", a], ["B", b]].map(([p, xs]) => [p as string, Object.fromEntries(CRITERIA.map((k, i) => [k, { score: (xs as (number | null)[])[i], assessment: "", turns: [], not_applicable_reason: null }]))])), clashes: [], integrity: { manipulation_attempt: false, turns: [] } }) as unknown as FullJudgment;
