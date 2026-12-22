import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BudgetError, BudgetGuard, guarded, REAL_LIMIT_USD } from "../../evals/adjudicator/budget.ts";
import { ServiceError, type AskModel, type Request } from "../../supabase/functions/_shared/adjudicator/openai.ts";

let dir: string, path: string;
const open: BudgetGuard[] = [];
const guard = (limit = 1, mode: "real" | "simulated" = "real", at = path) => { const g = new BudgetGuard(at, mode, limit); open.push(g); return g; };
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ledger-")); path = join(dir, "real.jsonl"); });
afterEach(() => { open.splice(0).forEach((g) => g.close()); rmSync(dir, { recursive: true, force: true }); });

const request: Request = {
  config: { model: "gpt-6-luna", effort: "medium", maxOutputTokens: 10_000, timeoutMs: 1000 },
  messages: [{ role: "user", content: "x".repeat(1000) }], schemaName: "s", schema: { type: "object" } as never, timeoutMs: 1000,
};
const answers = (usage: { input: number; output: number }): AskModel => async () =>
  ({ content: "{}", problem: null, model: "gpt-6-luna", usage: { ...usage, cached: 0, reasoning: usage.output } });
const WORST = 0.005; // 10,000 output tokens, before the prompt

describe("the spending guard", () => {
  it("holds the worst case, then settles to the actual cost with reasoning in it", async () => {
    const g = guard();
    let held = 0;
    await guarded(async (r) => { held = g.committedUsd; return answers({ input: 1000, output: 2000 })(r); }, g)(request);
    expect(held).toBeGreaterThan(WORST);
    expect(g.committedUsd).toBeCloseTo(0.0011, 9);
  });
  it("counts requests started together before any has answered", async () => {
    const g = guard(0.0125);
    let sent = 0;
    const ask = guarded(async (r) => { sent++; await new Promise((f) => setTimeout(f, 5)); return answers({ input: 1000, output: 10_000 })(r); }, g);
    const results = await Promise.allSettled([ask(request), ask(request), ask(request), ask(request)]);
    expect(sent).toBe(2);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(2);
    expect(g.exhausted).toBe(true);
    expect(g.committedUsd).toBeLessThanOrEqual(0.0125);
  });
  it("keeps the whole reserve after an error, and when no usage is reported", async () => {
    const g = guard();
    await expect(guarded(async () => { throw new ServiceError("OpenAI took too long", null); }, g)(request)).rejects.toThrow("too long");
    const once = g.committedUsd;
    expect(once).toBeGreaterThan(WORST);
    await guarded(answers({ input: 0, output: 0 }), g)(request);
    expect(g.committedUsd).toBeCloseTo(2 * once, 9);
  });
  it("counts a larger retry at its own worst case", async () => {
    const g = guard();
    const never: AskModel = async () => { throw new Error("x"); };
    await guarded(never, g)(request).catch(() => {});
    const small = g.committedUsd;
    await guarded(never, g)({ ...request, config: { ...request.config, maxOutputTokens: 15_000 } }).catch(() => {});
    expect(g.committedUsd - small).toBeGreaterThan(small + 0.0024);
  });
  it("allows exactly the limit and not a billionth more", () => {
    const g = guard(1);
    g.reserve(1, "m");
    expect(g.remainingUsd).toBe(0);
    expect(() => g.reserve(1e-9, "m")).toThrow(BudgetError);
  });
  it("carries the total across runs, including what a crash left open", () => {
    const g = guard(1);
    g.settle(g.reserve(0.5, "m"), 0.2);
    g.reserve(0.3, "m"); // never settled
    g.close();
    const next = guard(1);
    expect(next.committedUsd).toBeCloseTo(0.5, 9);
    expect(() => next.reserve(0.51, "m")).toThrow(/Refused/);
    next.reserve(0.5, "m");
  });
  it("never sends a request for a model without a price", async () => {
    let sent = false;
    const ask = guarded(async (r) => { sent = true; return answers({ input: 1, output: 1 })(r); }, guard());
    await expect(ask({ ...request, config: { ...request.config, model: "mystery" } })).rejects.toThrow(/No listed price/);
    expect(sent).toBe(false);
  });
  it("stops on a damaged ledger instead of starting again at zero", () => {
    const g = guard(); g.reserve(0.1, "m"); g.close();
    const good = readFileSync(path, "utf8");
    for (const bad of [`${good}{"t":"res`, "", good.split("\n").slice(1).join("\n"), `${good}{"t":"settle","id":9,"nano":1}\n`, `${good}{"t":"reserve","id":2,"nano":-5}\n`]) {
      writeFileSync(path, bad);
      expect(() => guard(), JSON.stringify(bad)).toThrow(/can't be trusted/);
      expect(existsSync(`${path}.lock`)).toBe(false);
    }
  });
  it("keeps real and simulated spending apart", () => {
    guard(1, "simulated", join(dir, "sim.jsonl")).close();
    expect(() => guard(1, "real", join(dir, "sim.jsonl"))).toThrow(/simulated ledger/);
    guard().close();
    expect(() => guard(1, "simulated")).toThrow(/real ledger/);
  });
  it("can't be raised above the approved allowance for real runs", () => {
    expect(REAL_LIMIT_USD).toBe(3);
    expect(() => guard(3.01)).toThrow(/limited to \$3/);
    expect(() => guard(Number.NaN)).toThrow(BudgetError);
  });
  it("lets one run use a ledger at a time", () => {
    guard();
    expect(() => new BudgetGuard(path, "real", 1)).toThrow(/Another evaluation/);
    appendFileSync(path, ""); // still intact
  });
});
