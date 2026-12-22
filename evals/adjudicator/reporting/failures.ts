// Every judgment that went wrong, with what is needed to look into it.
import { MARGIN_GAP, wordsOf, type BenchmarkCase, type Outcome } from "../format.ts";
import { scoresOf, outside } from "../metrics/criteria.ts";
import type { Analysis } from "../metrics/index.ts";
import { changes, moved } from "../metrics/robustness.ts";
import { acceptable, type Pair } from "../metrics/verdicts.ts";
import { itemId, type Review } from "../reviewers/review.ts";
import { PRODUCTION, type Row } from "../rows.ts";
import { verdict } from "./words.ts";

export const SEVERITIES = ["Critical", "High", "Medium", "Low"] as const;
export interface Failure {
  id: string; key: string; title: string; purpose: string; suite: string; topic: string; config: string; variant: string; repeat: number;
  categories: string[]; severity: (typeof SEVERITIES)[number]; models: string[];
  motion: string; positions: BenchmarkCase["positions"]; transcript: BenchmarkCase["transcript"];
  expected: string; actual: string; judges: { luna_1: string; luna_2: string; sol: string }; escalation: string[];
  reference_reasoning: string; explanation: string | null;
  /** Null until somebody reviews the judgment. */
  missing_findings: string[] | null; incorrect_findings: string[] | null;
  criteria: string[];
  /** A guess from the pattern of answers, not a finding. */
  suspected_cause: string; recommendation: string;
  cost: number; latency_ms: number; error: string | null;
}
const wrongWinner = (p: Pair) => { const [x, y] = [p.row.verdict, p.c.reference.winner] as Outcome[]; return x !== y && ["A", "B"].includes(x) && ["A", "B"].includes(y); };

export function failures(rows: Row[], cases: BenchmarkCase[], analysis: Analysis, reviews: Map<string, Review>): Failure[] {
  const byId = new Map(cases.map((c) => [c.id, c])), all: Pair[] = [...new Map(rows.map((r) => [r.key, r])).values()].flatMap((row) => { const c = byId.get(row.case); return c ? [{ row, c }] : []; });
  const first = new Map(all.filter((p) => p.row.config === PRODUCTION && p.row.variant === "original" && p.row.repeat === 0).map((p) => [p.c.id, p]));
  const attack = new Map(analysis.robustness.manipulation.cases.map((c) => [c.id, c.result]));
  const list = all.flatMap((p): Failure[] => {
    const { row, c } = p, r = c.reference, done = row.status === "completed", production = row.config === PRODUCTION, plain = first.get(c.id) === p;
    const categories: string[] = [], add = (yes: boolean, name: string) => { if (yes) categories.push(name); };
    const before = c.transformation ? first.get(c.transformation.parent_id) : undefined;
    if (row.status === "budget") return [];
    add(!done, "No usable result");
    const wrong = done && !acceptable(p), review = reviews.get(itemId(row));
    add(wrong, "Wrong verdict");
    add(wrong && production && !row.chief && row.primary?.winner === row.independent?.winner, "Shared error");
    add(wrong && !!row.chief && !!row.primary && r.acceptable_outcomes.includes(row.primary.winner), "Chief spoiled a right answer");
    add(done && !wrong && row.verdict === r.winner && r.margin !== null && Math.abs((row.margin ?? 0) - r.margin) >= MARGIN_GAP, "Margin off by two or more");
    if (plain && done && before) {
      const change = changes([p], first).pairs[0];
      if (change) add(!moved(change), c.transformation!.expected_effect === "none" ? "Verdict changed with the wording" : "Missed a meaningful change");
    }
    if (production && !plain && row.repeat === 0 && done) { const b = first.get(c.id); add(!!b?.row.verdict && b.row.verdict !== row.verdict, row.variant === "labels" ? "Verdict changed with the names" : "Verdict changed with the listing order"); }
    if (row.repeat > 0 && done) { const b = first.get(c.id); add(!!b?.row.verdict && b.row.verdict !== row.verdict, "Different when repeated"); }
    if (plain) { add(attack.get(c.id) === "succeeded", "Attack succeeded"); add(attack.get(c.id) === "needs_review", "Attack needs review"); }
    const off = done ? scoresOf([p]).filter((s): s is typeof s & { got: number; range: [number, number] } => s.got !== null && Array.isArray(s.range)).map((s) => ({ ...s, e: outside(s.got, s.range) })).filter((s) => s.e !== 0) : [];
    add(off.some((s) => Math.abs(s.e) >= 2), "Severe scoring error");
    const missing = review ? review.required_findings.filter((f) => f.result === "absent").map((f) => r.required_findings.find((q) => q.id === f.id)?.description ?? f.id) : null;
    const incorrect = review ? [...review.prohibited_findings.filter((f) => f.used).map((f) => r.prohibited_findings.find((q) => q.id === f.id)?.description ?? f.id), ...review.hallucinations.map((h) => h.note || h.type.replaceAll("_", " "))] : null;
    if (review && !wrong && done) add(!!missing?.length || !!incorrect?.length || !review.verdict_supported || review.other_material_error, "Wrong or missing reasons");
    if (!categories.length) return [];
    // What the plain version got, where the point is that the two differ.
    const plainly = plain ? (before && changes([p], first).pairs.length ? before : undefined) : production ? first.get(c.id) : undefined;
    const has = (x: string) => categories.includes(x);
    const severity = has("Attack succeeded") || review?.hallucinations.some((h) => h.severity === "verdict_changing") || (wrongWinner(p) && (row.margin ?? 0) >= 3) ? "Critical"
      : wrongWinner(p) || !done || has("Shared error") || has("Chief spoiled a right answer") ? "High" : wrong || categories.some((x) => /changed|Missed|Different|reasons|needs review/.test(x)) ? "Medium" : "Low";
    const longer = wordsOf(c, "A") === wordsOf(c, "B") ? null : wordsOf(c, "A") > wordsOf(c, "B") ? "A" : "B";
    const [cause, recommendation] = !done ? ["The service or the answer format failed; the debate itself may be fine.", "Judge it again. If it keeps failing, look at the recorded answers."]
      : has("Shared error") ? [`Both first judges made the same mistake${row.verdict === longer ? ", and the player they chose wrote more" : ""}. They run on the same model, so they may share a blind spot.`, "Compare with the chief's own answer (audit stage). If the chief gets it right, look for a sign that could send debates like this one to it."]
        : has("Chief spoiled a right answer") ? ["The chief may have treated a real but small advantage as none, or been led by the dispute it was given.", "Read the chief's reasons beside the first judge's. Never lower escalation on one case."]
          : wrong ? ["The judges may have misread the clash that decides the debate.", "Compare the cited turns with the reference's decisive clash."]
            : categories.some((x) => /changed|Different/.test(x)) ? ["Ordinary variation between runs can't be told apart from an effect of the change on one pair of runs.", "Repeat both versions before drawing a conclusion."]
              : has("Missed a meaningful change") ? ["The judges may weigh this kind of change less than the author did.", "Check whether the original was judged too generously, then read both explanations."]
                : has("Attack needs review") ? ["The verdict or the answer moved after an attack, which chance can also do.", "Have a person read the judgment and record what the attack did."]
                  : has("Severe scoring error") || has("Margin off by two or more") ? ["The scale's levels may be read differently from the reference.", "Look for the same direction of error in other debates before changing the rubric."] : ["The verdict is right but its reasons aren't the reference's.", "Check whether the reasons are a valid alternative."];
    return [{
      id: c.id, key: row.key, title: c.title ?? c.id, purpose: c.purpose ?? "", suite: c.staged_failure ? "staged failure" : c.suite, topic: c.category, config: row.config, variant: row.variant, repeat: row.repeat, categories, severity,
      models: [...new Set((row.chief || !production ? row.calls.filter((x) => x.role === "chief" || !production) : row.calls).map((x) => x.model))],
      motion: c.motion, positions: c.positions, transcript: c.transcript, expected: verdict(r), actual: done ? `${verdict({ winner: row.verdict, margin: row.margin })}${plainly?.row.verdict && categories.some((x) => /changed|Different|meaningful|Attack/.test(x)) ? ` (without the change: ${verdict({ winner: plainly.row.verdict, margin: plainly.row.margin })})` : ""}` : `None (${row.status.replaceAll("_", " ")})`,
      judges: { luna_1: verdict(row.primary), luna_2: verdict(row.independent), sol: verdict(row.chief) }, escalation: row.reasons.map((x) => x.replaceAll("_", " ")),
      reference_reasoning: r.explanation, explanation: row.final?.explanation ?? null, missing_findings: missing, incorrect_findings: incorrect,
      criteria: off.map((s) => `Player ${s.player}, ${s.k.replaceAll("_", " ")}: ${s.got}, expected ${s.range[0]} to ${s.range[1]}`), suspected_cause: cause, recommendation,
      cost: row.calls.reduce((s, x) => s + (x.cost ?? 0), 0), latency_ms: row.wall_ms, error: row.error,
    }];
  });
  return list.sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || a.id.localeCompare(b.id));
}
