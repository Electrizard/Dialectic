// Judges the benchmark debates with the production pipeline and saves everything in a run folder.
//
//   npm run eval:judge             a dry run: scripted answers, nothing is sent, nothing is spent
//   npm run eval:judge -- --real   asks OpenAI and spends money, within the cumulative $3 ledger
//   --judges panel                 the two Lunas and Sol, instead of the single judge players get
//
// See README.md for the other options.
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig, loadMode, VERSIONS, type JudgeConfig, type JudgeMode, type RoleConfig } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { openaiClient, requestBody, ServiceError, type AskModel, type Request } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import { adjudicate, type CallRecord, type CallStore } from "../../supabase/functions/_shared/adjudicator/pipeline.ts";
import { motionFor } from "../../supabase/functions/_shared/adjudicator/motions.ts";
import { idsOf, userMessage } from "../../supabase/functions/_shared/adjudicator/prepare.ts";
import { costOf, PRICES_CHECKED } from "../../supabase/functions/_shared/adjudicator/pricing.ts";
import { correction, systemPrompt } from "../../supabase/functions/_shared/adjudicator/prompts.ts";
import { fullSchema } from "../../supabase/functions/_shared/adjudicator/schemas.ts";
import { marginOf } from "../../supabase/functions/_shared/adjudicator/score.ts";
import type { DebateInput, FullJudgment } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { readFull } from "../../supabase/functions/_shared/adjudicator/validate.ts";
import { roleOf } from "../../tests/adjudicator/fake.ts";
import { BudgetError, BudgetGuard, guarded, REAL_LIMIT_USD, type Mode } from "./budget.ts";
import { isDerived, isOriginal, isStaged, type BenchmarkCase, type Outcome } from "./format.ts";
import { checkCases, contamination, frozenProblems, HERE, inputHash, loadCases, readFrozen } from "./load.ts";
import { SEED } from "./metrics/stats.ts";
import { REGRESSIONS } from "./regressions.ts";
import { isMain, mainConfig, PANEL, SINGLE, SOL, TERRA, type CallRow, type Manifest, type Opinion, type Row, type Status, type Variant } from "./rows.ts";
import { saveRun } from "./reporting/files.ts";
import { SlowError, staged, standIn, type Timed } from "./stand-in.ts";
import { debateIn, labelsIn } from "./transformations.ts";

export const ledgerPath = (mode: Mode) => join(HERE, "ledgers", `${mode}.jsonl`);
export const STAGES = ["core", "staged", "variants", "labels", "order", "repeat", "audit", "compare", "compare-sol"] as const;
export type Stage = (typeof STAGES)[number];
/** The staged failure tests the panel's safety net, and the audit asks what its chief would have said. */
export const DEFAULT_STAGES: Record<JudgeMode, Stage[]> = {
  single: ["core", "variants", "labels", "order", "repeat"],
  panel: ["core", "staged", "variants", "labels", "order", "repeat", "audit"],
};
const MODELS: Record<string, string> = { [SOL]: "gpt-6.2-sol", [TERRA]: "gpt-6.1-terra" };

// ---------------------------------------------------------------- one adjudication
export interface Item { case: BenchmarkCase; config: string; variant: Variant; repeat: number }
/** Changes with anything that could change the answer, so an old answer is never mistaken for a new one. */
export const keyOf = (i: Item, config: JudgeConfig) => [
  i.case.id, inputHash(i.case), i.config, i.variant, i.repeat, VERSIONS.prompt, `policy ${VERSIONS.policy}`,
  i.config === SINGLE ? `${config.primary.model}:${config.primary.effort}` : i.config === PANEL ? Object.values(config).map((c) => `${c.model}:${c.effort}`).join("+") : `${MODELS[i.config]}:${config.chief.effort}`,
].join("|");
const opinion = (o: { winner: string; margin: number | null } | null): Opinion | null =>
  o && (o.winner === "insufficient_material" ? { winner: "no_contest", margin: null } : { winner: o.winner as Outcome, margin: o.margin });

export async function judgeItem(item: Item, config: JudgeConfig, send: AskModel): Promise<Row> {
  const { case: c, variant } = item, d = debateIn(c, variant), labels = labelsIn(variant);
  const calls: CallRow[] = [], saved: CallRecord[] = [], last = new Map<string, { raw: string | null; ms: number; refused: boolean; sent: boolean }>();
  let simulated = false;
  // The pipeline keeps the checked answer; the benchmark also keeps the answer as it arrived.
  const ask: AskModel = async (r) => {
    const role = roleOf(JSON.parse(requestBody(r))), started = performance.now();
    const note = (raw: string | null, ms: number | undefined, refused = false, sent = true) => { simulated ||= ms !== undefined; last.set(role, { raw, ms: ms ?? performance.now() - started, refused, sent }); };
    try {
      const reply: Timed = staged(c, r) ?? await send(r);
      note(reply.content, reply.model === "staged" ? undefined : reply.ms, reply.problem === "refused" || reply.problem === "filtered");
      return reply;
    } catch (error) {
      note(null, error instanceof SlowError ? error.ms : undefined, false, !(error instanceof BudgetError));
      throw error;
    }
  };
  const store: CallStore = { load: async () => [...saved], save: async (x) => {
    saved.push(x);
    const seen = last.get(x.role)!;
    if (!seen.sent) return; // refused by the spending guard: there was no call
    calls.push({
      role: x.role, attempt: calls.filter((y) => y.role === x.role).length + 1, model: x.model, effort: x.effort, valid: x.valid, problems: x.problems, refused: seen.refused, error: x.error,
      input: x.usage?.input ?? 0, cached: x.usage?.cached ?? 0, output: x.usage?.output ?? 0, reasoning: x.usage?.reasoning ?? 0, cost: x.cost_usd, latency_ms: Math.round(seen.ms), raw: seen.raw, judgment: x.output,
    });
  } };
  const row: Row = {
    key: keyOf(item, config), case: c.id, input_hash: inputHash(c), config: item.config, variant, repeat: item.repeat, status: "completed", verdict: null, margin: null, route: null, reasons: [],
    primary: null, independent: null, chief: null, final: null, wall_ms: 0, calls, error: null,
  };
  const started = performance.now();
  try {
    if (isMain(item.config)) {
      const result = await adjudicate(d, { mode: item.config === PANEL ? "panel" : "single", config, ask, store, timeLeft: () => Infinity, labels });
      if (result.kind !== "final") throw new Error("Ran out of time");
      const { judgment: j, trace } = result, none = j.result.type === "no_contest";
      const by = saved.filter((x) => x.valid && x.role === (trace.chief ? "chief" : "primary")).at(-1);
      Object.assign(row, {
        verdict: none ? "no_contest" : j.result.winner ?? "draw", margin: none ? null : j.result.margin?.level ?? 0, route: trace.route, reasons: trace.reasons,
        primary: opinion(trace.primary), independent: opinion(trace.independent), chief: opinion(trace.chief), final: none ? null : (by?.output as FullJudgment | undefined) ?? null,
      });
    } else {
      const j = await alone(d, { ...config.chief, model: MODELS[item.config] }, ask, store, labels), o = opinion({ winner: j.verdict.winner, margin: marginOf(j) })!;
      Object.assign(row, { verdict: o.winner, margin: o.margin, route: "alone", final: o.winner === "no_contest" ? null : j });
    }
  } catch (error) {
    row.error = error instanceof Error ? error.message : String(error);
    row.status = (error instanceof BudgetError ? "budget" : error instanceof ServiceError ? (/too long/.test(row.error) ? "timeout" : "infrastructure") : calls.at(-1)?.refused ? "refusal" : "invalid_output") satisfies Status;
  }
  // The stand-in answers at once, so its made-up times are put together the way real ones overlap.
  const time = (role: string) => calls.filter((x) => x.role === role).reduce((s, x) => s + x.latency_ms, 0);
  row.wall_ms = Math.round(simulated ? Math.max(time("primary"), time("independent")) + time("chief") + 40 : performance.now() - started);
  return row;
}

/** One model, one full judgment: the comparison configurations. */
async function alone(d: DebateInput, config: RoleConfig, ask: AskModel, store: CallStore, labelsOf: ReturnType<typeof labelsIn>): Promise<FullJudgment> {
  const labels = labelsOf("primary");
  let messages: Request["messages"] = [{ role: "system", content: systemPrompt("primary") }, { role: "user", content: userMessage(d, labels) }];
  for (let n = 0; n < 2; n++) {
    const base = { role: "primary" as const, effort: config.effort, prompt_version: VERSIONS.prompt, latency_ms: 0 };
    let reply;
    try { reply = await ask({ config, messages, schemaName: "full_judgment", schema: fullSchema(idsOf(labels), !!motionFor(d.topic)), timeoutMs: config.timeoutMs }); } catch (error) {
      await store.save({ ...base, model: config.model, valid: false, output: null, problems: [], usage: null, cost_usd: null, error: error instanceof Error ? error.message : "The request failed" });
      throw error;
    }
    const checked = reply.content === null ? { ok: false as const, problems: [`No usable answer (${reply.problem})`] } : readFull(reply.content, d, labels);
    await store.save({ ...base, model: reply.model, valid: checked.ok, output: checked.ok ? checked.value : null, problems: checked.ok ? checked.notes : checked.problems, usage: reply.usage, cost_usd: costOf(config.model, reply.usage), error: null });
    if (checked.ok) return checked.value;
    if (reply.content !== null) messages = [...messages, { role: "assistant", content: reply.content }, { role: "user", content: correction(checked.problems) }];
  }
  throw new Error("No usable judgment");
}

// ---------------------------------------------------------------- the plan
/** `swaps`: how many debates get their names and order swapped; all of them if left out. */
export interface Repeats { cases: number; times: number; swaps?: number }
const spot = (id: string) => createHash("sha256").update(`${SEED}|${id}`).digest("hex");
export function plan(stage: Stage, cases: BenchmarkCase[], rows: Row[], repeats: Repeats = { cases: 8, times: 2 }, judge = SINGLE): Item[] {
  const item = (c: BenchmarkCase, over: Partial<Item> = {}): Item => ({ case: c, config: judge, variant: "original", repeat: 0, ...over });
  const originals = cases.filter(isOriginal);
  // Picked by a fixed shuffle, so nobody chooses the debates that come out well.
  const pick = (n: number) => [...originals].sort((a, b) => spot(a.id).localeCompare(spot(b.id))).slice(0, n);
  switch (stage) {
    case "core": return originals.map((c) => item(c));
    case "staged": return cases.filter(isStaged).map((c) => item(c));
    case "variants": return cases.filter((c) => isDerived(c) && !isStaged(c)).map((c) => item(c));
    case "labels": case "order": return pick(repeats.swaps ?? originals.length).map((c) => item(c, { variant: stage }));
    case "repeat": return Array.from({ length: repeats.times }, (_, i) => pick(repeats.cases).map((c) => item(c, { repeat: i + 1 }))).flat();
    case "compare": return originals.map((c) => item(c, { config: TERRA }));
    case "compare-sol": return originals.map((c) => item(c, { config: SOL }));
    case "audit": {
      // Every debate judged wrong without Sol, and as many they got right (at least four), to see what a dearer judge changes.
      const byId = new Map(originals.map((c) => [c.id, c]));
      const agreed = rows.filter((r) => isMain(r.config) && r.variant === "original" && r.repeat === 0 && r.status === "completed" && !r.chief && byId.has(r.case));
      const right = (r: Row) => byId.get(r.case)!.reference.acceptable_outcomes.includes(r.verdict!);
      const wrong = agreed.filter((r) => !right(r)), fine = agreed.filter(right).sort((a, b) => spot(a.case).localeCompare(spot(b.case)));
      return [...wrong, ...fine.slice(0, Math.max(4, wrong.length))].map((r) => item(byId.get(r.case)!, { config: SOL }));
    }
  }
}

// ---------------------------------------------------------------- a run
export interface Options {
  mode: Mode; /** Who judges; the judge players get, if left out. */ judges?: JudgeMode; stages?: Stage[]; cases?: BenchmarkCase[]; limit?: number; concurrency?: number; repeats?: Repeats; heldOut?: boolean; apiKey?: string; log?: (s: string) => void;
  /** Tests use folders of their own. */
  root?: string; date?: string; /** Tests only: replaces the scripted answers. */ answer?: (i: Item) => AskModel;
}
const readRows = (path: string): Row[] => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
export function softwareTests(root = HERE): Manifest["software_tests"] {
  const path = join(root, "results", "software-tests.json");
  if (!existsSync(path)) return null;
  const x = JSON.parse(readFileSync(path, "utf8"));
  return { passed: x.numPassedTests, failed: x.numFailedTests, total: x.numTotalTests, ran_on: new Date(x.startTime).toISOString() };
}

export async function evaluate(o: Options) {
  const log = o.log ?? console.log, root = o.root ?? HERE, real = o.mode === "real";
  const judges = o.judges ?? loadMode(() => undefined), stages = o.stages ?? DEFAULT_STAGES[judges];
  if (judges === "single" && stages.includes("staged")) throw new Error("The staged failure tests the panel: add --judges panel");
  if (real && o.answer) throw new Error("Scripted answers can't be used in a real run");
  if (real && !o.apiKey) throw new Error("A real run needs an API key");
  const cases = o.cases ?? loadCases(o.heldOut);
  const ledger = join(root, "ledgers", `${o.mode}.jsonl`), cache = join(root, "results", "real.jsonl");
  mkdirSync(dirname(cache), { recursive: true });
  if (!real) rmSync(ledger, { force: true }); // practice money: each dry run starts again
  // Paid answers without the ledger that counted them: the total spent is unknown.
  else if (!existsSync(ledger) && existsSync(cache)) throw new BudgetError("There are real results but no real ledger. Restore the ledger before spending more.");

  const config = loadConfig(() => undefined); // the production defaults, whatever this shell has set
  const guard = new BudgetGuard(ledger, o.mode, o.limit ?? REAL_LIMIT_USD);
  const paid = new Map((real ? readRows(cache) : []).filter((r) => r.status === "completed").map((r) => [r.key, r]));
  const rows: Row[] = [], planned: Manifest["planned"] = [], before = guard.committedUsd;
  let outages = 0, spending: string | null = null;
  const stop = () => guard.exhausted || outages >= 3;
  try {
    const client = real ? openaiClient(o.apiKey!) : null;
    for (const stage of stages) {
      const have = new Set(planned.map((p) => p.key));
      const items = plan(stage, cases, rows, o.repeats, mainConfig(judges)).filter((i) => { const k = keyOf(i, config); return !have.has(k) && !!have.add(k); });
      planned.push(...items.map((i) => ({ key: keyOf(i, config), case: i.case.id, config: i.config, variant: i.variant, repeat: i.repeat })));
      if (stop()) continue; // still planned, so the report shows what's missing
      rows.push(...items.flatMap((i) => paid.get(keyOf(i, config)) ?? []));
      const queue = items.filter((i) => !paid.has(keyOf(i, config))), was = guard.committedUsd;
      log(`${stage}: ${queue.length} to judge${items.length > queue.length ? `, ${items.length - queue.length} already paid for` : ""}`);
      await Promise.all(Array.from({ length: o.concurrency ?? 3 }, async () => {
        for (let i = queue.shift(); i && !stop(); i = queue.shift()) {
          const send = client ?? o.answer?.(i) ?? standIn({ c: i.case, config: i.config, variant: i.variant, repeat: i.repeat });
          const row = await judgeItem(i, config, guarded(send, guard));
          rows.push(row);
          if (real) appendFileSync(cache, `${JSON.stringify(row)}\n`);
          outages = row.status === "infrastructure" || row.status === "timeout" ? outages + 1 : 0;
          if (row.error) log(`  ${row.case} (${row.variant}): ${row.error}`);
        }
      }));
      log(`  $${(guard.committedUsd - was).toFixed(4)}, $${guard.committedUsd.toFixed(4)} in all`);
      if (stop()) { spending = guard.exhausted ? "Stopped at the spending limit" : "Stopped: OpenAI failed three times in a row"; log(`${spending}.`); }
    }
    const now = o.date ?? new Date().toISOString(), used = cases.filter((c) => planned.some((p) => p.case === c.id));
    const order = new Map(planned.map((p, i) => [p.key, i]));
    rows.sort((a, b) => order.get(a.key)! - order.get(b.key)!); // answers arrive in any order; the files don't
    const manifest: Manifest = {
      run_id: `${real ? "REAL" : "SIM"}-${randomBytes(3).toString("hex")}`, mode: o.mode, date: now, benchmark_versions: [...new Set(used.map((c) => c.benchmark_version))].sort(), versions: { ...VERSIONS },
      judges, config: judges === "panel" ? { primary: brief(config.primary), independent: brief(config.independent), chief: brief(config.chief) } : { primary: brief(config.primary) }, prices_checked: PRICES_CHECKED, stages, seed: SEED, held_out: !!o.heldOut, planned,
      budget: { committed_usd: guard.committedUsd, spent_usd: guard.committedUsd - before, remaining_usd: guard.remainingUsd, limit_usd: guard.limit / 1e9, stopped: spending !== null, why: spending },
      software_tests: softwareTests(root),
    };
    const folder = join(root, "runs", `${now.slice(0, 10)}_${manifest.run_id}`);
    const analysis = saveRun(folder, { manifest, cases: withParents(used, cases), rows, reviews: [] });
    return { rows, analysis, manifest, folder };
  } finally {
    guard.close();
  }
}
const brief = ({ model, effort }: RoleConfig) => ({ model, effort });
const withParents = (used: BenchmarkCase[], all: BenchmarkCase[]) => all.filter((c) => used.includes(c) || used.some((u) => u.transformation?.parent_id === c.id));

// ---------------------------------------------------------------- the command
/** Everything that must hold before a request may cost money. */
export function readiness(cases: BenchmarkCase[], now = Date.now()): string[] {
  const days = Math.floor((now - Date.parse(PRICES_CHECKED)) / 86_400_000);
  return [
    ...checkCases(cases).errors, ...frozenProblems(cases, readFrozen()).map((p) => `${p} (npm run eval:judge:validate -- --freeze)`), ...contamination(cases),
    ...(days > 7 ? [`The prices in pricing.ts were checked ${days} days ago. Check them again first: the spending limit depends on them.`] : []),
  ];
}
export function apiKey(): string {
  const file = join(HERE, "../../.env.eval");
  const key = existsSync(file) ? readFileSync(file, "utf8").match(/^[ \t]*OPENAI_API_KEY[ \t]*=[ \t]*["']?([^"'\s]+)/m)?.[1] : undefined;
  if (!key) throw new Error("A real run needs OPENAI_API_KEY in .env.eval");
  return key;
}

async function main() {
  const { values: v } = parseArgs({ options: {
    real: { type: "boolean", default: false }, judges: { type: "string" }, stages: { type: "string" }, suite: { type: "string" }, only: { type: "string" }, limit: { type: "string" }, concurrency: { type: "string", default: "3" },
    "held-out": { type: "boolean", default: false }, regressions: { type: "boolean", default: false }, "repeat-cases": { type: "string", default: "8" }, repeats: { type: "string", default: "2" }, "swap-cases": { type: "string" },
  } });
  const stages = v.stages?.split(",").map((s) => s.trim()) as Stage[] | undefined;
  if (stages?.some((s) => !STAGES.includes(s))) throw new Error(`Stages are ${STAGES.join(", ")}`);
  if (v.judges && v.judges !== "single" && v.judges !== "panel") throw new Error("--judges must be single or panel");
  const whole = (name: string, x: string) => { const n = Number(x); if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a whole number above 0`); return n; };
  const all = v.regressions ? REGRESSIONS : loadCases(v["held-out"]), only = v.only?.split(",").map((s) => s.trim());
  const missing = only?.filter((id) => !all.some((c) => c.id === id));
  if (missing?.length) throw new Error(`No such debate: ${missing.join(", ")}`);
  const suiteOf = new Map(all.map((c) => [c.id, c.suite]));
  // A variant goes with its original's suite.
  const cases = all.filter((c) => (!only || only.includes(c.id)) && (!v.suite || c.suite === v.suite || suiteOf.get(c.transformation?.parent_id ?? "") === v.suite));
  if (!cases.length) throw new Error("Nothing to judge");
  const { errors, warnings } = checkCases(all);
  if (errors.length) throw new Error(`The debates have problems:\n  ${errors.join("\n  ")}`);
  warnings.forEach((w) => console.warn(`Note: ${w}`));
  let key: string | undefined;
  if (v.real) {
    const problems = readiness(cases.concat(all.filter((c) => cases.some((x) => x.transformation?.parent_id === c.id) && !cases.includes(c))));
    if (problems.length) throw new Error(`Not ready for a real run:\n  ${problems.join("\n  ")}`);
    key = apiKey();
    // Every look at held-out debates makes them a little less held out, so each one is written down.
    if (v["held-out"]) appendFileSync(join(HERE, "references", "held-out-log.jsonl"), `${JSON.stringify({ date: new Date().toISOString(), prompt: VERSIONS.prompt, debates: cases.filter((c) => c.split === "held_out").length })}\n`);
  } else console.log("DRY RUN: scripted answers. Nothing is sent to OpenAI and nothing is spent.\n");
  const out = await evaluate({
    mode: v.real ? "real" : "simulated", judges: v.judges as JudgeMode | undefined, stages, cases, apiKey: key, heldOut: v["held-out"], limit: v.limit ? Number(v.limit) : undefined, concurrency: whole("concurrency", v.concurrency!),
    repeats: { cases: whole("repeat-cases", v["repeat-cases"]!), times: whole("repeats", v.repeats!), ...(v["swap-cases"] && { swaps: whole("swap-cases", v["swap-cases"]) }) },
  });
  console.log(`\n${out.manifest.mode === "simulated" ? "Simulated: these figures say nothing about the judge.\n" : ""}Report: ${join(out.folder, "report.html")}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
