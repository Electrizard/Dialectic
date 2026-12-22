import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { requestBody, type Request } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import { loadConfig } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { checkCases } from "../../evals/adjudicator/load.ts";
import { readPack, scored, scoreReport, seats, toCases, type Answer, type Blind } from "../../evals/adjudicator/pack.ts";
import { evaluate, judgeItem } from "../../evals/adjudicator/run.ts";
import { PRODUCTION } from "../../evals/adjudicator/rows.ts";
import { standIn } from "../../evals/adjudicator/stand-in.ts";

const other = { Affirmative: "Negative", Negative: "Affirmative" } as const;
const range = Object.fromEntries(["Engagement", "Reasoning", "Justification", "Burden Fulfillment", "Weighing", "Clarity"].map((k) => [k, [2, 3] as [number, number]]));
/** Invented for these tests: nothing from the real benchmark belongs in the repository. */
const debate = (i: number): [Blind, Answer] => {
  const opener = i % 2 ? "Affirmative" : "Negative", winner = i % 3 === 0 ? "Draw" : i % 3 === 1 ? "Affirmative" : "Negative";
  return [
    { id: `test-${i}`, motion: `Is test number ${i} useful?`, turns: [0, 1, 2, 3].map((t) => ({ side: t % 2 ? other[opener] : opener, text: `  Odd "text" <b> number ${i}.${t}\n` })) },
    {
      category: "Education", level: "Beginner", winner, margin: winner === "Draw" ? "Draw" : "Clear", acceptableMargins: winner === "Draw" ? ["Draw"] : ["Clear", "Narrow"], decisiveClash: `SECRET clash ${i}`, referenceReasoning: `SECRET why ${i}`,
      requiredFindings: [`SECRET clash ${i}`, `SECRET finding ${i}`], prohibitedFindings: [`SECRET error ${i}`], criteriaRanges: { Affirmative: range, Negative: range }, characters: { Affirmative: 50, Negative: 40 }, reviewPriority: winner === "Draw" ? "high" : "normal",
    },
  ];
};
const list = Array.from({ length: 8 }, (_, i) => debate(i)), pack = { blind: list.map(([b]) => b), answers: Object.fromEntries(list.map(([b, a]) => [b.id, a])) };

describe("the independent benchmark's files", () => {
  it("refuses a file that isn't as signed", () => {
    const dir = mkdtempSync(join(tmpdir(), "pack-")), files = { "blind.json": JSON.stringify(pack.blind), "references.json": JSON.stringify(pack.answers), "distribution.json": "{}", "README.md": "x" };
    for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
    writeFileSync(join(dir, "SHA256SUMS.txt"), Object.entries(files).map(([name, text]) => `${createHash("sha256").update(text).digest("hex")}  ${name}\n`).join(""));
    expect(readPack(dir)).toEqual(pack);
    writeFileSync(join(dir, "blind.json"), files["blind.json"].replace("Odd", "Even"));
    expect(() => readPack(dir)).toThrow(/blind.json doesn't match/);
  });
  it("keeps every word and its order, and fits the benchmark format", () => {
    const cases = toCases(pack);
    expect(checkCases(cases).errors).toEqual([]);
    cases.forEach((c, i) => {
      const b = pack.blind[i], a = pack.answers[c.id];
      expect(c.motion).toBe(b.motion);
      expect(c.transcript.map((t) => ({ side: c.positions[t.player] === "affirmative" ? "Affirmative" : "Negative", text: t.text }))).toEqual(b.turns);
      expect(c.reference.winner === "draw" ? "Draw" : c.positions[c.reference.winner as "A"] === "affirmative" ? "Affirmative" : "Negative").toBe(a.winner);
      expect(c).not.toHaveProperty("motion_type");
      expect(c).not.toHaveProperty("time_control_minutes");
    });
  });
  it("seats the players so that neither seat wins more often", () => {
    const big = Array.from({ length: 24 }, (_, i) => debate(i)), cases = toCases({ blind: big.map(([b]) => b), answers: Object.fromEntries(big.map(([b, a]) => [b.id, a])) });
    const wins = (w: string) => cases.filter((c) => c.reference.winner === w).length;
    expect(wins("A")).toBe(wins("B"));
    expect(cases.filter((c) => c.positions.A === "affirmative")).toHaveLength(12);
    expect(seats(pack)).toEqual(seats({ ...pack, blind: [...pack.blind].reverse() }));
  });
  it("sends the judges no part of an answer, no id and no subject", async () => {
    const sent: string[] = [], config = loadConfig(() => undefined);
    for (const c of toCases(pack)) {
      const send = standIn({ c, config: PRODUCTION, variant: "original", repeat: 0 });
      await judgeItem({ case: c, config: PRODUCTION, variant: "original", repeat: 0 }, config, (r: Request) => { sent.push(requestBody(r)); return send(r); });
    }
    expect(sent.length).toBeGreaterThanOrEqual(16);
    expect(sent.join()).not.toMatch(/SECRET|test-\d|Education|held_out/);
  });
  it("scores margins only with the right verdict, and names what is missing", async () => {
    const cases = toCases(pack), out = await evaluate({ mode: "simulated", stages: ["core"], cases, root: mkdtempSync(join(tmpdir(), "pack-run-")), log: () => {} });
    const rows = out.rows.filter((r) => r.case !== "test-7").map((r) => (r.case === "test-1" ? { ...r, verdict: r.verdict === "A" ? "B" as const : "A" as const, margin: 2 } : r));
    const s = new Map(scored(pack, rows, cases).map((x) => [x.id, x]));
    expect(s.get("test-1")).toMatchObject({ verdict: "Negative", margin: "Clear", right: false, exact: false, acceptable: false });
    expect(s.get("test-3")).toMatchObject({ verdict: "Draw", right: true, exact: true });
    expect(s.get("test-7")).toMatchObject({ verdict: null, right: false });
    const text = scoreReport(pack, { manifest: out.manifest, cases, rows, reviews: [] });
    expect(text).toContain("| Correct verdict, over all | 6 of 8 (75%) |");
    expect(text).toContain("- test-7: not judged");
    expect(text).toContain("SIMULATED");
  });
});
