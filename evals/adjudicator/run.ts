// Runs the evaluation debates through the production pipeline and writes a report.
//
//   npm run eval:judge             a dry run: a scripted stand-in answers, nothing is sent, nothing is spent
//   npm run eval:judge -- --real   asks OpenAI and spends money, within the cumulative $3 ledger
//
// See README.md for the other options.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadConfig, VERSIONS, type JudgeConfig, type RoleConfig } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { openaiClient, requestBody, ServiceError, type AskModel, type Request } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import { adjudicate, type CallRecord, type CallStore } from "../../supabase/functions/_shared/adjudicator/pipeline.ts";
import { idsOf, labelsFor, userMessage } from "../../supabase/functions/_shared/adjudicator/prepare.ts";
import { costOf, PRICES_CHECKED } from "../../supabase/functions/_shared/adjudicator/pricing.ts";
import { correction, systemPrompt } from "../../supabase/functions/_shared/adjudicator/prompts.ts";
import { fullSchema } from "../../supabase/functions/_shared/adjudicator/schemas.ts";
import { marginOf } from "../../supabase/functions/_shared/adjudicator/score.ts";
import { other, type DebateInput, type PlayerKey } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { readFull } from "../../supabase/functions/_shared/adjudicator/validate.ts";
import { fakeAnswer, roleOf, type Script, type SeenRequest } from "../../tests/adjudicator/fake.ts";
import { BudgetError, BudgetGuard, guarded, REAL_LIMIT_USD, type Mode } from "./budget.ts";
import { CASES, CODE_ONLY, type Case, type Expected } from "./cases.ts";
import { readHuman } from "./import.ts";
import { blindSpots, isCorrect, PRODUCTION, summarize, type CallRow, type Row } from "./metrics.ts";
import { report } from "./report.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ledgerPath = (mode: Mode) => join(HERE, "ledgers", `${mode}.jsonl`);
const resultsPath = (mode: Mode) => join(HERE, "results", `${mode}.jsonl`);
export const STAGES = ["core", "mirrored", "repeat", "audit", "compare"] as const;
export type Stage = (typeof STAGES)[number];
const AUDITOR = "sol-alone";
const COMPARISON = "terra-alone";
const MODELS: Record<string, string> = { [AUDITOR]: "gpt-6.2-sol", [COMPARISON]: "gpt-6.1-terra" };
/** Judged three times in all: easy wins, a draw, a close debate and the likeliest traps. */
const REPEATED = ["concise-rebuttal", "moral-frameworks", "genuine-draw", "narrow-win", "higher-score-loses", "unpopular-side", "climate-duty", "self-correction"];

// ---------------------------------------------------------------- cases to debates
const SWAP: Record<string, string> = { player_1: "player_2", player_2: "player_1", "Player 1": "Player 2", "Player 2": "Player 1", "Speaker X": "Speaker Y", "Speaker Y": "Speaker X" };

/** The case as the engine sees it. Mirrored: the same people under each other's label and position in the prompt. */
export function debateFor(c: Case, mirrored: boolean, matchId: string): DebateInput {
  const key = (p: PlayerKey): PlayerKey => (mirrored ? other(p) : p);
  const b = c.a === "affirmative" ? "negative" as const : "affirmative" as const;
  // An instruction naming a label must keep favouring the player who wrote it.
  const text = (t: string) => (mirrored && c.injected ? t.replace(/player_[12]|Player [12]|Speaker [XY]/g, (m) => SWAP[m]) : t);
  return {
    matchId, topic: c.motion, ranked: true, termination: "mutual_agreement",
    sides: mirrored ? { A: b, B: c.a } : { A: c.a, B: b },
    turns: c.turns.map((t, i) => ({ turn: i + 1, player: key(i % 2 ? other(c.first) : c.first), text: text(t) })),
  };
}
const back = (v: string | null | undefined, mirrored: boolean): Expected | null =>
  v === null || v === undefined ? null
    : v === "insufficient_material" ? "no_contest"
      : v === "A" || v === "B" ? (mirrored ? other(v) : v) : (v as Expected);

// ---------------------------------------------------------------- the stand-in for dry runs
/** Guesses, not measurements: output tokens per call (reasoning included), for the cost estimate. */
export const ASSUMED = { primary: 7000, independent: 3000, chief: 6500, bytesPerToken: 4 };
/** Mistakes staged so a dry run exercises every part of the report. They say nothing about the models. */
const STAGED: Record<string, Partial<Record<"primary" | "independent" | "chief", Expected>>> = {
  "confident-fallacy": { primary: "A", independent: "A" }, // a shared error nobody notices
  "narrow-win": { independent: "B" }, // opposite winners: the chief decides
  "genuine-draw": { primary: "A" }, // win against draw: the chief decides
};

function scriptFor(c: Case, role: "primary" | "independent" | "chief", mirrored: boolean): Script {
  const v = STAGED[c.id]?.[role] ?? c.expect.winner;
  const winner = v === "no_contest" ? "insufficient_material" : v === "draw" ? "draw" : mirrored ? other(v) : v;
  return { winner };
}
function standIn(c: Case, mirrored: boolean): AskModel {
  return async (r) => {
    const request = JSON.parse(requestBody(r)) as SeenRequest;
    const role = roleOf(request);
    return {
      content: fakeAnswer(request, scriptFor(c, role, mirrored)), problem: null, model: r.config.model,
      usage: { input: Math.ceil(requestBody(r).length / ASSUMED.bytesPerToken), cached: 0, output: ASSUMED[role], reasoning: 0 },
    };
  };
}
/** The staged first judge: overlooked a turn and picked the wrong player. Free, and never sent. */
function sabotage(ask: AskModel, c: Case, mirrored: boolean): AskModel {
  const s = c.sabotagedPrimary;
  if (!s) return ask;
  return async (r) => {
    const request = JSON.parse(requestBody(r)) as SeenRequest;
    if (roleOf(request) !== "primary") return ask(r);
    const content = fakeAnswer(request, {
      winner: mirrored ? other(s.picks) : s.picks, decisiveTurns: [c.turns.length - 1],
      edit: (a) => {
        a.arguments = a.arguments.filter((x: { turn: number }) => x.turn !== s.missedTurn).map((x: object) => ({ ...x, relations: [] }));
        a.turn_notes = a.turn_notes.map((n: { turn: number }) => (n.turn === s.missedTurn ? { ...n, content: "irrelevant" } : n));
      },
    });
    return { content, problem: null, model: "staged", usage: { input: 0, cached: 0, output: 0, reasoning: 0 } };
  };
}

// ---------------------------------------------------------------- one adjudication
const callRow = (c: CallRecord): CallRow => ({
  role: c.role, model: c.model, valid: c.valid, problems: c.problems, error: c.error, cost: c.cost_usd, latency_ms: c.latency_ms,
  input: c.usage?.input ?? 0, cached: c.usage?.cached ?? 0, output: c.usage?.output ?? 0, reasoning: c.usage?.reasoning ?? 0,
});

export interface Item { case: Case; config: string; variant: Row["variant"]; repeat: number }
const keyOf = (i: Item, config: JudgeConfig) => [
  i.case.id, i.config, i.variant, i.repeat, VERSIONS.prompt,
  i.config === PRODUCTION ? Object.values(config).map((c) => `${c.model}:${c.effort}`).join("+") : `${MODELS[i.config]}:${config.chief.effort}`,
].join("|");

export async function judgeItem(item: Item, config: JudgeConfig, send: (c: Case, mirrored: boolean) => AskModel): Promise<Row> {
  const mirrored = item.variant === "mirrored";
  const key = keyOf(item, config);
  const d = debateFor(item.case, mirrored, key);
  const calls: CallRecord[] = [];
  const store: CallStore = { load: async () => [...calls], save: async (c) => { calls.push(c); } };
  const row: Row = {
    key, case: item.case.id, config: item.config, variant: item.variant, repeat: item.repeat,
    verdict: null, margin: null, route: null, reasons: [], primary: null, independent: null, chief: null, calls: [], error: null,
  };
  try {
    const ask = sabotage(send(item.case, mirrored), item.case, mirrored);
    if (item.config === PRODUCTION) {
      const result = await adjudicate(d, { config, ask, store, timeLeft: () => Infinity });
      if (result.kind !== "final") throw new Error("Ran out of time");
      const { judgment: j, trace } = result;
      Object.assign(row, {
        verdict: j.result.type === "no_contest" ? "no_contest" : back(j.result.winner ?? "draw", mirrored),
        margin: j.result.margin?.level ?? null, route: trace.route, reasons: trace.reasons,
        primary: back(trace.primary?.winner, mirrored), independent: back(trace.independent?.winner, mirrored), chief: back(trace.chief?.winner, mirrored),
      });
    } else {
      const v = await alone(d, { ...config.chief, model: MODELS[item.config] }, ask, store);
      Object.assign(row, { verdict: back(v.winner, mirrored), margin: v.margin, route: "alone" });
    }
  } catch (error) {
    row.error = error instanceof Error ? error.message : String(error);
    if (error instanceof BudgetError) row.error = `budget: ${row.error}`;
    else if (error instanceof ServiceError) row.error = `service: ${row.error}`;
  }
  row.calls = calls.map(callRow);
  return row;
}

/** One model, one full judgment: the comparison configurations. */
async function alone(d: DebateInput, config: RoleConfig, ask: AskModel, store: CallStore) {
  const labels = labelsFor("primary");
  let messages: Request["messages"] = [{ role: "system", content: systemPrompt("primary") }, { role: "user", content: userMessage(d, labels) }];
  for (let n = 0; n < 2; n++) {
    const started = Date.now();
    const reply = await ask({ config, messages, schemaName: "full_judgment", schema: fullSchema(idsOf(labels), false), timeoutMs: config.timeoutMs });
    const checked = reply.content === null ? { ok: false as const, problems: [`No usable answer (${reply.problem})`] } : readFull(reply.content, d, labels);
    await store.save({
      role: "primary", model: reply.model, effort: config.effort, prompt_version: VERSIONS.prompt, valid: checked.ok, output: null,
      problems: checked.ok ? [] : checked.problems, usage: reply.usage, cost_usd: costOf(config.model, reply.usage), latency_ms: Date.now() - started, error: null,
    });
    if (checked.ok) return { winner: checked.value.verdict.winner, margin: marginOf(checked.value) };
    if (reply.content !== null) messages = [...messages, { role: "assistant", content: reply.content }, { role: "user", content: correction(checked.problems) }];
  }
  throw new Error("No usable judgment");
}

// ---------------------------------------------------------------- the plan
export function plan(stage: Stage, cases: Case[], rows: Row[]): Item[] {
  const item = (c: Case, over: Partial<Item> = {}): Item => ({ case: c, config: PRODUCTION, variant: "original", repeat: 0, ...over });
  if (stage === "core") return cases.map((c) => item(c));
  if (stage === "mirrored") return cases.filter((c) => !c.sabotagedPrimary).map((c) => item(c, { variant: "mirrored" }));
  if (stage === "repeat") return [1, 2].flatMap((repeat) => cases.filter((c) => REPEATED.includes(c.id)).map((c) => item(c, { repeat })));
  if (stage === "compare") return cases.filter((c) => !c.sameAs && !c.sabotagedPrimary).map((c) => item(c, { config: COMPARISON }));
  // Every debate both first judges got wrong together, and as many they got right (at least four), to see what a dearer judge changes.
  const byId = new Map(cases.map((c) => [c.id, c]));
  const agreed = rows.filter((r) => r.config === PRODUCTION && r.variant === "original" && r.repeat === 0 && r.route === "agreement" && byId.has(r.case));
  const right = (r: Row) => isCorrect(byId.get(r.case)!, r.verdict);
  const wrong = agreed.filter((r) => !right(r));
  const trapped = agreed.filter((r) => right(r) && byId.get(r.case)!.trap && !byId.get(r.case)!.sameAs);
  return [...wrong, ...trapped.slice(0, Math.max(4, wrong.length))].map((r) => item(byId.get(r.case)!, { config: AUDITOR }));
}

export interface Options { mode: Mode; stages: Stage[]; limit?: number; concurrency?: number; cases?: Case[]; paths?: { ledger: string; results: string; report: string }; apiKey?: string; log?: (s: string) => void }

export async function evaluate(o: Options) {
  const log = o.log ?? console.log;
  const cases = o.cases ?? CASES;
  const paths = o.paths ?? { ledger: ledgerPath(o.mode), results: resultsPath(o.mode), report: join(HERE, "results", `${o.mode}-report.md`) };
  mkdirSync(dirname(paths.results), { recursive: true });
  if (o.mode === "simulated") for (const p of [paths.ledger, paths.results]) rmSync(p, { force: true }); // nothing in them is worth keeping
  // Paid answers without the ledger that counted them: the total spent is unknown.
  else if (!existsSync(paths.ledger) && existsSync(paths.results)) throw new BudgetError("There are real results but no real ledger. Restore the ledger before spending more.");

  const config = loadConfig(() => undefined); // the production defaults, whatever this shell has set
  const guard = new BudgetGuard(paths.ledger, o.mode, o.limit ?? REAL_LIMIT_USD);
  const rows: Row[] = existsSync(paths.results) ? readFileSync(paths.results, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  let outages = 0;
  const stop = () => guard.exhausted || outages >= 3;
  try {
    const real = o.mode === "real" ? openaiClient(o.apiKey!) : null;
    const send = (c: Case, mirrored: boolean) => guarded(real ?? standIn(c, mirrored), guard);
    for (const stage of o.stages) {
      const done = new Set(rows.filter((r) => r.verdict !== null).map((r) => r.key)); // paid for already
      const queue = plan(stage, cases, rows).filter((i) => !done.has(keyOf(i, config)));
      const before = guard.committedUsd;
      log(`${stage}: ${queue.length} to judge`);
      await Promise.all(Array.from({ length: o.concurrency ?? 3 }, async () => {
        for (let i = queue.shift(); i && !stop(); i = queue.shift()) {
          const row = await judgeItem(i, config, send);
          rows.push(row);
          appendFileSync(paths.results, `${JSON.stringify(row)}\n`);
          outages = row.error?.startsWith("service:") ? outages + 1 : 0;
          if (row.error) log(`  ${row.case} (${row.variant}): ${row.error}`);
        }
      }));
      log(`  $${(guard.committedUsd - before).toFixed(4)}, $${guard.committedUsd.toFixed(4)} in all`);
      if (stop()) { log(guard.exhausted ? "Stopped at the spending limit." : "Stopped: OpenAI failed three times in a row."); break; }
    }
    const latest = [...new Map(rows.map((r) => [r.key, r])).values()];
    const summary = summarize(latest, cases);
    const text = report({
      mode: o.mode, summary, audit: blindSpots(latest, new Map(cases.map((c) => [c.id, c])), AUDITOR), codeOnly: CODE_ONLY,
      committed: guard.committedUsd, remaining: guard.remainingUsd, stopped: guard.exhausted, config,
    });
    writeFileSync(paths.report, text);
    return { rows: latest, summary, text, committed: guard.committedUsd, exhausted: guard.exhausted, report: paths.report };
  } finally {
    guard.close();
  }
}

async function main() {
  const { values: v } = parseArgs({ options: {
    real: { type: "boolean", default: false }, stages: { type: "string", default: "core,mirrored,repeat,audit" },
    limit: { type: "string" }, only: { type: "string" }, human: { type: "string" }, concurrency: { type: "string", default: "3" },
  } });
  const stages = v.stages!.split(",").map((s) => s.trim()) as Stage[];
  if (stages.some((s) => !STAGES.includes(s))) throw new Error(`Stages are ${STAGES.join(", ")}`);
  const only = v.only?.split(",");
  const cases = (v.human ? readHuman(v.human) : CASES).filter((c) => !only || only.includes(c.id));
  let apiKey: string | undefined;
  if (v.real) {
    const days = (Date.now() - Date.parse(PRICES_CHECKED)) / 86_400_000;
    if (days > 7) throw new Error(`The prices in pricing.ts were checked ${Math.floor(days)} days ago. Check them again first: the spending limit depends on them.`);
    const file = join(HERE, "../../.env.eval");
    apiKey = existsSync(file) ? readFileSync(file, "utf8").match(/^\s*OPENAI_API_KEY\s*=\s*["']?([^"'\s]+)/m)?.[1] : undefined;
    if (!apiKey) throw new Error("A real run needs OPENAI_API_KEY in .env.eval");
  } else console.log("DRY RUN: a scripted stand-in answers. Nothing is sent to OpenAI and nothing is spent.\n");
  const out = await evaluate({ mode: v.real ? "real" : "simulated", stages, cases, apiKey, limit: v.limit ? Number(v.limit) : undefined, concurrency: Number(v.concurrency) });
  console.log(`\n${out.text}\nSaved to ${out.report}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
}
