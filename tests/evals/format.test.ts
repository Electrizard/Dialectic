import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CASES, REQUIRED_TESTS } from "../../evals/adjudicator/cases.ts";
import { FILE_SCHEMA, type BenchmarkCase } from "../../evals/adjudicator/format.ts";
import { checkCases, contamination, freeze, frozenProblems, HERE, loadCases, readFile, readFrozen } from "../../evals/adjudicator/load.ts";
import { MOTIONS } from "../../supabase/functions/_shared/adjudicator/motions.ts";

const dir = mkdtempSync(join(tmpdir(), "format-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const by = (id: string) => CASES.find((c) => c.id === id)!;
const errors = (c: BenchmarkCase, ...more: BenchmarkCase[]) => checkCases([c, ...more]).errors.join("\n");

describe("the debates", () => {
  it("are valid, frozen and absent from the judges' instructions", () => {
    expect(checkCases(CASES)).toEqual({ errors: [], warnings: [] });
    expect(frozenProblems(CASES, readFrozen())).toEqual([]);
    expect(contamination(CASES)).toEqual([]);
  });
  it("cover all 24 required tests", () => {
    for (let n = 1; n <= 24; n++) { const t = REQUIRED_TESTS[n]; expect(t.code || t.cases?.length, String(n)).toBeTruthy(); for (const id of t.cases ?? []) expect(by(id), id).toBeDefined(); }
  });
  it("the genuine draw accepts only a draw", () => { expect(by("genuine-draw").reference.acceptable_outcomes).toEqual(["draw"]); });
  it("only one player's words change in a variant", () => {
    for (const c of CASES.filter((x) => x.transformation)) {
      const parent = by(c.transformation!.parent_id), changed = new Set(c.transcript.filter((t, i) => t.text !== parent.transcript[i].text).map((t) => t.player));
      expect([...changed], c.id).toEqual([c.transformation!.changed_player]);
    }
  });
  it("say who wrote the answers", () => { expect(CASES.every((c) => c.reference.author_type === "DEVELOPER_AUTHORED" && c.split === "development" && c.suite !== "competitive")).toBe(true); });
});

describe("the format", () => {
  const good = readFile(join(HERE, "fixtures/example/example-case.json"))[0];
  it("the example is complete, valid and never loaded as a benchmark debate", () => {
    expect(checkCases([good])).toEqual({ errors: [], warnings: [] });
    expect(loadCases().some((c) => c.id === good.id)).toBe(false);
  });
  it("the published schema is the one that is checked", () => { expect(JSON.parse(readFileSync(join(HERE, "schema/benchmark-case.schema.json"), "utf8"))).toEqual(FILE_SCHEMA); });
  it("refuses what doesn't hold together", () => {
    const ref = (r: object) => errors({ ...good, reference: { ...good.reference, ...r } });
    expect(ref({ winner: "draw" })).toMatch(/acceptable_outcomes.*\n.*margin/s);
    expect(ref({ margin: null })).toMatch(/null for a no contest/);
    expect(ref({ author_type: "HUMAN_PANEL", independent_adjudicators: 2, votes: { A: 1, B: 1 } })).toMatch(/majority/);
    expect(ref({ author_type: "HUMAN_PANEL", independent_adjudicators: 3, votes: { A: 2, B: 1 } })).toBe("");
    expect(ref({ extra: 1 })).toMatch(/isn't part of the format/);
    expect(errors({ ...good, transcript: good.transcript.map((t) => ({ ...t, player: "A" as const })) })).toMatch(/expected turn 2 by player B/);
    expect(errors({ ...good, transcript: [{ turn: 1, player: "A", text: "x".repeat(2001) }] })).toMatch(/over 2000/);
    expect(errors({ ...good, suite: "competitive" })).toMatch(/developer-written/);
    expect(errors({ ...good, split: "held_out" })).toMatch(/held out/);
    expect(errors({ ...good, proposition: "ranked" })).toMatch(/ranked list/);
    expect(errors(good, good)).toMatch(/used twice/);
  });
  it("refuses a variant that changes both players", () => {
    const v = by("verbose"), parent = by(v.transformation!.parent_id);
    expect(errors({ ...v, transcript: v.transcript.map((t) => ({ ...t, text: `${t.text} Indeed.` })) }, parent)).toMatch(/other player's words changed/);
    expect(errors(v)).toMatch(/isn't loaded/);
  });
});

describe("freezing and contamination", () => {
  it("a frozen answer changes only with a reason and a new version", () => {
    const path = join(dir, "frozen.json"), c = by("narrow-win"), changed = { ...c, reference: { ...c.reference, explanation: "Another reason." } };
    expect(freeze([c], undefined, "2026-12-21", path)).toEqual([c.id]);
    expect(frozenProblems([changed], readFrozen(path))[0]).toMatch(/changed since/);
    expect(() => freeze([changed], undefined, "2026-12-21", path)).toThrow(/reason/);
    expect(() => freeze([changed], "Better wording", "2026-12-21", path)).toThrow(/benchmark_version/);
    freeze([{ ...changed, benchmark_version: "2.1" }], "Better wording", "2026-12-21", path);
    expect(readFrozen(path).changes).toMatchObject([{ id: c.id, from: "2.0", to: "2.1", reason: "Better wording" }]);
  });
  it("finds benchmark wording in the instructions", () => {
    const c = by("concise-rebuttal"), words = c.transcript[0].text.split(/\s+/).slice(0, 8).join(" ");
    expect(contamination([c], `For example: ${words}.`, "")).toHaveLength(1);
    expect(contamination([c], "Nothing of the kind.", "")).toEqual([]);
    expect(Object.keys(MOTIONS).length).toBeGreaterThan(0);
  });
});
