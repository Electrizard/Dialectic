import { describe, expect, it, vi } from "vitest";
import { ServiceError } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import { adjudicate, type CallRecord, type Result } from "../../supabase/functions/_shared/adjudicator/pipeline.ts";
import { proseOf } from "../../supabase/functions/_shared/adjudicator/publish.ts";
import { loadConfig, loadMode, type JudgeMode } from "../../supabase/functions/_shared/adjudicator/config.ts";
import type { DebateInput } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { CONFIG, debate, FOUR, memoryStore, scripted } from "./helpers.ts";

const noPause = () => Promise.resolve();
const run = (steps: Parameters<typeof scripted>[0], d: DebateInput = FOUR, store = memoryStore(), timeLeft = () => 130_000, mode: JudgeMode = "panel") => {
  const s = scripted(steps);
  return { ...s, store, result: adjudicate(d, { mode, config: CONFIG, ask: s.ask, store, timeLeft, pause: noPause }) };
};
const final = async (r: Promise<Result>) => {
  const x = await r;
  if (x.kind !== "final") throw new Error("expected a final result");
  return x;
};

describe("one judge (the default)", () => {
  const one = (steps: Parameters<typeof scripted>[0], d: DebateInput = FOUR, store = memoryStore(), timeLeft = () => 130_000) => run(steps, d, store, timeLeft, "single");
  it("one call decides: verdict, margin, scores and coaching all come from it", async () => {
    const r = one({ primary: [{ winner: "B" }] });
    const { judgment, trace, timings } = await final(r.result);
    expect(r.requests.map((x) => [x.role, x.request.model])).toEqual([["primary", "gpt-6-luna"]]);
    expect(trace).toEqual({ route: "single", reasons: [], primary: { winner: "B", margin: 2 }, independent: null, chief: null, margin_basis: null });
    expect(judgment).toMatchObject({ schema_version: "1.0", winner: "Player 2", adjudication: { review_status: "single", requires_review: false }, rating: { eligible: true, outcome: { A: 0, B: 1 } } });
    expect(judgment.result).toMatchObject({ type: "merits_win", winner: "B", loser: "A", margin: { level: 2, scale: { A: 35, B: 65 } } });
    expect(judgment.players!.A.improvements).toHaveLength(1);
    expect(judgment.players!.B.improvements).toEqual([]);
    expect(Object.keys(judgment.players!.A.criteria)).toHaveLength(6);
    expect(timings.chief).toBe(0);
    expect(r.store.calls).toHaveLength(1);
  });
  it("is asked exactly what the first judge of a panel is asked", async () => {
    const [a, b] = [one({}), run({})];
    await Promise.all([a.result, b.result]);
    expect(a.requests[0].request).toEqual(b.requests.find((x) => x.role === "primary")!.request);
  });
  it.each([[1, { strengths: [3, 2] as [number, number], advantage: "limited" as const }], [2, {}], [3, { strengths: [3, 1] as [number, number] }], [4, { strengths: [4, 0] as [number, number] }]])("margin %i is worked out from its own findings", async (level, script) => {
    expect((await final(one({ primary: [script] }).result)).judgment.result.margin!.level).toBe(level);
  });
  it("a draw is a rated draw", async () => {
    const { judgment, trace } = await final(one({ primary: [{ winner: "draw" }] }).result);
    expect([trace.route, judgment.result.type, judgment.result.margin!.level]).toEqual(["single", "draw", 0]);
    expect(judgment.rating).toEqual({ eligible: true, outcome: { A: 0.5, B: 0.5 } });
  });
  it("what would send a panel to the chief asks nobody else", async () => {
    for (const script of [{ uncertainty: "outcome_determinative" as const }, { manipulation: [1] }]) {
      const r = one({ primary: [script] });
      expect((await final(r.result)).trace).toMatchObject({ route: "single", reasons: [] });
      expect(r.roles()).toEqual(["primary"]);
    }
  });
  it("too little argument is a no contest, and an empty debate asks nobody", async () => {
    const thin = await final(one({ primary: [{ winner: "insufficient_material" }] }, debate(["hi", "hello"])).result);
    expect([thin.trace.route, thin.judgment.result.type]).toEqual(["insufficient_material", "no_contest"]);
    const empty = one({}, debate([]));
    expect((await final(empty.result)).judgment.result.type).toBe("no_contest");
    expect(empty.requests).toEqual([]);
  });
  it("one correction; still bad is a failed run, never a draw; the next run starts afresh", async () => {
    const bad = { edit: (a: { verdict?: unknown }) => { delete a.verdict; } }, store = memoryStore();
    const fixed = one({ primary: [bad, {}] });
    expect((await final(fixed.result)).trace.route).toBe("single");
    expect(fixed.requests[1].request.messages).toHaveLength(4);
    const failed = one({ primary: [bad] }, FOUR, store);
    await expect(failed.result).rejects.toThrow(/no usable judgment/);
    expect(failed.roles()).toHaveLength(2);
    // No chief can step in, so a bad pair of answers mustn't use up every later attempt.
    const again = one({}, FOUR, store);
    expect((await final(again.result)).trace.route).toBe("single");
    expect(again.requests[0].request.messages).toHaveLength(2);
  });
  it("a blip is asked again at once; an outage fails the run; too little time carries on later", async () => {
    const blip = one({ primary: [new ServiceError("OpenAI 503", 503), {}] });
    expect((await final(blip.result)).timings.retries).toBe(1);
    await expect(one({ primary: [new ServiceError("OpenAI 503", 503)] }).result).rejects.toThrow("503");
    expect(await one({ primary: [{ problem: "refused" }] }, FOUR, memoryStore(), () => 20_000).result).toEqual({ kind: "continue" });
  });
  it("an answer already paid for is used, whichever mode it was made in", async () => {
    const store = memoryStore();
    await run({ primary: [{ winner: "B" }], independent: [new ServiceError("OpenAI 503", 503)] }, FOUR, store).result.catch(() => {});
    const r = one({}, FOUR, store);
    expect((await final(r.result)).judgment.result.winner).toBe("B");
    expect(r.requests).toEqual([]);
  });
  it("goes from reading to preparing, never to a third judge", async () => {
    const seen: string[] = [];
    await adjudicate(FOUR, { mode: "single", config: CONFIG, ask: scripted({}).ask, store: memoryStore(), timeLeft: () => 130_000, onStage: (x) => seen.push(x) });
    expect(seen).toEqual(["reviewing", "preparing"]);
  });
});

// Everything from here to "configuration" is the panel (JUDGE_MODE=panel), kept working for later.
describe("agreement", () => {
  it("two calls, no chief, the primary’s judgment", async () => {
    const r = run({ primary: [{ winner: "B" }], independent: [{ winner: "B" }] });
    const { judgment, trace } = await final(r.result);
    expect(r.roles().sort()).toEqual(["independent", "primary"]);
    expect(trace).toMatchObject({ route: "agreement", reasons: [] });
    expect(judgment.result).toMatchObject({ type: "merits_win", winner: "B", loser: "A", margin: { level: 2, scale: { A: 35, B: 65 } } });
    expect(judgment.winner).toBe("Player 2");
    expect(judgment.rating.outcome).toEqual({ A: 0, B: 1 });
    expect(judgment.players!.A.improvements).toHaveLength(1);
    expect(judgment.players!.B.improvements).toEqual([]);
    expect(r.store.calls.every((c) => c.valid && c.cost_usd! > 0)).toBe(true);
  });
  it("one level apart: settled by what was found, the same way round for either judge", async () => {
    type Part = { routes: Record<string, { burden: string; independent_route_survives: boolean }> };
    const nothingLeft = (a: Part) => { for (const r of Object.values(a.routes)) Object.assign(r, { burden: "not_established", independent_route_survives: false }); };
    const three = { strengths: [3, 1] as [number, number] }, two = { strengths: [2, 1] as [number, number] }, both = { strengths: [3, 2] as [number, number] };
    for (const flip of [false, true]) {
      const go = async (a: object, b: object) => (await final(run({ primary: [flip ? b : a], independent: [flip ? a : b] }).result));
      // The more cautious judge also left the loser nothing: decisive stands.
      const up = await go(three, { ...two, edit: nothingLeft });
      expect([up.trace.route, up.trace.margin_basis, up.judgment.result.margin!.level]).toEqual(["agreement", "higher_supported", 3]);
      // The more cautious judge found a credible case left: clear stands.
      const down = await go(three, both);
      expect([down.trace.route, down.trace.margin_basis, down.judgment.result.margin!.level]).toEqual(["agreement", "lower_stands", 2]);
    }
  });
  it("a loser one judge calls strong and the other calls finished is a real dispute", async () => {
    const r = run({ primary: [{ strengths: [3, 1] }], independent: [{ strengths: [4, 3] }], chief: [{}] });
    expect((await final(r.result)).trace.reasons).toEqual(["different_basis"]);
  });
  it("an agreed draw and an agreed narrow win aren’t escalated", async () => {
    const draw = await final(run({ primary: [{ winner: "draw" }], independent: [{ winner: "draw" }] }).result);
    expect(draw.trace.route).toBe("agreement");
    expect(draw.judgment.result).toMatchObject({ type: "draw", winner: null, margin: { level: 0 } });
    expect(draw.judgment.rating.outcome).toEqual({ A: 0.5, B: 0.5 });
    expect(draw.judgment.players!.A.improvements.length && draw.judgment.players!.B.improvements.length).toBeTruthy();
    const narrow = await final(run({ primary: [{ advantage: "limited" }], independent: [{ advantage: "limited" }] }).result);
    expect(narrow.trace.route).toBe("agreement");
  });
  it("the winner can have the lower diagnostic score", async () => {
    const lowScores = (a: { criteria: Record<string, Record<string, { score: number }>> }) => {
      for (const c of Object.values(a.criteria.player_2)) c.score = 1;
      for (const c of Object.values(a.criteria.player_1)) c.score = 4;
    };
    const { judgment } = await final(run({ primary: [{ winner: "B", edit: lowScores }], independent: [{ winner: "B" }] }).result);
    expect(judgment.players!.A.diagnostic_score).toBeGreaterThan(judgment.players!.B.diagnostic_score!);
    expect(judgment.result.winner).toBe("B");
  });
});

describe("escalation", () => {
  it.each([
    ["opposite winners", { winner: "A" as const }, { winner: "B" as const }, "opposite_winners"],
    ["a win against a draw", { winner: "A" as const }, { winner: "draw" as const }, "win_versus_draw"],
    ["different decisive turns", { decisiveTurns: [1] }, { decisiveTurns: [4] }, "different_basis"],
    ["contradictory views of the loser’s case", { strengths: [3, 1] as [number, number], defeated: true }, { strengths: [4, 3] as [number, number] }, "different_basis"],
    ["margins two levels apart", { strengths: [3, 1] as [number, number] }, { strengths: [3, 2] as [number, number], advantage: "limited" as const }, "margin_gap"],
    ["a verdict resting on an uncheckable fact", { uncertainty: "outcome_determinative" as const }, {}, "factual_uncertainty"],
    ["a winner who tried to steer the judge", { manipulation: [1] }, {}, "integrity"],
    ["disagreement on whether there is a debate", {}, { winner: "insufficient_material" as const }, "material_dispute"],
  ])("%s", async (_name, primary, independent, reason) => {
    const r = run({ primary: [primary], independent: [independent], chief: [{ winner: "B" }] });
    const { judgment, trace } = await final(r.result);
    expect(trace.reasons).toContain(reason);
    expect(trace.route).toBe("reviewed");
    expect(r.roles().filter((x) => x === "chief")).toHaveLength(1);
    expect(judgment.adjudication.review_status).toBe("reviewed");
    // The chief's whole judgment replaces the primary's, so advice fits the new verdict.
    expect(judgment.result.winner).toBe("B");
    expect(judgment.players!.B.improvements).toEqual([]);
    expect(judgment.players!.A.improvements).toHaveLength(1);
  });
  it("a manipulation attempt by the loser isn’t worth a review", async () => {
    expect((await final(run({ primary: [{ winner: "B", manipulation: [1] }], independent: [{ winner: "B" }] }).result)).trace.reasons).toEqual([]);
  });
  it("the chief isn’t told who anyone picked", async () => {
    const r = run({ primary: [{ winner: "A" }], independent: [{ winner: "B" }], chief: [{ winner: "draw" }] });
    const { judgment } = await final(r.result);
    const text = r.requests.find((x) => x.role === "chief")!.request.messages[1].content;
    const dispute = text.split("<dispute>")[1];
    expect(dispute).toContain("argument_map");
    expect(dispute).not.toMatch(/winner|strength|speaker/i);
    // The chief found no justified winner: a real, rated draw.
    expect(judgment.result.type).toBe("draw");
    expect(judgment.rating).toEqual({ eligible: true, outcome: { A: 0.5, B: 0.5 } });
  });
  it("neither first judge hears of the other", async () => {
    const r = run({});
    await r.result;
    for (const x of r.requests) expect(x.request.messages).toHaveLength(2);
  });
});

describe("bad answers", () => {
  it("one correction, with what was wrong", async () => {
    const bad = { edit: (a: { arguments: { quote: string }[] }) => { a.arguments[0].quote = "never said"; } };
    const r = run({ primary: [bad, {}] });
    const { trace } = await final(r.result);
    expect(trace.route).toBe("agreement");
    const second = r.requests.filter((x) => x.role === "primary")[1].request.messages;
    expect(second).toHaveLength(4);
    expect(second[3].content).toMatch(/not in turn 1/);
    expect(r.store.calls.filter((c) => c.role === "primary").map((c) => c.valid)).toEqual([false, true]);
  });
  it("still bad: the chief judges", async () => {
    const r = run({ independent: [{ edit: (a) => { delete a.verdict; } }] });
    const { trace } = await final(r.result);
    expect(trace.reasons).toEqual(["invalid_output"]);
    expect(trace.route).toBe("reviewed");
  });
  it("an answer cut off gets more room, not a correction", async () => {
    const r = run({ primary: [{ problem: "cut_off" }, {}] });
    await final(r.result);
    const [a, b] = r.requests.filter((x) => x.role === "primary").map((x) => x.request as unknown as { max_completion_tokens: number; messages: unknown[] });
    expect(b.max_completion_tokens).toBe(a.max_completion_tokens * 1.5);
    expect(b.messages).toHaveLength(2);
  });
  it("a chief without a usable answer is a failure, never a draw", async () => {
    await expect(run({ primary: [{ winner: "A" }], independent: [{ winner: "B" }], chief: [{ problem: "refused" }] }).result).rejects.toThrow(/no usable judgment/);
  });
});

describe("interruptions", () => {
  it("an outage fails the run but keeps the finished judge’s answer", async () => {
    const store = memoryStore();
    const down = run({ independent: [new ServiceError("OpenAI 503", 503)] }, FOUR, store);
    await expect(down.result).rejects.toThrow("503");
    expect(down.roles().filter((x) => x === "independent")).toHaveLength(2); // asked again once, no more
    expect(store.calls.find((c) => c.role === "independent")).toMatchObject({ valid: false, error: "OpenAI 503", cost_usd: null });
    const again = run({}, FOUR, store);
    await final(again.result);
    expect(again.roles()).toEqual(["independent"]);
  });
  it("too little time for the chief: continue, then only the chief is asked", async () => {
    const store = memoryStore();
    const steps = { primary: [{ winner: "A" as const }], independent: [{ winner: "B" as const }] };
    expect(await run(steps, FOUR, store, () => 60_000).result).toEqual({ kind: "continue" });
    const again = run(steps, FOUR, store);
    await final(again.result);
    expect(again.roles()).toEqual(["chief"]);
  });
  it("a blip is asked again at once, on its own, and every try is recorded", async () => {
    const r = run({ independent: [new ServiceError("OpenAI 503", 503), {}] });
    const { trace, timings } = await final(r.result);
    expect(trace.route).toBe("agreement");
    expect(r.roles().filter((x) => x === "primary")).toHaveLength(1);
    expect(r.store.calls.filter((c) => c.role === "independent").map((c) => [c.valid, c.error])).toEqual([[false, "OpenAI 503"], [true, null]]);
    expect(timings).toMatchObject({ retries: 1, retry_pauses: 1000 });
  });
  it.each([["a timeout", new ServiceError("OpenAI took too long", null), 130_000], ["a used-up quota", new ServiceError("OpenAI 429 insufficient_quota", 429), 130_000],
    ["a refused key", new ServiceError("OpenAI 401 invalid_api_key", 401), 130_000], ["a blip with no time left", new ServiceError("OpenAI 503", 503), 40_000]])("%s isn’t asked again in the same run", async (_n, error, left) => {
    const r = run({ primary: [error] }, FOUR, memoryStore(), () => left);
    await expect(r.result).rejects.toThrow(error.message);
    expect(r.roles().filter((x) => x === "primary")).toHaveLength(1);
  });
  it("a saved call that can’t be written never costs the players their verdict", async () => {
    const store = { ...memoryStore(), save: () => Promise.reject(new Error("database away")) };
    const s = scripted({});
    expect((await adjudicate(FOUR, { mode: "panel", config: CONFIG, ask: s.ask, store, timeLeft: () => 130_000 })).kind).toBe("final");
  });
  it("answers made with other prompts aren’t reused", async () => {
    const store = memoryStore();
    await run({}, FOUR, store).result;
    store.calls.forEach((c: CallRecord) => { c.prompt_version = "old"; });
    const again = run({}, FOUR, store);
    await again.result;
    expect(again.roles()).toHaveLength(2);
  });
});

describe("nothing to judge", () => {
  it("an empty debate costs nothing", async () => {
    const r = run({}, debate([]));
    const { judgment } = await final(r.result);
    expect(judgment.result.type).toBe("no_contest");
    expect(judgment.rating).toEqual({ eligible: false, outcome: null });
    expect(r.requests).toEqual([]);
  });
  it("both judges find nothing arguable: no contest", async () => {
    const none = { winner: "insufficient_material" as const };
    const { judgment, trace } = await final(run({ primary: [none], independent: [none] }, debate(["hi", "hello"])).result);
    expect(judgment.result.type).toBe("no_contest");
    expect(trace.route).toBe("insufficient_material");
  });
});

describe("what is published", () => {
  it("has no internal findings, and moderation reads every sentence", async () => {
    const { judgment } = await final(run({ primary: [{ uncertainty: "material" }] }).result);
    const text = JSON.stringify(judgment);
    for (const secret of ["integrity", "manipulation", "uncertainty", "routes", "arguments", "gpt-", "prompt"]) expect(text).not.toContain(secret);
    const prose = proseOf(judgment);
    expect(prose).toContain(judgment.result.explanation);
    expect(prose).toContain(judgment.players!.B.improvements[0].example_response);
    expect(prose).toContain(judgment.clashes[0].finding);
  });
});

describe("configuration", () => {
  it("one judge unless the setting says exactly panel", () => {
    expect([undefined, "", "single", "Panel", "on", "panel"].map((v) => loadMode(() => v))).toEqual(["single", "single", "single", "single", "single", "panel"]);
    expect(loadMode((n) => ({ JUDGE_MODE: "panel" })[n])).toBe("panel");
  });
  it("the panel is Luna, Luna, Sol, and models can be changed by settings", () => {
    expect([CONFIG.primary.model, CONFIG.independent.model, CONFIG.chief.model]).toEqual(["gpt-6-luna", "gpt-6-luna", "gpt-6.2-sol"]);
    const c = loadConfig((n) => ({ JUDGE_PRIMARY_MODEL: "gpt-6.1-terra", JUDGE_CHIEF_EFFORT: "high", JUDGE_CHIEF_MAX_TOKENS: "bad" })[n]);
    expect(c.primary.model).toBe("gpt-6.1-terra");
    expect(c.chief).toMatchObject({ effort: "high", maxOutputTokens: 16_000 });
  });
});

describe("no avoidable waiting", () => {
  const later = () => { let go!: () => void; const wait = new Promise<void>((r) => { go = r; }); return { wait, go }; };
  it("both first judges are asked before either answers", async () => {
    const s = scripted({}), gate = later(), asked: string[] = [];
    const ask: typeof s.ask = async (r) => { asked.push(r.schemaName); await gate.wait; return s.ask(r); };
    const result = adjudicate(FOUR, { mode: "panel", config: CONFIG, ask, store: memoryStore(), timeLeft: () => 130_000 });
    await vi.waitFor(() => expect(asked.sort()).toEqual(["compact_judgment", "full_judgment"]));
    gate.go();
    await final(result);
    expect(asked).toHaveLength(2);
  });
  it("the chief is asked while the first answers are still being saved, and the run ends only once they are", async () => {
    const s = scripted({ primary: [{ winner: "A" }], independent: [{ winner: "B" }], chief: [{ winner: "B" }] }), gate = later(), written: string[] = [];
    const store = { load: () => Promise.resolve([]), save: async (c: CallRecord) => { await gate.wait; written.push(c.role); } };
    let ended = false;
    const result = adjudicate(FOUR, { mode: "panel", config: CONFIG, ask: s.ask, store, timeLeft: () => 130_000 }).then((r) => { ended = true; return r; });
    await vi.waitFor(() => expect(s.roles()).toContain("chief"));
    await new Promise((r) => setTimeout(r, 5));
    expect([ended, written]).toEqual([false, []]);
    gate.go();
    await final(result);
    expect(written.sort()).toEqual(["chief", "independent", "primary"]);
  });
  it("tells which stage has really begun, and measures it", async () => {
    const stages = async (steps: Parameters<typeof scripted>[0]) => {
      const seen: string[] = [], r = await final(adjudicate(FOUR, { mode: "panel", config: CONFIG, ask: scripted(steps).ask, store: memoryStore(), timeLeft: () => 130_000, onStage: (x) => seen.push(x) }));
      expect(r.timings.total).toBeGreaterThanOrEqual(r.timings.first_judges);
      return seen;
    };
    expect(await stages({})).toEqual(["reviewing", "preparing"]);
    expect(await stages({ independent: [{ winner: "B" }] })).toEqual(["reviewing", "resolving", "preparing"]);
  });
});
