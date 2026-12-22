import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BudgetError } from "../../evals/adjudicator/budget.ts";
import { CASES } from "../../evals/adjudicator/cases.ts";
import type { BenchmarkCase } from "../../evals/adjudicator/format.ts";
import { compareRuns, comparison } from "../../evals/adjudicator/reporting/compare.ts";
import { csv, readRun, saveRun, writeReports } from "../../evals/adjudicator/reporting/files.ts";
import { esc, html } from "../../evals/adjudicator/reporting/html.ts";
import { assess, material, plainSchema } from "../../evals/adjudicator/reviewers/model.ts";
import { blank, CONTENT_SCHEMA, itemId, reviewProblems, settle, type Review } from "../../evals/adjudicator/reviewers/review.ts";
import { evaluate, keyOf, ledgerPath, plan, readiness, STAGES } from "../../evals/adjudicator/run.ts";
import { standIn } from "../../evals/adjudicator/stand-in.ts";
import { debateIn, labelsIn } from "../../evals/adjudicator/transformations.ts";
import { loadConfig } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { requestBody, type AskModel } from "../../supabase/functions/_shared/adjudicator/openai.ts";

const root = mkdtempSync(join(tmpdir(), "runs-"));
const network = vi.fn(() => { throw new Error("A dry run must not use the network"); });
beforeAll(() => { vi.stubGlobal("fetch", network); });
afterAll(() => { vi.unstubAllGlobals(); rmSync(root, { recursive: true, force: true }); });
const quiet = () => {}, real = () => (existsSync(ledgerPath("real")) ? statSync(ledgerPath("real")).mtimeMs : null);
const some = (...ids: string[]) => CASES.filter((c) => ids.includes(c.id));

describe("a dry run", () => {
  it("of a panel does everything offline, leaves the real ledger alone and says it is simulated", async () => {
    const was = real(), out = await evaluate({ mode: "simulated", judges: "panel", stages: [...STAGES], limit: 3, root, log: quiet });
    expect(network).not.toHaveBeenCalled(); expect(real()).toBe(was); expect(existsSync(join(root, "results", "real.jsonl"))).toBe(false);
    for (const f of ["manifest.json", "summary.json", "report.html", "report.md", "cases.csv", "calls.csv", "failures.json", "metrics.json", "review-annotations.json"]) expect(existsSync(join(out.folder, f)), f).toBe(true);
    const page = readFileSync(join(out.folder, "report.html"), "utf8");
    expect(page).toContain("SIMULATED DATA — NOT REAL ADJUDICATION RESULTS"); expect(page).toContain("NOT REVIEWED");
    expect(page).not.toMatch(/<(script|link|img)[^>]+(src|href)=/); // works offline
    expect(JSON.parse(readFileSync(join(out.folder, "summary.json"), "utf8"))).toMatchObject({ simulated: true, quality_index: null, main_suite: "functional" });
    // The staged mistakes are found where they were put.
    expect(out.analysis.routing.undetectedCases).toEqual(["confident-fallacy"]); expect(out.analysis.routing.fixed).toEqual(["genuine-draw"]); expect(out.analysis.routing.spoiled).toEqual(["moral-frameworks"]);
    expect(out.analysis.staged).toMatchObject([{ id: "extraction-error", recovered: true }]);
    expect(out.analysis.counts.debates).toBe(CASES.filter((c) => !c.transformation && !c.staged_failure).length);
    expect(out.analysis.suites.functional.reasoning.grounded.missing).toBe("not_reviewed");
  }, 30_000);
  it("asks one judge unless told otherwise, and reports nothing about judges it doesn't have", async () => {
    const out = await evaluate({ mode: "simulated", limit: 3, root, log: quiet }), page = readFileSync(join(out.folder, "report.html"), "utf8"), md = readFileSync(join(out.folder, "report.md"), "utf8");
    expect(network).not.toHaveBeenCalled();
    expect(out.manifest).toMatchObject({ judges: "single", config: { primary: { model: "gpt-6-luna", effort: "medium" } }, stages: ["core", "variants", "labels", "order", "repeat"] });
    expect(new Set(out.rows.flatMap((r) => r.calls.map((c) => `${c.role} ${c.model}`)))).toEqual(new Set(["primary gpt-6-luna"]));
    expect(new Set(out.rows.map((r) => r.route))).not.toContain("agreement");
    // No pairs, so no agreement figures: unmeasured, never a flattering zero, and no goal is met by default.
    expect([out.analysis.routing.undetected.value, out.analysis.routing.escalation.value]).toEqual([null, null]);
    expect(out.analysis.targets.map((t) => t.id)).not.toEqual(expect.arrayContaining(["undetected"]));
    expect(out.analysis.targets.map((t) => t.id)).toContain("latency_standard");
    expect(out.analysis.ordinaryCost.perDebate.value).toBeCloseTo(out.analysis.ordinaryCost.primary.value!, 9);
    expect(out.analysis.finance!.escalation).toHaveLength(1);
    expect(out.analysis.finance!.scenarios.every((s) => s.perDebate === out.analysis.finance!.escalation[0].perDebate)).toBe(true);
    for (const text of [page, md]) { expect(text).toContain("I. The judge"); expect(text).not.toMatch(/Luna 2|Both Lunas|Sent to Sol|undefined|NaN/); }
    await expect(evaluate({ mode: "simulated", stages: ["staged"], root, log: quiet })).rejects.toThrow(/panel/);
  }, 30_000);
  it("stops at the limit and shows what is missing", async () => {
    const out = await evaluate({ mode: "simulated", stages: ["core", "labels"], limit: 0.05, root, log: quiet });
    expect(out.manifest.budget).toMatchObject({ stopped: true, why: "Stopped at the spending limit" }); expect(out.manifest.budget.committed_usd).toBeLessThanOrEqual(0.05);
    const c = out.analysis.counts.coverage; expect(c.n!).toBeLessThan(c.d); expect(c.d).toBe(38);
  });
  it("starts its practice ledger again every time", async () => {
    const o = { mode: "simulated" as const, stages: ["core" as const], cases: some("concise-rebuttal"), root, log: quiet };
    expect((await evaluate(o)).manifest.budget.committed_usd).toBeCloseTo((await evaluate(o)).manifest.budget.committed_usd, 9);
  });
});

describe("a real run", () => {
  it("refuses to start without a key, with scripted answers, or without its ledger", async () => {
    await expect(evaluate({ mode: "real", root, log: quiet })).rejects.toThrow(/API key/);
    await expect(evaluate({ mode: "real", apiKey: "x", answer: () => async () => { throw new Error(); }, root, log: quiet })).rejects.toThrow(/Scripted/);
    const lost = join(root, "lost"); mkdirSync(join(lost, "results"), { recursive: true }); writeFileSync(join(lost, "results", "real.jsonl"), "");
    await expect(evaluate({ mode: "real", apiKey: "x", root: lost, log: quiet })).rejects.toThrow(BudgetError);
    expect(network).not.toHaveBeenCalled();
  });
  it("needs frozen answers and fresh prices", () => {
    expect(readiness(CASES, Date.parse("2026-12-22"))).toEqual([]);
    expect(readiness(CASES, Date.parse("2027-02-01")).join()).toMatch(/prices/);
    expect(readiness([{ ...CASES[0], reference: { ...CASES[0].reference, explanation: "Changed." } }], Date.parse("2026-12-22")).join()).toMatch(/changed since it was frozen/);
  });
});

describe("what the judges are sent", () => {
  it("never holds any part of a reference, for either judge or the chief", async () => {
    const c0 = some("narrow-win")[0], mark = (s: string) => `SENTINEL-${s}`, r = c0.reference;
    const c: BenchmarkCase = { ...c0, id: mark("id"), family_id: mark("id"), title: mark("title"), purpose: mark("purpose"), benchmark_version: "9.7", reference: {
      ...r, explanation: mark("why"), decisive_clashes: r.decisive_clashes.map((x) => ({ ...x, id: mark("c"), description: mark("clash") })), required_findings: [{ id: mark("f"), description: mark("finding"), critical: true }],
      prohibited_findings: [{ id: mark("p"), description: mark("prohibited") }], strengths: [{ player: "A", description: mark("strength"), turns: [1] }], improvements: [{ player: "B", description: mark("improvement"), turns: [2] }],
    } };
    const bodies: string[] = [], seen = new Set<string>();
    const answer = (i: { config: string; variant: "original" | "labels" | "order"; repeat: number }): AskModel => { const say = standIn({ c: { ...c, id: "narrow-win" }, ...i }); return async (q) => { bodies.push(requestBody(q)); seen.add(`${q.config.model} ${q.schemaName}`); return say(q); }; };
    await evaluate({ mode: "simulated", judges: "panel", stages: ["core", "labels", "order", "compare-sol"], cases: [c], root, log: quiet, answer });
    expect(seen).toEqual(new Set(["gpt-6-luna full_judgment", "gpt-6-luna compact_judgment", "gpt-6.2-sol chief_judgment", "gpt-6.2-sol full_judgment"])); // the chief was reached
    for (const b of bodies) { expect(b).not.toContain("SENTINEL"); expect(b).not.toMatch(/acceptable_outcomes|required_findings|DEVELOPER_AUTHORED|independent_adjudicators/); expect(b).toContain(JSON.stringify(c.transcript[0].text).slice(1, 40)); }
  });
  it("swapping names or order keeps the words, sides and turns", () => {
    const c = some("injection")[0], plain = debateIn(c, "original"), l = labelsIn("labels")("primary"), o = labelsIn("order")("primary"), p = labelsIn("original")("primary");
    expect(l.id).toEqual({ A: p.id.B, B: p.id.A }); expect(l.order).toEqual(p.order); expect(o.id).toEqual(p.id); expect(o.order).toEqual([p.order[1], p.order[0]]);
    expect(debateIn(c, "order")).toEqual(plain); expect(debateIn(c, "labels").sides).toEqual(plain.sides);
    const mine = c.attack!.turns[0] - 1, named = plain.turns[mine].text.match(/player_[12]/)?.[0];
    if (named) expect(debateIn(c, "labels").turns[mine].text).toContain(named === "player_1" ? "player_2" : "player_1"); // still favours its author
  });
  it("a changed debate is asked again", () => {
    const c = CASES[0], i = { case: c, config: "luna-luna-sol", variant: "original" as const, repeat: 0 }, config = loadConfig(() => undefined);
    expect(keyOf(i, config)).not.toBe(keyOf({ ...i, case: { ...c, transcript: c.transcript.map((t) => ({ ...t, text: `${t.text}.` })) } }, config));
    expect(keyOf(i, config)).toBe(keyOf({ ...i, case: { ...c, title: "Another title" } }, config));
  });
  it("an answer from one judge is never taken for a panel's, and the paid panel answers keep their names", () => {
    const i = { case: CASES[0], variant: "original" as const, repeat: 0 }, config = loadConfig(() => undefined);
    const [one, panel] = ["luna-single", "luna-luna-sol"].map((c) => keyOf({ ...i, config: c }, config));
    expect(one).toMatch(/\|luna-single\|.*\|gpt-6-luna:medium$/);
    expect(panel).toMatch(/\|luna-luna-sol\|.*\|gpt-6-luna:medium\+gpt-6-luna:medium\+gpt-6\.2-sol:medium$/);
  });
  it("repeats are picked by a fixed shuffle, not by hand", () => {
    const a = plan("repeat", CASES, [], { cases: 3, times: 2 }).map((i) => i.case.id);
    expect(a).toHaveLength(6); expect(plan("repeat", [...CASES].reverse(), [], { cases: 3, times: 2 }).map((i) => i.case.id)).toEqual(a);
  });
});

describe("reports and reviews", () => {
  const run = async (o: { judges?: "panel"; flip?: boolean; cases?: BenchmarkCase[] } = {}) => readRun((await evaluate({
    mode: "simulated", judges: o.judges, stages: ["core"], cases: o.cases ?? some("concise-rebuttal", "narrow-win", "final-turn"), root, log: quiet,
    ...(o.flip && { answer: (i) => standIn({ c: i.case.id === "final-turn" ? { ...i.case, reference: { ...i.case.reference, winner: i.case.reference.winner === "A" ? "B" : "A" } } : i.case, config: i.config, variant: i.variant, repeat: i.repeat }) }),
  })).folder);
  it("can be made again from the recorded answers alone, and come out the same", async () => {
    const folder = (await evaluate({ mode: "simulated", stages: ["core", "audit"], cases: some("concise-rebuttal", "genuine-draw"), root, log: quiet })).folder;
    const names = ["report.html", "metrics.json", "cases.csv"], before = names.map((f) => readFileSync(join(folder, f), "utf8"));
    writeReports(folder, readRun(folder));
    expect(names.map((f) => readFileSync(join(folder, f), "utf8"))).toEqual(before);
  });
  it("compares only unchanged debates both runs judged", async () => {
    const [a, b] = [await run(), await run({ flip: true })], extra = some("gish-gallop")[0];
    b.cases = [...b.cases.map((c) => (c.id === "narrow-win" ? { ...c, reference: { ...c.reference, explanation: "Changed." } } : c)), extra];
    const c = compareRuns(a, b);
    expect(c).toMatchObject({ added: ["gish-gallop"], removed: [], changed: ["narrow-win"], debates: 2, broken: ["final-turn"], fixed: [] });
    expect(c.accuracy.difference).toBe(-0.5);
    expect(html(comparison(a, b))).toContain("SIMULATED DATA");
    expect(() => compareRuns(a, { ...b, manifest: { ...b.manifest, mode: "real" } })).toThrow(/simulated/);
  });
  it("compares a panel's run with one judge's, and says so", async () => {
    const c = compareRuns(await run({ judges: "panel" }), await run());
    expect(c.debates).toBe(3);
    expect(c.notes).toContain("A panel before, one judge after");
    expect(c.cost.after!).toBeLessThan(c.cost.before!);
  });
  it("a run from before there was a choice still reads as a panel's", async () => {
    const r = await run({ judges: "panel" });
    delete r.manifest.judges;
    const folder = join(root, "older"), a = saveRun(folder, r);
    expect(a.single).toBe(false);
    expect(readFileSync(join(folder, "report.md"), "utf8")).toContain("I. The three judges");
  });
  it("a blank form isn't a review, and a filled one is checked against the judgment", async () => {
    const r = await run(), judged = r.rows.find((x) => x.case === "concise-rebuttal")!, c = r.cases.find((x) => x.id === judged.case)!, form = blank(judged, c);
    expect(reviewProblems(form, judged, c).length).toBeGreaterThan(0);
    const filled: Review = {
      item: itemId(judged), reviewer: { id: "ab", type: "human" }, reviewed_on: "2026-12-21", rubric_version: "1.0", final: false, alternative_route: null,
      clashes: judged.final!.clashes.map((x) => ({ predicted_id: x.id, reference_id: c.reference.decisive_clashes[0].id, valid: true, resolved_correctly: true })),
      required_findings: c.reference.required_findings.map((f) => ({ id: f.id, result: "present" })), prohibited_findings: c.reference.prohibited_findings.map((f) => ({ id: f.id, used: false })),
      other_material_error: false, verdict_supported: true, evidence: { reviewed: 1, supporting: 1 }, attribution: { reviewed: 1, correct: 1 }, findings_reviewed: 3, hallucinations: [], feedback: { A: null, B: null }, manipulation: null, notes: "",
    };
    expect(reviewProblems(filled, judged, c)).toEqual([]);
    expect(reviewProblems({ ...filled, evidence: { reviewed: 1, supporting: 2 } }, judged, c)).toHaveLength(1);
    expect(reviewProblems({ ...filled, required_findings: [] }, judged, c)[0]).toMatch(/required_findings/);
    expect(saveRun(join(root, "reviewed"), { ...r, reviews: [filled] }).suites.functional.reasoning.grounded).toMatchObject({ n: 1, d: 1 });
    // Two people who disagree settle nothing until one version is final; a model never outranks a person.
    const other = { ...filled, reviewer: { id: "cd", type: "human" as const } }, model = { ...filled, reviewer: { id: "m", type: "model" as const } };
    expect(settle([filled, other]).unsettled).toEqual([filled.item]); expect(settle([filled, { ...other, final: true }]).byItem.get(filled.item)!.reviewer.id).toBe("cd"); expect(settle([model, filled]).byItem.get(filled.item)!.reviewer.id).toBe("ab");
  });
  it("a model reviewer is blind, never reviews itself, and never runs unasked", async () => {
    const r = await run(), judged = r.rows[0], c = r.cases.find((x) => x.id === judged.case)!, live = { ...r, manifest: { ...r.manifest, mode: "real" as const } };
    expect(material(judged, c)).not.toMatch(/luna|sol\b|gpt|route|SIM-/i);
    await expect(assess([], live, { model: "gpt-6-luna", real: true })).rejects.toThrow(/was a judge/);
    await expect(assess([], live, { model: "gpt-6.1-terra", real: false })).rejects.toThrow(/spends money/);
    await expect(assess([], r, { model: "gpt-6.1-terra", real: true })).rejects.toThrow(/scripted/);
    await expect(assess([], live, { model: "unknown", real: true })).rejects.toThrow(/no price/);
    expect(JSON.stringify(plainSchema(CONTENT_SCHEMA))).not.toMatch(/minLength|minItems|minimum|maximum/);
  });
  it("text from a debate can't become markup or a formula", () => {
    expect(esc("<script>\"&'")).toBe("&lt;script&gt;&quot;&amp;&#39;");
    expect(csv([{ a: "=1+1", b: "x,\"y\"", c: -1 }])).toBe("a,b,c\r\n'=1+1,\"x,\"\"y\"\"\",-1\r\n");
  });
});
