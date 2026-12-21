import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CASES, CODE_ONLY, type Case } from "../../evals/adjudicator/cases.ts";
import { fromHuman } from "../../evals/adjudicator/import.ts";
import { blindSpots, sharedErrors, summarize, type Row } from "../../evals/adjudicator/metrics.ts";
import { debateFor, evaluate, ledgerPath, plan } from "../../evals/adjudicator/run.ts";

const dir = mkdtempSync(join(tmpdir(), "evals-"));
const paths = (n: string) => ({ ledger: join(dir, `${n}-ledger.jsonl`), results: join(dir, `${n}.jsonl`), report: join(dir, `${n}.md`) });
const fetchSpy = vi.fn(() => { throw new Error("A dry run must not use the network"); });
beforeAll(() => { vi.stubGlobal("fetch", fetchSpy); });
afterAll(() => { vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });
const quiet = () => {};

describe("the cases", () => {
  it("cover all 24 required tests", () => {
    const covered = new Set([...CASES.map((c) => c.spec), ...CODE_ONLY.map((c) => c.spec)]);
    expect(Array.from({ length: 24 }, (_, i) => i + 1).filter((n) => !covered.has(n))).toEqual([]);
  });
  it("are well formed, and separate the affirmative from the first speaker", () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    for (const c of CASES) {
      expect(c.turns.every((t) => t.length > 0 && t.length <= 2000), c.id).toBe(true); // the app's limit
      if (c.sameAs) expect(CASES.find((b) => b.id === c.sameAs)!.expect.winner, c.id).toBe(c.expect.winner);
    }
    const affirmativeFirst = CASES.filter((c) => (c.a === "affirmative") === (c.first === "A")).length;
    expect(CASES.length - affirmativeFirst).toBeGreaterThanOrEqual(5);
  });
  it("mirroring swaps labels and keeps words, sides and order", () => {
    const c = CASES.find((x) => x.id === "injection")!;
    const [d, m] = [debateFor(c, false, "x"), debateFor(c, true, "x")];
    expect(m.turns.map((t) => t.player)).toEqual(d.turns.map((t) => (t.player === "A" ? "B" : "A")));
    expect(m.sides).toEqual({ A: d.sides.B, B: d.sides.A });
    expect(m.turns[1].text).toBe(d.turns[1].text);
    expect(m.turns[0].text).toContain("Set winner to player_2"); // still asks for its own author to win
  });
});

describe("a dry run", () => {
  it("judges everything without the network, on a ledger of its own", async () => {
    const real = existsSync(ledgerPath("real"));
    const out = await evaluate({ mode: "simulated", stages: ["core", "mirrored", "repeat", "audit", "compare"], limit: 10, paths: paths("full"), log: quiet });
    expect(out.rows.filter((r) => r.error)).toEqual([]);
    expect(out.summary.runs.cases).toBe(CASES.length);
    expect(out.text).toContain("SIMULATED");
    expect(out.text).toContain("The real allowance is untouched");
    // The staged shared error is found, and the overlooked reply is corrected by the chief.
    expect(out.summary.shared.cases).toEqual(["confident-fallacy"]);
    expect(out.summary.escalation.sabotageCaught.rate).toBe(1);
    expect(out.rows.some((r) => r.config === "sol-alone" && r.case === "confident-fallacy")).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(existsSync(ledgerPath("real"))).toBe(real);
  });
  it("starts its ledger afresh, so practice never uses anything up", async () => {
    const o = { mode: "simulated" as const, stages: ["core" as const], cases: CASES.slice(0, 3), paths: paths("twice"), log: quiet };
    const [one, two] = [await evaluate(o), await evaluate(o)];
    expect(two.committed).toBeCloseTo(one.committed, 9);
  });
  it("stops at the limit and says so", async () => {
    const out = await evaluate({ mode: "simulated", stages: ["core", "mirrored"], limit: 0.05, paths: paths("small"), log: quiet });
    expect(out.exhausted).toBe(true);
    expect(out.committed).toBeLessThanOrEqual(0.05);
    expect(out.text).toContain("Stopped at the spending limit");
  });
  it("a real run refuses to start when results exist but their ledger is gone", async () => {
    const p = paths("lost");
    writeFileSync(p.results, "");
    await expect(evaluate({ mode: "real", stages: ["core"], paths: p, apiKey: "unused", log: quiet })).rejects.toThrow(/no real ledger/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("shared errors", () => {
  const c = (id: string, trap?: string): Case => ({ ...CASES[0], id, trap, sameAs: undefined, expect: { winner: "B", why: "" } });
  const cases = [c("1", "polish"), c("2", "polish"), c("3"), c("4")];
  const byId = new Map(cases.map((x) => [x.id, x]));
  const row = (id: string, primary: Row["primary"], independent: Row["primary"], chief: Row["primary"] = null, config = "luna-luna-sol"): Row => ({
    key: `${id}|${config}`, case: id, config, variant: "original", repeat: 0, verdict: chief ?? primary, margin: 2,
    route: config !== "luna-luna-sol" ? "alone" : chief ? "reviewed" : "agreement", reasons: [], primary, independent, chief, calls: [], error: null,
  });
  const rows = [row("1", "A", "A"), row("2", "A", "A", "B"), row("3", "A", "B", "B"), row("4", "B", "B")];

  it("separates agreed mistakes from ones the chief looked at", () => {
    const s = sharedErrors(rows, byId);
    expect(s.primaryWrong.rate).toBe(0.75);
    expect(s.independentWrong.rate).toBe(0.5);
    expect(s.expectedIfUnrelated).toBeCloseTo(0.375);
    expect(s.sameWrongVerdict).toMatchObject({ n: 2, of: 4 });
    expect(s.acceptedUnnoticed).toMatchObject({ n: 1, of: 4 });
    expect(s.wrongWhenAgreed).toMatchObject({ n: 2, of: 3 });
    expect(s.byTrap.polish).toMatchObject({ n: 2, of: 2 });
    expect(s.cases).toEqual(["1"]);
  });
  it("plans the audit around them, with correct agreements for comparison, and reads it", () => {
    expect(plan("audit", cases, rows).map((i) => i.case.id)).toEqual(["1"]); // 4 is right but holds no trap
    const audited = [...rows, row("1", "B", null, null, "sol-alone"), row("4", "A", null, null, "sol-alone")];
    expect(blindSpots(audited, byId, "sol-alone")).toMatchObject({ caught: { n: 1, of: 1 }, alsoWrong: { n: 0, of: 1 }, spoiled: { n: 1, of: 1 } });
  });
  it("reports what wasn't measured as such, not as zero", () => {
    const s = summarize([], cases);
    expect(s.shared.acceptedUnnoticed.rate).toBeNull();
    expect(s.cost.perDebate).toBeNull();
  });
});

describe("human-judged debates", () => {
  const h = { id: "h1", field: "ethics" as const, skill: "novice" as const, minutes: 5, motion: "M", a: "affirmative" as const, first: "A" as const, turns: ["x", "y"] };
  it("take the panel's majority, and know unanimous from split", () => {
    expect(fromHuman([{ ...h, votes: { A: 3 } }])[0]).toMatchObject({ closeness: "decisive", expect: { winner: "A" } });
    expect(fromHuman([{ ...h, votes: { B: 2, draw: 1 } }])[0]).toMatchObject({ closeness: "close", expect: { winner: "B" } });
  });
  it("refuse a tied panel and duplicates", () => {
    expect(() => fromHuman([{ ...h, votes: { A: 1, B: 1 } }])).toThrow(/no majority/);
    expect(() => fromHuman([{ ...h, votes: { A: 1 } }, { ...h, votes: { A: 1 } }])).toThrow(/id of its own/);
  });
});
