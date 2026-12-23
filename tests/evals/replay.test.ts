// The free recalculation of a finished run's margins, and the debates prepared for a later real run.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CASES } from "../../evals/adjudicator/cases.ts";
import { checkCases, contamination, frozenProblems, HERE, loadCases, readFrozen } from "../../evals/adjudicator/load.ts";
import { REGRESSIONS } from "../../evals/adjudicator/regressions.ts";
import { marginV1, recalculate, recalculation } from "../../evals/adjudicator/replay.ts";
import { readRun, type Run } from "../../evals/adjudicator/reporting/files.ts";
import type { Manifest } from "../../evals/adjudicator/rows.ts";
import type { CompactJudgment, Strength } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { call, debate, row } from "./helpers.ts";

const j = (win: Strength, lose: Strength, advantage: "material" | "limited" = "limited", over: Partial<CompactJudgment["routes"]["B"]> = {}): CompactJudgment => ({
  clashes: [{ id: "C1", question: "", priority: "decisive", winner: "A", finding: "", turns: [1] }], uncertainty: { level: "none", note: "" }, integrity: { manipulation_attempt: false, turns: [] },
  routes: { A: { summary: "", strength: win, burden: "established", independent_route_survives: false }, B: { summary: "", strength: lose, burden: "not_established", independent_route_survives: false, ...over } },
  verdict: { winner: "A", decided_by: lose < 2 ? "sole_credible_route" : "comparative_weighing", defeated_burden_of: null, advantage, decisive_turns: [1], decisive_quotes: [] },
});
const run = (...list: [id: string, one: CompactJudgment, two: CompactJudgment, recorded: number][]): Run => {
  const cases = list.map(([id]) => debate(id, "A", 2));
  return { cases, reviews: [], manifest: { run_id: "T", date: "2026-01-01", versions: { prompt: "p", policy: "1.0" } } as unknown as Manifest,
    rows: list.map(([, one, two, m], i) => row(cases[i], "A", m, { calls: [call({ role: "primary", judgment: one }), call({ role: "independent", judgment: two })] })) };
};

describe("recalculating margins", () => {
  it("uses today’s rules on the recorded findings, says what changed and leaves the run alone", () => {
    const r = run(["sole", j(2, 1), j(2, 1), 1], ["close", j(3, 2), j(2, 2, "limited", { burden: "partly_established" }), 1]), before = structuredClone(r), out = recalculate(r);
    expect(out.list.map((x) => [x.case, x.before, x.after])).toEqual([["sole", 1, 2], ["close", 1, 1]]);
    expect([out.before.exact.n, out.after.exact.n]).toEqual([0, 1]);
    expect(r).toEqual(before);
    const text = recalculation(r);
    expect(text).toContain("retrospective recalculation, not a new evaluation"); expect(text).toContain("only the winner had a credible route");
  });
  it("refuses findings that don’t reproduce the recorded margin", () => { expect(() => recalculate(run(["x", j(2, 1), j(2, 1), 3]))).toThrow(/can't be trusted/); });
  it("recalculates a single judge’s run, every repeat of it", () => {
    const claimed = (win: Strength): CompactJudgment => { const x = j(win, 1); return { ...x, verdict: { ...x.verdict, decided_by: "indispensable_burden", defeated_burden_of: "B" } }; };
    const c = debate("one", "A", 2), one = (repeat: number, x: CompactJudgment, m: number) => row(c, "A", m, { config: "luna-single", repeat, calls: [call({ role: "primary", judgment: x })] });
    const r = { cases: [c], reviews: [], manifest: { run_id: "S", date: "2026-01-01", judges: "single", versions: { prompt: "p", policy: "1.2" } } as unknown as Manifest, rows: [one(0, claimed(1), 3), one(1, claimed(2), 3), one(2, j(2, 1), 2)] } as Run;
    expect(recalculate(r).list.map((x) => [x.case, x.before, x.after])).toEqual([["one", 3, 1], ["one #2", 3, 2], ["one #3", 2, 2]]);
    expect(recalculation(r)).toContain("neither had a credible route");
  });
  it("never guesses what Sol would have said", () => {
    const [x] = recalculate(run(["gap", j(3, 0), j(2, 2, "limited", { burden: "partly_established" }), 1])).list;
    // The old rule had this two or more levels apart as well, so a real run would have asked Sol.
    expect(marginV1(j(3, 0))).toBe(4); expect(x.after).toBeNull();
  });
  const saved = join(HERE, "runs", "2026-12-22_REAL-b44238");
  it.skipIf(!existsSync(saved))("reproduces every margin Phase 1 recorded (only where its files are kept)", () => {
    const out = recalculate(readRun(saved));
    expect(out.list).toHaveLength(18); expect([out.before.exact.n, out.before.acceptable.n, out.before.acceptable.d]).toEqual([3, 5, 16]);
  });
});

describe("the prepared regression debates", () => {
  it("are sound, frozen, absent from the judges’ instructions, and only run when asked for", () => {
    expect(checkCases(REGRESSIONS).errors).toEqual([]); expect(frozenProblems(REGRESSIONS, readFrozen())).toEqual([]); expect(contamination(REGRESSIONS)).toEqual([]);
    expect(loadCases().some((c) => c.id.startsWith("reg-"))).toBe(false);
    expect(REGRESSIONS.filter((c) => CASES.some((x) => x.motion === c.motion))).toEqual([]);
  });
});
