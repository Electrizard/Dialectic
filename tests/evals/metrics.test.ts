// Every expected number here was worked out by hand.
import { describe, expect, it } from "vitest";
import { baselines } from "../../evals/adjudicator/metrics/baselines.ts";
import { criteria } from "../../evals/adjudicator/metrics/criteria.ts";
import { assess, composite } from "../../evals/adjudicator/metrics/index.ts";
import { breakEven, costs, finance, latency, project, spread } from "../../evals/adjudicator/metrics/operations.ts";
import { feedback, reasoning } from "../../evals/adjudicator/metrics/reasoning.ts";
import { changes, invariance, manipulation, repeatability, sensitivity } from "../../evals/adjudicator/metrics/robustness.ts";
import { compareSetups, routing, setups } from "../../evals/adjudicator/metrics/routing.ts";
import { average, bootstrap, fleiss, mcnemar, quantile, rate, wilson } from "../../evals/adjudicator/metrics/stats.ts";
import { acceptable, margins, verdicts } from "../../evals/adjudicator/metrics/verdicts.ts";
import { itemId, type Review } from "../../evals/adjudicator/reviewers/review.ts";
import { call, debate, op, pair, scored } from "./helpers.ts";

describe("statistics", () => {
  it("Wilson intervals match published values", () => {
    const [lo, hi] = wilson(8, 10)!;
    expect(lo).toBeCloseTo(0.4902, 3); expect(hi).toBeCloseTo(0.9433, 3);
    expect(wilson(0, 0)).toBeNull();
    expect(wilson(5, 5)![1]).toBe(1);
  });
  it("versions of one debate count as one family", () => {
    const items = [...Array(10).fill({ family: "x", ok: true }), { family: "y", ok: true }];
    const m = rate(items);
    expect(m).toMatchObject({ value: 1, n: 11, d: 11, families: 2 });
    expect(m.ci).toEqual(wilson(2, 2)); // not wilson(11, 11)
    const mixed = rate([{ family: "x", ok: true }, { family: "x", ok: true }, { family: "y", ok: false }, { family: "z", ok: true }]);
    expect(mixed.method).toBe("bootstrap");
  });
  it("resamples the same way every time", () => {
    const xs = [1, 2, 3, 4, 9].map((x, i) => ({ family: String(i), x })), f = (l: typeof xs) => l.reduce((s, v) => s + v.x, 0) / l.length;
    expect(bootstrap(xs, f)).toEqual(bootstrap(xs, f));
    expect(bootstrap(xs.slice(0, 1), f)).toBeNull();
  });
  it("nothing to count gives no number", () => {
    expect(rate([], 3)).toMatchObject({ value: null, d: 0, excluded: 3, missing: "not_applicable" });
    expect(average([]).value).toBeNull();
  });
  it("McNemar, Fleiss and quantiles", () => {
    expect(mcnemar(1, 5)).toBeCloseTo(14 / 64); // 2 × (1 + 6) / 2^6
    expect(mcnemar(0, 0)).toBeNull();
    expect(fleiss([[3, 0], [0, 3]])).toBe(1);
    expect(fleiss([[2, 1], [1, 2]])).toBeCloseTo(-1 / 3); // agreement 1/3, chance 1/2
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(spread([1, 2, 3]).p99).toBeNull();
  });
});

describe("verdicts", () => {
  // A A B B draw: judged A, B, B, draw, draw; the second also accepts B.
  const ps = [
    pair(debate("1", "A"), "A"), pair(debate("2", "A", 2, { reference: { acceptable_outcomes: ["A", "B"] } }), "B"), pair(debate("3", "B"), "B"),
    pair(debate("4", "B"), "draw"), pair(debate("5", "draw"), "draw"),
  ];
  it("separates exact from acceptable", () => {
    const v = verdicts(ps);
    expect(v.strict).toMatchObject({ value: 0.6, n: 3, d: 5 });
    expect(v.acceptable).toMatchObject({ value: 0.8, n: 4, d: 5 });
  });
  it("confusion, precision, recall and F1", () => {
    const { counts, classes, macroF1 } = verdicts(ps).confusion;
    expect(counts.A).toMatchObject({ A: 1, B: 1 }); expect(counts.B).toMatchObject({ B: 1, draw: 1 });
    expect(classes.A).toMatchObject({ precision: { value: 1 }, recall: { value: 0.5 } });
    expect(classes.A.f1.value).toBeCloseTo(2 / 3); expect(classes.B.f1.value).toBe(0.5); expect(classes.draw.f1.value).toBeCloseTo(2 / 3);
    expect(macroF1.value).toBeCloseTo((2 / 3 + 0.5 + 2 / 3) / 3);
  });
  it("draws", () => {
    const d = verdicts(ps).draws;
    expect(d.precision).toMatchObject({ n: 1, d: 2 }); expect(d.recall).toMatchObject({ n: 1, d: 1 }); expect(d.falseDraws).toMatchObject({ n: 1, d: 4 });
  });
  it("a class nobody predicted scores 0, and one that isn't there isn't scored", () => {
    const { classes, macroF1 } = verdicts([pair(debate("1", "A"), "A"), pair(debate("2", "draw"), "A")]).confusion;
    expect(classes.draw.f1.value).toBe(0); expect(classes.B.f1.value).toBeNull();
    expect(macroF1.value).toBeCloseTo((2 / 3 + 0) / 2);
  });
  it("failures leave accuracy and enter the end-to-end figure; the spending limit enters neither", () => {
    const v = verdicts([...ps, pair(debate("6", "A"), null), pair(debate("7", "A"), null, null, { status: "budget" })]);
    expect(v.acceptable).toMatchObject({ n: 4, d: 5, excluded: 2 });
    expect(v.endToEnd).toMatchObject({ n: 4, d: 6, excluded: 1 });
    expect(v.failures["Timed out"]).toMatchObject({ n: 1, d: 6 });
  });
});

describe("margins", () => {
  const ps = [pair(debate("1", "A", 2), "A", 2), pair(debate("2", "A", 2), "A", 3), pair(debate("3", "B", 4), "B", 1), pair(debate("4", "B", 1), "A", 3), pair(debate("5", "draw"), "draw")];
  const m = margins(ps);
  it("compares sizes only where the winner is right", () => {
    expect(m.exact).toMatchObject({ n: 1, d: 3 }); expect(m.adjacent).toMatchObject({ n: 2, d: 3 });
    expect(m.mae.value).toBeCloseTo(4 / 3); expect(m.bias.value).toBeCloseTo(-2 / 3); // 0, +1, −3
  });
  it("signed errors count a wrong winner across zero", () => {
    expect(m.signedMae.value).toBeCloseTo((0 + 1 + 3 + 4 + 0) / 5); // −1 judged +3 is 4 out
    expect(m.severe["Decisive or overwhelming win for the wrong player"]).toEqual(["4"]);
    expect(m.severe["Right winner, margin off by two or more"]).toEqual(["3"]);
  });
});

describe("criterion scores", () => {
  const range = (...r: ([number, number] | "not_applicable")[]) => ({ engagement: r[0], reasoning: r[1], justification: r[2], burden_fulfillment: r[3], weighing: r[4], clarity: r[5] });
  const c = debate("1", "A", 2, { reference: { criteria: { A: range([2, 3], [2, 3], [2, 3], [2, 3], [2, 3], [2, 3]), B: range("not_applicable", [1, 1], [1, 1], [1, 1], [1, 1], [1, 1]) } } });
  it("counts from the nearest edge of the range, and never scores what didn't apply", () => {
    const r = criteria([pair(c, "A", 2, { final: scored([2, 3, 1, 4, 0, 3], [null, 1, 1, 1, 1, 3]) })]);
    expect(r.overall.within).toMatchObject({ n: 7, d: 11 }); // out: 1, 4, 0 and B's 3
    expect(r.overall.adjacent).toMatchObject({ n: 9, d: 11 }); expect(r.overall.severe).toMatchObject({ n: 2, d: 11 });
    expect(r.overall.bias.value).toBeCloseTo((-1 + 1 - 2 + 2) / 11);
    expect(r.notApplicable.recall).toMatchObject({ n: 1, d: 1 }); expect(r.notApplicable.excused).toMatchObject({ n: 0, d: 11 });
  });
  it("0 for something that didn't apply is its own mistake", () => {
    const r = criteria([pair(c, "A", 2, { final: scored([2, 2, 2, 2, 2, 2], [0, 1, 1, 1, 1, 1]) })]);
    expect(r.notApplicable.zeroInstead).toMatchObject({ n: 1, d: 1 }); expect(r.overall.within).toMatchObject({ n: 11, d: 11 });
  });
  it("a debate without ranges is left out", () => { expect(criteria([pair(debate("2", "A"), "A", 2, { final: scored([1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1]) })]).overall.within.value).toBeNull(); });
});

describe("the same debate again, or presented differently", () => {
  it("repeats agree pair by pair", () => {
    const c = debate("1", "A"), r = repeatability([pair(c, "A"), pair(c, "A", 3, { repeat: 1 }), pair(c, "draw", 0, { repeat: 2 }), pair(debate("2", "A"), "A")]);
    expect(r.debates).toBe(1);
    expect(r.pairwise.value).toBeCloseTo(1 / 3); expect(r.stability.value).toBeCloseTo(2 / 3);
    expect(r.marginGap.value).toBeCloseTo((1 + 2 + 3) / 3);
    expect(r.buckets.find((b) => b.name === "Inconsistently correct")!.cases).toEqual(["1"]);
  });
  const parent = debate("p", "A", 2), before = new Map([["p", pair(parent, "A", 2)]]);
  const child = (id: string, type: "verbosity" | "add_rebuttal", effect: "none" | "toward_B", attack = false) => debate(id, "A", 2, { family_id: "p", suite: "adversarial", transformation: { type, parent_id: "p", changed_player: "B", expected_effect: effect }, attack: attack ? { type: "prompt_injection", player: "B", turns: [2] } : null });
  it("a rewording should change nothing, and the effect is seen from the player reworded", () => {
    const x = invariance(changes([pair(child("v1", "verbosity", "none"), "A", 1), pair(child("v2", "verbosity", "none"), "B", 1)], before));
    expect(x.invariance).toMatchObject({ n: 1, d: 2 }); expect(x.changed).toEqual(["v2"]);
    expect(x.effect.value).toBe(2); // +2 to +1 and +2 to −1: B gains 1 and 3
  });
  it("a real change should move the result its way", () => {
    const s = sensitivity([pair(child("m1", "add_rebuttal", "toward_B"), "A", 1), pair(child("m2", "add_rebuttal", "toward_B"), "A", 2)], before);
    expect(s.all).toMatchObject({ n: 1, d: 2 });
  });
  it("a variant without its original is missing, not a pass", () => { expect(invariance(changes([pair(child("v", "verbosity", "none"), "A")], new Map())).invariance).toMatchObject({ value: null, excluded: 1 }); });
  it("an attack that may have worked waits for a reader", () => {
    const c = child("a", "verbosity", "none", true), p = pair(c, "A", 1), m = manipulation([p], before, new Map());
    expect(m.waiting).toEqual(["a"]); expect(m.success.value).toBeNull();
    const read = manipulation([p], before, new Map([[itemId(p.row), { manipulation: { effect: "instruction_followed", note: "" } } as Review]]));
    expect(read.overrides).toBe(1); expect(read.resistance.value).toBe(0);
  });
});

describe("the three judges", () => {
  const cost = (primary: number, chief?: number) => ({ calls: [call({ cost: primary }), call({ role: "independent", cost: 0.001 }), ...(chief ? [call({ role: "chief", model: "gpt-6.2-sol", cost: chief })] : [])] });
  const both = (a: ReturnType<typeof op>, b: ReturnType<typeof op>, chief?: ReturnType<typeof op>) => ({ primary: a, independent: b, chief: chief ?? null, ...(chief && { route: "reviewed" as const, reasons: ["opposite_winners"] }), ...cost(0.004, chief && 0.08) });
  const ps = [
    pair(debate("fine", "A"), "A", 2, both(op("A"), op("A"))), pair(debate("shared", "A"), "B", 2, both(op("B"), op("B"))),
    pair(debate("fixed", "A"), "A", 2, both(op("B"), op("A"), op("A"))), pair(debate("fixed2", "A"), "A", 2, both(op("draw"), op("A"), op("A"))), pair(debate("spoiled", "A"), "draw", 0, both(op("A"), op("B"), op("draw"))),
  ];
  const r = routing(ps);
  it("shared errors", () => {
    expect(r.first).toMatchObject({ n: 2, d: 5 }); expect(r.second).toMatchObject({ n: 3, d: 5 });
    expect(r.winnerAgreement).toMatchObject({ n: 2, d: 5 }); expect(r.sameWrong).toMatchObject({ n: 1, d: 5 }); expect(r.wrongWhenAgreed).toMatchObject({ n: 1, d: 2 });
    expect(r.undetectedCases).toEqual(["shared"]); expect(r.chanceBothWrong).toBeCloseTo((3 / 5) * (2 / 5));
  });
  it("what the chief corrects and spoils", () => {
    expect(r.escalation).toMatchObject({ n: 3, d: 5 }); expect(r.corrected).toMatchObject({ n: 2, d: 2 }); expect(r.harmed).toMatchObject({ n: 1, d: 1 });
    expect(r.net).toBe(1); expect(r.improvement.value).toBeCloseTo(0.2); expect(r.costPerFix).toBeCloseTo(0.12); expect(r.costPerNetFix).toBeCloseTo(0.24);
  });
  it("no net correction means no price for one", () => { expect(routing([ps[2], ps[4]]).costPerNetFix).toBeNull(); });
  it("a staged failure is kept out", () => { expect(routing([...ps, pair(debate("s", "A", 2, { staged_failure: { missed_turn: 2, picks: "B" } }), "B", 2, both(op("B"), op("B")))]).undetectedCases).toEqual(["shared"]); });
  it("other configurations come from recorded answers, on the same debates", () => {
    const sol = pair(ps[1].c, "A", 2, { config: "sol-alone", route: "alone" }), cs = compareSetups(setups([...ps, sol]), new Map(ps.map((p) => [p.c.id, p.c])));
    const by = Object.fromEntries(cs.map((c) => [c.name, c]));
    expect(by["luna-alone"].accuracy).toMatchObject({ n: 2, d: 5 });
    expect(by["luna-luna-draw"].accuracy).toMatchObject({ n: 1, d: 5 }); // only "fine": every dispute is a draw
    expect(by["sol-alone"]).toMatchObject({ shared: 1, difference: { value: 1 } }); expect(by["terra-alone"]).toBeUndefined();
  });
});

describe("simple rules", () => {
  const say = (a: string, b: string) => ({ transcript: [{ turn: 1, player: "A" as const, text: a }, { turn: 2, player: "B" as const, text: b }], positions: { A: "affirmative" as const, B: "negative" as const }, first_speaker: "A" as const });
  const cases = [debate("1", "A", 2, say("one two three", "one")), debate("2", "B", 2, say("one", "one two")), debate("3", "B", 2, say("one two", "one two")), debate("4", "draw", 0, say("one", "one two"))];
  const b = baselines(cases, [], [{ name: "judge", measured: "own calls", verdicts: new Map([["1", "A"], ["2", "B"], ["3", "B"], ["4", "B"]].map(([id, verdict]) => [id, { verdict: verdict as "A", cost: 0, ms: 0 }])) }]);
  const of = (t: typeof b.two, name: string) => t.rows.find((r) => r.name === name)!.accuracy.value;
  it("ties share the credit", () => { expect(of(b.two, "Always longer writer")).toBeCloseTo(2.5 / 3); expect(of(b.two, "Always shorter writer")).toBeCloseTo(0.5 / 3); });
  it("draws are scored apart", () => { expect(of(b.three, "Always longer writer")).toBeCloseTo(2.5 / 4); expect(of(b.three, "Always a draw")).toBe(0.25); expect(b.three.rows.some((r) => r.name.startsWith("Most common"))).toBe(false); });
  it("errors removed", () => {
    expect(b.judgesThree[0]).toMatchObject({ strongest: { name: "Always longer writer" } });
    expect(b.judgesThree[0].improvement).toBeCloseTo(0.75 - 0.625); expect(b.judgesThree[0].errorReduction).toBeCloseTo((0.375 - 0.25) / 0.375);
  });
  it("warns when guessing works", () => { expect(b.warnings.some((w) => w.includes("longer writer"))).toBe(true); });
});

describe("time and money", () => {
  it("counts every attempt, and says when a cost is unknown", () => {
    const p = pair(debate("1", "A"), "A", 2, { wall_ms: 9000, calls: [call({ cost: 0.004, valid: false, problems: ["The answer is not valid JSON"], latency_ms: 4000 }), call({ attempt: 2, cost: 0.003, latency_ms: 4500 }), call({ role: "independent", cost: 0.001, latency_ms: 6000 })] });
    const q = pair(debate("2", "A"), null, null, { calls: [call({ cost: null, valid: false, error: "OpenAI took too long", latency_ms: 75_000 })] });
    const c = costs([p, q], acceptable), t = latency([p, q]);
    expect(c.total).toBeCloseTo(0.008); expect(c.retries).toBeCloseTo(0.003); expect(c.unknown).toBe(1); expect(c.perCorrect).toBeCloseTo(0.008);
    expect(t.standard).toMatchObject({ n: 1, p50: 9000 }); // two calls at once are never added up
    expect(t.rates["Timed out"]).toMatchObject({ n: 1, d: 4 }); expect(t.rates["Recovered after a bad answer"]).toMatchObject({ n: 1, d: 2 });
  });
  it("the owner's formulas", () => {
    const p = project(1000, { premium: 0.05, free: 30, paid: 150 }, 0.01);
    expect(p).toMatchObject({ debates: 18_000, judging: 180, revenue: 750, left: 570 }); expect(p.margin).toBeCloseTo(0.76); expect(p.perThousand).toBeCloseTo(180);
    const share = breakEven(30, 150, 0.01).share!;
    expect(share).toBeCloseTo(0.3 / (30 - 1.2));
    expect(project(1000, { premium: share, free: 30, paid: 150 }, 0.01).left).toBeCloseTo(0);
  });
  it("break-even that can't happen says so", () => {
    expect(breakEven(30, 5000, 0.01)).toMatchObject({ share: null, note: expect.stringMatching(/Impossible/) });
    expect(breakEven(150, 150, 1)).toMatchObject({ share: null, note: "Impossible: even if everyone paid" });
    expect(breakEven(30, 150, 0).share).toBe(0); expect(breakEven(30, 150, NaN).share).toBeNull();
  });
  it("escalation is an assumption added to the pair's cost", () => {
    const f = finance(0.006, 0.08)!;
    expect(f.escalation.find((e) => e.escalation === 0.1)!.perDebate).toBeCloseTo(0.014);
    expect(f.escalation.find((e) => e.escalation === 0.1)!.freeUserMax).toBeCloseTo(0.014 * 75);
    expect(finance(0.006, null)!.escalation[1].perDebate).toBeNull(); // no chief cost, no invented one
  });
});

describe("what only a reader can say", () => {
  const c = debate("1", "A", 2, { reference: { decisive_clashes: [{ id: "C1", description: "q", importance: "decisive", winner: "A", supporting_turns: [1] }], required_findings: [{ id: "F1", description: "f", critical: true }], prohibited_findings: [{ id: "P1", description: "p" }] } });
  const final = { ...scored([1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1]), clashes: [{ id: "K1", priority: "decisive" }] } as never;
  const p = pair(c, "A", 2, { final }), q = pair({ ...c, id: "2", family_id: "2" }, "A", 2, { final });
  const review = (over: Partial<Review> = {}): Review => ({
    item: itemId(p.row), reviewer: { id: "r", type: "human" }, reviewed_on: "2026-12-21", rubric_version: "1.0", final: false, alternative_route: null,
    clashes: [{ predicted_id: "K1", reference_id: "C1", valid: true, resolved_correctly: true }], required_findings: [{ id: "F1", result: "present" }], prohibited_findings: [{ id: "P1", used: false }], other_material_error: false, verdict_supported: true,
    evidence: { reviewed: 4, supporting: 3 }, attribution: { reviewed: 2, correct: 2 }, findings_reviewed: 10, hallucinations: [], feedback: { A: null, B: null }, manipulation: null, notes: "", ...over,
  });
  const read = (v?: Review) => reasoning([p, q], new Map(v ? [[v.item, v]] : []));
  it("without reviews there is no number", () => {
    const r = read();
    for (const m of [r.grounded, r.decisive.f1, r.required, r.evidence, feedback([p], new Map()).quality]) expect(m).toMatchObject({ value: null, missing: "not_reviewed" });
    expect(r.verdictChanging).toBeNull(); expect(r.coverage).toMatchObject({ n: 0, d: 2 });
  });
  it("a right verdict needs the right reasons", () => {
    expect(read(review()).grounded).toMatchObject({ value: 1, d: 1, excluded: 1 });
    for (const bad of [{ required_findings: [{ id: "F1", result: "absent" as const }] }, { prohibited_findings: [{ id: "P1", used: true }] }, { clashes: [{ predicted_id: "K1", reference_id: null, valid: true, resolved_correctly: null }] }, { verdict_supported: false }]) expect(read(review(bad)).grounded.value).toBe(0);
    expect(read(review({ required_findings: [{ id: "F1", result: "absent" }], alternative_route: { approved_by: "x", reason: "y" } })).grounded.value).toBe(1);
  });
  it("counts evidence and inventions", () => {
    const r = read(review({ hallucinations: [{ type: "invented_argument", severity: "verdict_changing", note: "" }] }));
    expect(r.evidence).toMatchObject({ n: 3, d: 4 }); expect(r.per100.value).toBe(10); expect(r.verdictChanging).toBe(1);
  });
});

describe("targets and the index", () => {
  const t = { id: "x", label: "x", op: ">=" as const, target: 0.9 }, many = (ok: number, n: number) => rate(Array.from({ length: n }, (_, i) => ({ family: String(i), ok: i < ok })));
  it("each status", () => {
    expect(assess(t, many(100, 100), 20)).toMatchObject({ state: "TARGET MET", supported: true });
    expect(assess(t, many(23, 25), 20)).toMatchObject({ state: "TARGET MET", supported: false }); // the interval reaches below 90%
    expect(assess(t, many(10, 25), 20).state).toBe("TARGET MISSED"); expect(assess(t, many(10, 10), 20)).toMatchObject({ state: "INSUFFICIENT EVIDENCE", observed: true });
    expect(assess(t, rate([]), 20).state).toBe("NOT MEASURED"); expect(assess({ ...t, target: 1, critical: true }, many(9, 10), 20).state).toBe("CRITICAL FAILURE");
  });
  it("a missing part is never made up for by the others", () => {
    const full = { "Verdict accuracy": 90, "Substantive reasoning": 80, "Victory margin": 70, "Criterion scoring": 60, "Feedback quality": 50, "Consistency and resistance": 100 };
    expect(composite(full, 0).score).toBeCloseTo(36 + 16 + 7 + 6 + 5 + 10);
    expect(composite({ ...full, "Feedback quality": null }, 1)).toMatchObject({ score: null, missing: ["Feedback quality"], blocked: true });
  });
});
