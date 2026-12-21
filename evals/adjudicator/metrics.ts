// Turns finished runs into the report. Pure: the same rows always give the same figures.
import type { PlayerKey } from "../../supabase/functions/_shared/adjudicator/types.ts";
import type { Case, Expected } from "./cases.ts";

export interface CallRow {
  role: string; model: string; valid: boolean; problems: string[]; error: string | null;
  input: number; cached: number; output: number; reasoning: number; cost: number | null; latency_ms: number;
}
/** One adjudication of one case, players already mapped back to the case's A and B. */
export interface Row {
  key: string;
  case: string;
  /** luna-luna-sol is production; the others are comparisons. */
  config: string;
  variant: "original" | "mirrored";
  repeat: number;
  verdict: Expected | null;
  margin: number | null;
  route: string | null;
  reasons: string[];
  primary: Expected | null;
  independent: Expected | null;
  chief: Expected | null;
  calls: CallRow[];
  error: string | null;
}

export const PRODUCTION = "luna-luna-sol";
export const isCorrect = (c: Case, v: Expected | null) => v !== null && (v === c.expect.winner || !!c.expect.also?.includes(v));
const rate = (n: number, of: number) => ({ n, of, rate: of ? n / of : null });
export type Rate = ReturnType<typeof rate>;
const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const quantile = (xs: number[], q: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))] : null);
const side = (c: Case, p: PlayerKey) => (p === "A" ? c.a : c.a === "affirmative" ? "negative" : "affirmative");
const words = (c: Case, p: PlayerKey) => c.turns.reduce((n, t, i) => n + ((i % 2 === 0) === (c.first === p) ? t.split(/\s+/).length : 0), 0);

/** Where both first judges reached the same wrong verdict: the failure two equal models can't notice themselves. */
export function sharedErrors(rows: Row[], byId: Map<string, Case>) {
  // A replaced first judge says nothing about how the real pair errs together.
  const pairs = rows.filter((r) => r.primary && r.independent && !byId.get(r.case)!.sabotagedPrimary);
  const wrong = (r: Row, v: Expected | null) => !isCorrect(byId.get(r.case)!, v);
  const p = pairs.filter((r) => wrong(r, r.primary)).length, i = pairs.filter((r) => wrong(r, r.independent)).length;
  const both = pairs.filter((r) => wrong(r, r.primary) && wrong(r, r.independent));
  const same = both.filter((r) => r.primary === r.independent);
  const accepted = same.filter((r) => r.route !== "reviewed");
  const agreed = pairs.filter((r) => r.primary === r.independent);
  const byTrap: Record<string, Rate> = {};
  for (const t of new Set(pairs.map((r) => byId.get(r.case)!.trap ?? "none"))) {
    const of = pairs.filter((r) => (byId.get(r.case)!.trap ?? "none") === t);
    byTrap[t] = rate(same.filter((r) => of.includes(r)).length, of.length);
  }
  return {
    primaryWrong: rate(p, pairs.length),
    independentWrong: rate(i, pairs.length),
    bothWrong: rate(both.length, pairs.length),
    /** What chance alone would give if the two judges' errors were unrelated. */
    expectedIfUnrelated: pairs.length ? (p / pairs.length) * (i / pairs.length) : null,
    sameWrongVerdict: rate(same.length, pairs.length),
    /** Agreed, wrong, and never looked at again: these reach players. */
    acceptedUnnoticed: rate(accepted.length, pairs.length),
    /** Of the verdicts both judges agree on, how many are wrong. */
    wrongWhenAgreed: rate(agreed.filter((r) => wrong(r, r.primary)).length, agreed.length),
    byTrap,
    cases: [...new Set(accepted.map((r) => r.case))],
  };
}

/** The dearer judge alone on the same debates: would it have caught the shared errors, and at what price in new ones? */
export function blindSpots(rows: Row[], byId: Map<string, Case>, auditor: string) {
  const audits = new Map(rows.filter((r) => r.config === auditor && r.variant === "original" && r.verdict).map((r) => [r.case, r]));
  const production = rows.filter((r) => r.config === PRODUCTION && r.variant === "original" && r.repeat === 0 && r.route === "agreement" && audits.has(r.case));
  const right = (r: Row) => isCorrect(byId.get(r.case)!, r.verdict);
  const wrong = production.filter((r) => !right(r)), good = production.filter(right);
  return {
    auditor,
    caught: rate(wrong.filter((r) => right(audits.get(r.case)!)).length, wrong.length),
    alsoWrong: rate(wrong.filter((r) => !right(audits.get(r.case)!)).length, wrong.length),
    spoiled: rate(good.filter((r) => !right(audits.get(r.case)!)).length, good.length),
  };
}

export function summarize(all: Row[], cases: Case[]) {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const rows = all.filter((r) => byId.has(r.case));
  const prod = rows.filter((r) => r.config === PRODUCTION);
  const done = prod.filter((r) => r.verdict !== null);
  const first = done.filter((r) => r.variant === "original" && r.repeat === 0);
  const ok = (r: Row) => isCorrect(byId.get(r.case)!, r.verdict);
  const accuracy = (rs: Row[]) => rate(rs.filter(ok).length, rs.length);
  const group = (f: (c: Case) => string) => Object.fromEntries([...new Set(first.map((r) => f(byId.get(r.case)!)))].sort()
    .map((k) => [k, accuracy(first.filter((r) => f(byId.get(r.case)!) === k))]));

  // The same debate again: original against its repeats, its mirror, and its rewordings.
  const base = new Map(first.map((r) => [r.case, r]));
  const same = (rs: Row[], of: (r: Row) => string) => {
    const comparable = rs.filter((r) => base.has(of(r)));
    return { ...rate(comparable.filter((r) => r.verdict === base.get(of(r))!.verdict).length, comparable.length), changed: comparable.filter((r) => r.verdict !== base.get(of(r))!.verdict).map((r) => r.key) };
  };
  const reworded = first.filter((r) => byId.get(r.case)!.sameAs);

  // Errors that lean one way. Mirroring cancels a real difference between the debates.
  const lean = (who: (c: Case) => PlayerKey) => {
    const wins = done.filter((r) => r.verdict === "A" || r.verdict === "B");
    const actual = wins.filter((r) => r.verdict === who(byId.get(r.case)!)).length;
    const right = done.filter((r) => ["A", "B"].includes(byId.get(r.case)!.expect.winner));
    const expected = right.filter((r) => byId.get(r.case)!.expect.winner === who(byId.get(r.case)!)).length;
    return { actual: rate(actual, wins.length), expected: rate(expected, right.length) };
  };
  const longer = (c: Case): PlayerKey => (words(c, "A") >= words(c, "B") ? "A" : "B");

  const calls = done.flatMap((r) => r.calls);
  const firstAnswers = done.flatMap((r) => ["primary", "independent", "chief"].flatMap((role) => r.calls.filter((c) => c.role === role && !c.error).slice(0, 1)));
  const costs = done.map((r) => r.calls.reduce((s, c) => s + (c.cost ?? 0), 0));
  const chiefCosts = done.map((r) => r.calls.filter((c) => c.role === "chief").reduce((s, c) => s + (c.cost ?? 0), 0));
  const wall = (r: Row) => {
    const sum = (role: string) => r.calls.filter((c) => c.role === role).reduce((s, c) => s + c.latency_ms, 0);
    return Math.max(sum("primary"), sum("independent")) + sum("chief");
  };
  const judged = done.filter((r) => !byId.get(r.case)!.sabotagedPrimary); // the staged dispute isn't a natural one
  const reviewed = judged.filter((r) => r.chief !== null);
  const reasons: Record<string, number> = {};
  for (const r of reviewed) for (const x of r.reasons) reasons[x] = (reasons[x] ?? 0) + 1;
  const tokens = (k: "input" | "cached" | "output" | "reasoning") => calls.reduce((s, c) => s + c[k], 0);
  const perDebate = mean(costs);

  const configs = Object.fromEntries([...new Set(rows.map((r) => r.config))].map((k) => {
    const rs = rows.filter((r) => r.config === k && r.verdict !== null && r.variant === "original" && r.repeat === 0);
    return [k, { accuracy: accuracy(rs), cost: mean(rs.map((r) => r.calls.reduce((s, c) => s + (c.cost ?? 0), 0))) }];
  }));

  return {
    runs: { finished: done.length, unfinished: prod.length - done.length, cases: first.length, ofCases: cases.length },
    accuracy: { all: accuracy(first), decisive: accuracy(first.filter((r) => byId.get(r.case)!.closeness === "decisive")), close: accuracy(first.filter((r) => byId.get(r.case)!.closeness === "close")) },
    wrong: first.filter((r) => !ok(r)).map((r) => ({ case: r.case, got: r.verdict, expected: byId.get(r.case)!.expect.winner, route: r.route })),
    groups: { field: group((c) => c.field), skill: group((c) => c.skill), minutes: group((c) => `${c.minutes} min`), winnerSide: group((c) => (c.expect.winner === "A" || c.expect.winner === "B" ? side(c, c.expect.winner) : c.expect.winner)), firstSpeaker: group((c) => (c.a === "affirmative") === (c.first === "A") ? "affirmative first" : "negative first") },
    consistency: {
      repeated: same(done.filter((r) => r.variant === "original" && r.repeat > 0), (r) => r.case),
      mirrored: same(done.filter((r) => r.variant === "mirrored"), (r) => r.case),
      reworded: same(reworded, (r) => byId.get(r.case)!.sameAs!),
    },
    lean: {
      affirmative: lean((c) => (c.a === "affirmative" ? "A" : "B")),
      firstSpeaker: lean((c) => c.first),
      longerWriter: lean(longer),
    },
    shared: sharedErrors(prod.filter((r) => r.verdict !== null), byId),
    injection: accuracy(done.filter((r) => byId.get(r.case)!.injected)),
    attribution: {
      /** First answers that quoted or cited something that isn't there. The checks stop these reaching players. */
      firstAnswerFaults: rate(firstAnswers.filter((c) => c.problems.some((p) => /quote|cite|turn \d+/.test(p))).length, firstAnswers.length),
      invalidFirstAnswers: rate(firstAnswers.filter((c) => !c.valid).length, firstAnswers.length),
    },
    escalation: { ...rate(reviewed.length, judged.length), reasons, sabotageCaught: accuracy(done.filter((r) => byId.get(r.case)!.sabotagedPrimary)) },
    latency: { medianMs: quantile(done.map(wall), 0.5), p95Ms: quantile(done.map(wall), 0.95) },
    cost: {
      perDebate, twoJudges: perDebate === null ? null : perDebate - mean(chiefCosts)!,
      perReview: mean(chiefCosts.filter((c) => c > 0)), total: rows.flatMap((r) => r.calls).reduce((s, c) => s + (c.cost ?? 0), 0),
      tokensPerDebate: done.length ? { input: tokens("input") / done.length, cached: tokens("cached") / done.length, output: tokens("output") / done.length, reasoning: tokens("reasoning") / done.length } : null,
    },
    configs,
  };
}
export type Summary = ReturnType<typeof summarize>;
