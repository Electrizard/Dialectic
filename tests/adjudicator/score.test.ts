import { describe, expect, it } from "vitest";
import { diagnosticScore, marginOf, marginView } from "../../supabase/functions/_shared/adjudicator/score.ts";
import { costOf, worstCaseCost } from "../../supabase/functions/_shared/adjudicator/pricing.ts";
import { adjudicate } from "../../supabase/functions/_shared/adjudicator/pipeline.ts";
import { publicJudgment } from "../../supabase/functions/_shared/adjudicator/publish.ts";
import { CRITERIA, type CompactJudgment, type FullJudgment, type Strength } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { CONFIG, FOUR, memoryStore, scripted } from "./helpers.ts";

const scores = (e: Strength | null, r: Strength | null, j: Strength | null, b: Strength | null, w: Strength | null, c: Strength | null) => ({
  engagement: { score: e }, reasoning: { score: r }, justification: { score: j }, burden_fulfillment: { score: b }, weighing: { score: w }, clarity: { score: c },
});
function found(win: Strength, lose: Strength, over: Partial<CompactJudgment["verdict"]> = {}, independent = false, burden: CompactJudgment["routes"]["B"]["burden"] = "partly_established") {
  const route = (strength: Strength) => ({ summary: "", strength, burden: "partly_established" as const, independent_route_survives: independent });
  return {
    routes: { A: route(win), B: { ...route(lose), burden } },
    verdict: { winner: "A" as const, decided_by: "comparative_weighing" as const, defeated_burden_of: null, advantage: "material" as const, decisive_turns: [1], decisive_quotes: [], ...over },
  };
}

describe("diagnostic score", () => {
  it("weights the criteria", () => {
    expect(diagnosticScore(scores(4, 4, 4, 4, 4, 4))).toBe(100);
    expect(diagnosticScore(scores(0, 0, 0, 0, 0, 0))).toBe(0);
    expect(diagnosticScore(scores(4, 0, 0, 0, 0, 0))).toBe(25);
    expect(diagnosticScore(scores(3, 2, 2, 3, 1, 4))).toBe(61);
  });
  it("leaves out what didn’t apply instead of counting it as zero", () => {
    expect(diagnosticScore(scores(null, 2, 2, 2, 2, 2))).toBe(50);
    expect(diagnosticScore(scores(null, null, null, null, null, null))).toBeNull();
  });
});

describe("margin", () => {
  it("follows the ordered rules", () => {
    expect(marginOf(found(3, 0))).toBe(4);
    expect(marginOf(found(2, 1, { defeated_burden_of: "B" }, false, "defeated"))).toBe(3);
    expect(marginOf(found(2, 1))).toBe(2);
    expect(marginOf(found(3, 1))).toBe(3);
    expect(marginOf(found(3, 2, { decided_by: "substantive_tiebreaker" }))).toBe(1);
    expect(marginOf(found(3, 2))).toBe(2);
    expect(marginOf(found(3, 3, { advantage: "limited" }))).toBe(1);
    expect(marginOf(found(3, 3, { winner: "draw" }))).toBe(0);
  });
  it("a defeated burden isn’t decisive while the loser keeps a credible route", () => {
    expect(marginOf(found(3, 3, { defeated_burden_of: "B" }, false, "defeated"))).toBe(2);
    expect(marginOf(found(2, 1, { defeated_burden_of: "B" }, true, "defeated"))).toBe(2);
  });
  it("a burden that was only never met isn’t a defeated one, whatever the verdict calls it", () => {
    for (const burden of ["not_established", "partly_established"] as const) {
      expect(marginOf(found(1, 1, { decided_by: "indispensable_burden", defeated_burden_of: "B" }, false, burden))).toBe(1);
      expect(marginOf(found(2, 1, { decided_by: "indispensable_burden", defeated_burden_of: "B" }, false, burden))).toBe(2);
    }
    expect(marginOf(found(1, 1, { decided_by: "indispensable_burden", defeated_burden_of: "B" }, false, "defeated"))).toBe(3);
  });
  it("a sole credible route is at least clear, however cautious the word for the advantage", () => {
    for (const win of [2, 3, 4] as const) for (const lose of [0, 1] as const) for (const advantage of ["limited", "material", "none"] as const) for (const decided_by of ["sole_credible_route", "comparative_weighing", "substantive_tiebreaker"] as const) {
      expect(marginOf(found(win, lose, { advantage, decided_by }))).toBeGreaterThanOrEqual(2);
    }
  });
  it("narrow needs a credible case on both sides, or none on either", () => {
    expect(marginOf(found(2, 2, { advantage: "limited" }))).toBe(1);
    expect(marginOf(found(4, 3, { decided_by: "substantive_tiebreaker" }))).toBe(1);
    expect(marginOf(found(1, 1, { decided_by: "indispensable_burden" }))).toBe(1);
  });
  it("an adequate case that wholly defeats the other is decisive; overwhelming needs a strong one", () => {
    expect(marginOf(found(2, 0, { advantage: "limited" }))).toBe(3);
    expect(marginOf(found(1, 0))).toBe(1);
    expect(marginOf(found(4, 0))).toBe(4);
  });
  it("never reads the scores: the same findings give the same margin, whoever is A or B", () => {
    const x = found(2, 1), swapped = { routes: { A: x.routes.B, B: x.routes.A }, verdict: { ...x.verdict, winner: "B" as const } };
    expect(marginOf(swapped)).toBe(marginOf(x));
  });
  it("maps to the scale, on the winner’s side", () => {
    expect(marginView(2, "B")).toEqual({ level: 2, label: "Clear victory", scale: { A: 35, B: 65 }, rotation_degrees: 9 });
    expect(marginView(4, "A")).toMatchObject({ scale: { A: 95, B: 5 }, rotation_degrees: 22 });
    expect(marginView(0, null)).toMatchObject({ scale: { A: 50, B: 50 }, rotation_degrees: 0 });
  });
});

describe("cost", () => {
  it("prices cached input separately and never guesses a price", () => {
    expect(costOf("gpt-6-luna", { input: 10_000, cached: 4_000, output: 2_000, reasoning: 1_000 })).toBeCloseTo(0.00164, 8);
    expect(costOf("gpt-6.2-sol", { input: 1_000, cached: 0, output: 1_000, reasoning: 0 })).toBeCloseTo(0.012, 8);
    expect(costOf("some-model", { input: 1, cached: 0, output: 1, reasoning: 0 })).toBeNull();
    expect(() => worstCaseCost("some-model", "x", 1)).toThrow(/price/);
  });
  it("the worst case is never below the real cost", () => {
    const body = "é".repeat(500); // 1,000 bytes
    expect(worstCaseCost("gpt-6-luna", body, 1000)).toBeCloseTo((1000 * 0.1 + 1000 * 0.5) / 1e6, 10);
  });
});

describe("scores never decide", () => {
  it("no combination of criterion scores changes the winner, the margin or the rating", async () => {
    const store = memoryStore(), d = FOUR;
    await adjudicate(d, { mode: "single", config: CONFIG, ask: scripted({ primary: [{ winner: "B" }], independent: [{ winner: "B" }] }).ask, store, timeLeft: () => Infinity });
    const base = store.calls.find((c) => c.role === "primary")!.output as FullJudgment, before = publicJudgment(d, base, marginOf(base), "single");
    const levels: Strength[] = [0, 1, 2, 3, 4];
    for (const a of levels) for (const b of levels) {
      const j = structuredClone(base);
      for (const k of CRITERIA) { j.criteria.A[k].score = a; j.criteria.B[k].score = b; }
      const after = publicJudgment(d, j, marginOf(j), "single");
      expect(after.result).toEqual(before.result);
      expect(after.result.winner).toBe("B");
      expect(after.rating).toEqual(before.rating);
      expect(after.players!.A.diagnostic_score).toBe(25 * a);
    }
  });
});
