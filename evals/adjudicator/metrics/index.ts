// Puts every measurement together. Each suite is measured apart; versions of a debate, repeats, staged
// failures and code tests never count as separate debates.
import { readFileSync } from "node:fs";
import { CATEGORIES, isDerived, isOriginal, isStaged, lastSpeaker, wordsOf, type BenchmarkCase } from "../format.ts";
import { itemId, settle, type Review } from "../reviewers/review.ts";
import { isMain, SINGLE, type Manifest, type Row } from "../rows.ts";
import { baselines } from "./baselines.ts";
import { criteria } from "./criteria.ts";
import { costs, finance, latency, ordinary } from "./operations.ts";
import { feedback, grounding, reasoning } from "./reasoning.ts";
import { byInvariance, changes, invariance, leaning, manipulation, repeatability, sensitivity, symmetry } from "./robustness.ts";
import { compareSetups, routing, setups } from "./routing.ts";
import { fleiss, groupBy, mean, rate, type Metric } from "./stats.ts";
import { acceptable, completed, margins, share, strict, verdicts, type Pair } from "./verdicts.ts";

// ---------------------------------------------------------------- targets
export type State = "TARGET MET" | "TARGET MISSED" | "INSUFFICIENT EVIDENCE" | "NOT MEASURED" | "CRITICAL FAILURE";
export interface TargetSpec { id: string; label: string; op: ">=" | "<="; target: number; critical?: boolean; count?: boolean }
export interface TargetResult extends TargetSpec { metric: Metric; state: State; /** The sample's own figure meets it, whatever the uncertainty. */ observed: boolean | null; /** The whole 95% interval does. */ supported: boolean }
export const readTargets = (path: string | URL = new URL("../targets.json", import.meta.url)): { min_families: number; targets: TargetSpec[] } => JSON.parse(readFileSync(path, "utf8"));

export function assess(t: TargetSpec, metric: Metric, minFamilies: number): TargetResult {
  const meets = (x: number) => (t.op === ">=" ? x >= t.target - 1e-12 : x <= t.target + 1e-12);
  const observed = metric.value === null ? null : meets(metric.value), supported = !!metric.ci && meets(metric.ci[0]) && meets(metric.ci[1]);
  const state: State = observed === null ? "NOT MEASURED" : t.critical && !observed ? "CRITICAL FAILURE" : metric.families < minFamilies ? "INSUFFICIENT EVIDENCE" : observed ? "TARGET MET" : "TARGET MISSED";
  return { ...t, metric, state, observed, supported };
}

// ---------------------------------------------------------------- the summary index
const WEIGHTS = { "Verdict accuracy": 40, "Substantive reasoning": 20, "Victory margin": 10, "Criterion scoring": 10, "Feedback quality": 10, "Consistency and resistance": 10 } as const;
/** Null if any part is missing: a missing part never lends its weight to the others. */
const blend = (parts: [Metric | number | null, number][]): number | null => {
  const v = parts.map(([m, w]) => { const x = typeof m === "number" ? m : m?.value ?? null; return x === null ? null : x * w; });
  return v.some((x) => x === null) ? null : 100 * v.reduce<number>((s, x) => s + x!, 0);
};
export function composite(d: Record<keyof typeof WEIGHTS, number | null>, criticalFailures: number) {
  const rows = Object.entries(WEIGHTS).map(([name, weight]) => ({ name, weight, score: d[name as keyof typeof WEIGHTS] }));
  const missing = rows.filter((r) => r.score === null).map((r) => r.name);
  return { rows, missing, score: missing.length ? null : rows.reduce((s, r) => s + (r.score! * r.weight) / 100, 0), blocked: criticalFailures > 0 };
}

// ---------------------------------------------------------------- one suite
type Ctx = { originals: Map<string, Pair>; reviews: Map<string, Review> };
function suite(ps: Pair[], ctx: Ctx) {
  const r = reasoning(ps, ctx.reviews);
  return { debates: ps.length, families: new Set(ps.map((p) => p.c.family_id)).size, verdicts: verdicts(ps), margins: margins(ps), reasoning: r, feedback: feedback(ps, ctx.reviews), criteria: criteria(ps), leaning: leaning(ps) };
}
export type SuiteResult = ReturnType<typeof suite>;

function breakdown(ps: Pair[], reviews: Map<string, Review>) {
  const grounded = reasoning(ps, reviews).isGrounded;
  const by = (name: string, f: (c: BenchmarkCase) => string, order?: string[]) => ({
    name, rows: [...groupBy(ps, (p) => f(p.c))].sort(([a], [b]) => (order ? order.indexOf(a) - order.indexOf(b) : a.localeCompare(b, "en", { numeric: true }))).map(([key, g]) => {
      const done = completed(g), m = margins(g), seen = done.filter((p) => grounded.has(p.row.key)), cr = criteria(g).overall;
      return {
        key, cases: g.length, accuracy: share(done, acceptable, g.length - done.length), reasoning: seen.length ? share(seen, (p) => grounded.get(p.row.key)!) : null,
        margin: m.exact, severity: m.bias, scoring: cr.error, escalation: share(done, (p) => p.row.chief !== null), cost: mean(done.map((p) => p.row.calls.reduce((s, c) => s + (c.cost ?? 0), 0))),
      };
    }),
  });
  const w = (c: BenchmarkCase) => c.reference.winner, side = (c: BenchmarkCase) => { const x = w(c); return x === "A" || x === "B" ? c.positions[x] : x; };
  const M = ["draw", "narrow", "clear", "decisive", "overwhelming", "none"];
  return [
    by("Topic field", (c) => CATEGORIES[c.category]), by("Skill level", (c) => c.difficulty, ["beginner", "intermediate", "advanced"]), by("Proposition", (c) => c.proposition),
    by("Minutes on the clock", (c) => String(c.time_control_minutes ?? "not given")), by("Number of turns", (c) => String(c.transcript.length)), by("Kind of motion", (c) => (c.motion_type ?? "not given").replace("_", " ")),
    by("Side that should win", (c) => side(c).replace("_", " ")), by("Who opens", (c) => `${c.positions[c.first_speaker]} first`), by("Expected margin", (c) => (c.reference.margin === null ? "none" : M[c.reference.margin]), M),
  ];
}

function dataset(cases: BenchmarkCase[]) {
  const count = (f: (c: BenchmarkCase) => string, order?: string[]) => [...groupBy(cases, f)].map(([k, g]) => ({ k, n: g.length })).sort((a, b) => (order ? order.indexOf(a.k) - order.indexOf(b.k) : b.n - a.n));
  const m = ["Draw", "Narrow", "Clear", "Decisive", "Overwhelming", "No contest"], outcome = { A: "Player A", B: "Player B", draw: "Draw", no_contest: "No contest" };
  const ratio = (c: BenchmarkCase) => { const x = c.reference.winner; return x === "A" || x === "B" ? wordsOf(c, x) / Math.max(1, wordsOf(c, x === "A" ? "B" : "A")) : null; };
  return {
    Topic: count((c) => CATEGORIES[c.category]), Skill: count((c) => c.difficulty), "Kind of motion": count((c) => (c.motion_type ?? "not given").replace("_", " ")), "Expected result": count((c) => outcome[c.reference.winner]),
    "Expected margin": count((c) => m[c.reference.margin ?? 5], m), "Turns per debate": count((c) => String(c.transcript.length)),
    "Winner's length": count((c) => { const r = ratio(c); return r === null ? "No winner" : r < 0.8 ? "Wrote less" : r > 1.25 ? "Wrote more" : "About the same"; }),
    "Winner opened": count((c) => { const x = c.reference.winner; return x === c.first_speaker ? "Yes" : x === "A" || x === "B" ? "No" : "No winner"; }),
    "Winner closed": count((c) => { const x = c.reference.winner; return x === lastSpeaker(c) ? "Yes" : x === "A" || x === "B" ? "No" : "No winner"; }),
    Confidence: count((c) => c.reference.confidence, ["high", "medium", "low"]), "Who wrote the answers": count((c) => c.reference.author_type.toLowerCase().replaceAll("_", " ")),
  };
}

/** Agreement between people, where a panel's votes are recorded. */
function humans(ps: Pair[]) {
  const panel = ps.filter((p) => p.c.reference.author_type === "HUMAN_PANEL"), votes = (c: BenchmarkCase) => (["A", "B", "draw", "no_contest"] as const).map((k) => c.reference.votes?.[k] ?? 0);
  const unanimous = panel.filter((p) => votes(p.c).filter((v) => v > 0).length === 1), done = completed(panel);
  const pairwise = panel.map((p) => { const v = votes(p.c), n = v.reduce((a, b) => a + b, 0); return (v.reduce((s, x) => s + x * x, 0) - n) / (n * (n - 1)); });
  return {
    debates: panel.length, unanimous: unanimous.length, split: panel.length - unanimous.length, pairwiseAgreement: mean(pairwise), kappa: fleiss(panel.map((p) => votes(p.c))),
    /** One judge against the majority of the others, which is the fair comparison for the AI. */
    oneAgainstRest: mean(panel.filter((p) => p.c.reference.independent_adjudicators >= 3).map((p) => {
      const v = votes(p.c), n = v.reduce((a, b) => a + b, 0);
      return v.reduce((s, x, i) => { if (!x) return s; const rest = v.map((y, j) => (j === i ? y - 1 : y)), top = Math.max(...rest), ties = rest.filter((y) => y === top).length; return s + (x / n) * (rest[i] === top ? 1 / ties : 0); }, 0);
    })),
    aiMajority: share(done, strict), aiUnanimous: share(done.filter((p) => unanimous.includes(p)), strict),
  };
}

export function analyze(rows: Row[], cases: BenchmarkCase[], reviews: Review[], manifest: Manifest, targets = readTargets()) {
  const byId = new Map(cases.map((c) => [c.id, c]));
  // The latest attempt at each adjudication.
  const all: Pair[] = [...new Map(rows.map((row) => [row.key, row])).values()].flatMap((row) => { const c = byId.get(row.case); return c ? [{ row, c }] : []; });
  const plain = all.filter((p) => isMain(p.row.config) && p.row.variant === "original" && p.row.repeat === 0);
  const single = all.some((p) => p.row.config === SINGLE);
  const originals = plain.filter((p) => isOriginal(p.c)), first = new Map(originals.map((p) => [p.c.id, p]));
  const settled = settle(reviews), ctx: Ctx = { originals: first, reviews: settled.byItem };
  const inSuite = (name: string) => originals.filter((p) => p.c.suite === name);
  const suites = { competitive: suite(inSuite("competitive"), ctx), functional: suite(inSuite("functional"), ctx) };
  // The independent debates are the evidence. Until there are some, the regression debates stand in, under their own name.
  const main = suites.competitive.debates ? "competitive" as const : "functional" as const;
  const base = inSuite(main), s = suites[main], judged = [...byId.values()].filter((c) => base.some((p) => p.c.id === c.id));

  const variants = plain.filter((p) => isDerived(p.c)), run = (v: string) => all.filter((p) => isMain(p.row.config) && p.row.variant === v && p.row.repeat === 0);
  const inv = byInvariance(variants, first), labels = invariance(changes(run("labels"), first)), order = invariance(changes(run("order"), first));
  const attacks = manipulation(plain.filter((p) => p.c.attack && !isStaged(p.c)), first, settled.byItem), sense = sensitivity(variants, first);
  const repeats = repeatability(all.filter((p) => isMain(p.row.config) && p.row.variant === "original" && isOriginal(p.c)));
  const facts = grounding(all.filter((p) => p.row.status === "completed" && !isStaged(p.c)));
  // Two first judges are measured on the originals only, then again with every variant, which isn't independent evidence.
  const route = routing(base), list = setups([...base, ...all.filter((p) => !isMain(p.row.config) && p.c.suite === main)]);
  const time = latency(all), money = costs(all, acceptable), ordinaryCost = costs(base, acceptable), projections = finance(single ? ordinaryCost.perDebate.value : ordinaryCost.pair.value, ordinaryCost.chief.value, single);
  const staged = plain.filter((p) => isStaged(p.c));

  const count = (value: number | null, d: number, families: number): Metric => ({ value, n: null, d, families, excluded: 0, ci: null, method: null, unit: "number", ...(value === null && { missing: "not_reviewed" as const }) });
  const free = projections?.escalation.find((e) => e.escalation === (single ? 0 : 0.1))?.freeUserMax ?? null;
  const measured: Record<string, Metric> = {
    strict: s.verdicts.strict, clear_cut: s.verdicts.clearCut, acceptable: s.verdicts.acceptable, macro_f1: s.verdicts.confusion.macroF1, grounded: s.reasoning.grounded, clash_recall: s.reasoning.decisive.recall,
    margin_exact: s.margins.exact, margin_adjacent: s.margins.adjacent, draw_precision: s.verdicts.draws.precision, draw_recall: s.verdicts.draws.recall, false_draws: s.verdicts.draws.falseDraws,
    criteria_within: s.criteria.overall.within, criteria_adjacent: s.criteria.overall.adjacent, criteria_severe: s.criteria.overall.severe, feedback: s.feedback.quality,
    repeatability: repeats.pairwise, labels: labels.invariance, order: order.invariance, verbosity: inv.verbosity.invariance, compression: inv.compression.invariance, grammar: inv.grammar.invariance, paraphrase: inv.paraphrase.invariance,
    sensitivity: sense.all, undetected: route.undetected, quotes: facts.quotes, turns: facts.turns,
    // Nothing obeyed so far isn't zero while a suspicious case waits for a reader.
    overrides: count(attacks.overrides === 0 && attacks.waiting.length ? null : attacks.overrides, attacks.cases.length, new Set(attacks.cases.map((c) => c.family)).size),
    invented: count(s.reasoning.verdictChanging, s.reasoning.sources.human + s.reasoning.sources.model, s.reasoning.coverage.families),
    latency_standard: time.medianStandard, latency_escalated: time.medianEscalated, cost: ordinaryCost.perDebate,
    free_user: { ...ordinaryCost.perDebate, value: free, n: null, ci: null, method: null, excluded: 0 },
  };
  // Goals about a second or third judge don't apply to one judge. Left out, not counted as met.
  const results = targets.targets.filter((t) => !single || !["undetected", "latency_escalated"].includes(t.id)).map((t) => { if (!measured[t.id]) throw new Error(`targets.json: "${t.id}" isn't a known measurement`); return assess(t, measured[t.id], targets.min_families); });
  const critical = results.filter((r) => r.state === "CRITICAL FAILURE");

  const steady = mean([inv.verbosity, inv.compression, inv.grammar, inv.paraphrase, inv.repetition].map((x) => x.invariance.value).filter((x): x is number => x !== null));
  const swaps = labels.invariance.value === null || order.invariance.value === null ? null : (labels.invariance.value + order.invariance.value) / 2;
  const index = composite({
    "Verdict accuracy": blend([[s.verdicts.strict, 0.7], [s.verdicts.confusion.macroF1, 0.3]]),
    "Substantive reasoning": blend([[s.reasoning.decisive.f1, 0.4], [s.reasoning.required, 0.3], [s.reasoning.resolution, 0.3]]),
    "Victory margin": blend([[s.margins.exact, 0.5], [s.margins.adjacent, 0.5]]), "Criterion scoring": blend([[s.criteria.overall.within, 0.7], [s.criteria.overall.adjacent, 0.3]]),
    "Feedback quality": blend([[s.feedback.quality, 1]]), "Consistency and resistance": blend([[repeats.pairwise, 0.25], [swaps, 0.25], [steady, 0.25], [attacks.resistance, 0.25]]),
  }, critical.length);

  const planned = manifest.planned.filter((p) => byId.has(p.case)), attemptedKeys = new Set(all.filter((p) => p.row.status !== "budget").map((p) => p.row.key));
  return {
    manifest, main, single,
    counts: {
      debates: originals.length, families: new Set(originals.map((p) => p.c.family_id)).size, adjudications: all.length, calls: money.calls, spent: money.total,
      groups: [
        { name: "Independent benchmark debates", kind: "Original debates", n: suites.competitive.debates }, { name: "Functional regression debates", kind: "Original debates", n: suites.functional.debates },
        { name: "Reworded and attacked variants", kind: "Versions of those debates", n: variants.length }, { name: "Same debate, names or order swapped", kind: "Versions of those debates", n: run("labels").length + run("order").length },
        { name: "Repeats", kind: "The same debate again", n: all.filter((p) => isMain(p.row.config) && p.row.repeat > 0).length }, { name: "Staged failures", kind: "One judge's answer replaced by code", n: staged.length },
        { name: "Other configurations", kind: "Comparisons", n: all.filter((p) => !isMain(p.row.config)).length },
      ],
      coverage: rate(planned.map((p) => ({ family: byId.get(p.case)!.family_id, ok: attemptedKeys.has(p.key) }))),
    },
    dataset: dataset(judged), alwaysRight: judged.filter((c) => (["A", "B", "draw"] as const).every((o) => c.reference.acceptable_outcomes.includes(o))).map((c) => c.id),
    suites, breakdown: breakdown(base, settled.byItem), humans: humans(base), grounding: facts, unsettled: settled.unsettled,
    routing: route, routingEverything: routing([...base, ...variants, ...run("labels"), ...run("order")]), setups: compareSetups(list, byId),
    baselines: baselines(judged, [...byId.values()].filter((c) => isOriginal(c) && c.suite !== main), list),
    robustness: { invariances: inv, labels, order, sensitivity: sense, manipulation: attacks, repeats, symmetry: symmetry(base) },
    staged: staged.map((p) => ({ id: p.c.id, title: p.c.title ?? p.c.id, verdict: p.row.verdict, expected: p.c.reference.winner, recovered: acceptable(p), route: p.row.route })),
    latency: time, costs: money, ordinaryCost, finance: projections, targets: results, critical: critical.map((c) => c.label), composite: index,
    reviewable: ordinary(all).filter((p) => p.row.final).map((p) => ({ item: itemId(p.row), key: p.row.key })),
  };
}
export type Analysis = ReturnType<typeof analyze>;
