// The adjudication of one debate. Normally one judge reads it and code works out the
// margin from its findings. In panel mode (config.ts): two independent judges at once,
// fixed rules on whether they agree, and the chief only for a real dispute.
//
// Every call is saved as it finishes, so a run that is cut short (Supabase stops
// a function after 150 s on the Free plan) resumes without paying for it again.
// Nothing waits for those writes except the end of the run.
import {
  CHIEF_MIN_MS, CORRECTION_MIN_MS, type JudgeConfig, type JudgeMode, type Role, TRANSIENT_MIN_MS, TRANSIENT_RETRY_MS, VERSIONS,
} from "./config.ts";
import { type AskModel, type Message, type Request, ServiceError } from "./openai.ts";
import { idsOf, type Labels, labelsFor, userMessage } from "./prepare.ts";
import { costOf, type Usage } from "./pricing.ts";
import { correction, systemPrompt } from "./prompts.ts";
import { noContest, publicJudgment } from "./publish.ts";
import { motionFor } from "./motions.ts";
import { agreedMargin, disputeBrief, escalationReasons, type MarginBasis } from "./route.ts";
import { compactSchema, fullSchema } from "./schemas.ts";
import { marginOf } from "./score.ts";
import type { CompactJudgment, DebateInput, EscalationReason, FullJudgment, MarginLevel, PublicJudgment } from "./types.ts";
import { type Checked, readCompact, readFull } from "./validate.ts";

export interface CallRecord {
  role: Role;
  model: string;
  effort: string;
  prompt_version: string;
  valid: boolean;
  /** The checked judgment (players as A/B), once valid. */
  output: CompactJudgment | FullJudgment | null;
  /** Why it was rejected; for a valid one, what was repaired or looked odd. */
  problems: string[];
  usage: Usage | null;
  /** Null when the price or the usage is unknown. */
  cost_usd: number | null;
  latency_ms: number;
  /** An outage or timeout: nothing came back. */
  error: string | null;
}

export interface CallStore {
  load(): Promise<CallRecord[]>;
  save(call: CallRecord): Promise<void>;
}

export interface Trace {
  /** "single": one judge decided. "agreement" and "reviewed": a panel did. */
  route: "single" | "agreement" | "reviewed" | "insufficient_material";
  reasons: EscalationReason[];
  primary: { winner: string; margin: MarginLevel } | null;
  independent: { winner: string; margin: MarginLevel } | null;
  chief: { winner: string; margin: MarginLevel } | null;
  /** How two agreeing judges' margins became one. Null when one judge decided, or for no contest. */
  margin_basis: MarginBasis | null;
}

/** Milliseconds, measured. Requests include the wait for OpenAI; a saved answer that was reused counts nothing. */
export interface Timings {
  /** Reading the saved calls. */
  load: number;
  /** The only judge, or both first judges of a panel; corrections and retries included. */
  first_judges: number;
  chief: number;
  /** Checking answers, all judges together. */
  validation: number;
  /** Pauses before asking again. */
  retry_pauses: number;
  retries: number;
  /** Waiting at the end for call records still being written. */
  save_wait: number;
  total: number;
}

/** What the judging is really doing now. Says nothing about who is ahead. */
export type Stage = "reviewing" | "resolving" | "preparing";

export type Result =
  | { kind: "final"; judgment: PublicJudgment; trace: Trace; timings: Timings }
  /** Out of time: run again; the finished calls are kept. */
  | { kind: "continue" };

export interface Deps {
  mode: JudgeMode;
  config: JudgeConfig;
  ask: AskModel;
  store: CallStore;
  /** Milliseconds left in this run. */
  timeLeft: () => number;
  /** Told when a stage really begins. Must not throw, and isn't waited for. */
  onStage?: (stage: Stage) => void;
  /** Tests only: replaces the pause before a retry. */
  pause?: (ms: number) => Promise<void>;
  /** Evaluations only: other names or listing order, to measure whether they matter. */
  labels?: (role: Role) => Labels;
}

const SCHEMA_NAMES: Record<Role, string> = { primary: "full_judgment", independent: "compact_judgment", chief: "chief_judgment" };

/** One corrected retry, then the answer is unusable. */
const MAX_ANSWERS = 2;

class OutOfTime extends Error {}

const brief = (j: CompactJudgment | null) => (j ? { winner: j.verdict.winner, margin: marginOf(j) } : null);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function adjudicate(d: DebateInput, deps: Deps): Promise<Result> {
  const began = performance.now();
  const timings: Timings = { load: 0, first_judges: 0, chief: 0, validation: 0, retry_pauses: 0, retries: 0, save_wait: 0, total: 0 };
  const writes: Promise<void>[] = [];
  // A lost record costs money on a retry, never the players' result.
  try {
    const result = await run(d, deps, timings, (call) => { writes.push(deps.store.save(call)); });
    return result.kind === "final" ? { ...result, timings } : result;
  } finally {
    // Whatever happened, what was paid for is written down before the run ends.
    const waiting = performance.now();
    await Promise.allSettled(writes);
    timings.validation = Math.round(timings.validation);
    timings.save_wait = Math.round(performance.now() - waiting);
    timings.total = Math.round(performance.now() - began);
  }
}

type Outcome = { kind: "final"; judgment: PublicJudgment; trace: Trace } | { kind: "continue" };

async function run(d: DebateInput, deps: Deps, timings: Timings, save: (call: CallRecord) => void): Promise<Outcome> {
  const since = (from: number) => Math.round(performance.now() - from);
  if (d.turns.length === 0) {
    return {
      kind: "final",
      judgment: noContest(d, "No arguments were submitted.", "No arguments were submitted, so there is nothing to judge. Ratings were not changed."),
      trace: { route: "insufficient_material", reasons: [], primary: null, independent: null, chief: null, margin_basis: null },
    };
  }
  const labelsOf = deps.labels ?? labelsFor;
  const loading = performance.now();
  const saved = (await deps.store.load()).filter((c) => c.prompt_version === VERSIONS.prompt);
  timings.load = since(loading);

  /** A role's checked judgment, or null if it couldn't produce one. Throws ServiceError or OutOfTime. */
  async function judge<T extends CompactJudgment>(role: Role, extra: string, read: (content: string) => Checked<T>): Promise<T | null> {
    const mine = saved.filter((c) => c.role === role && c.error === null);
    const done = mine.filter((c) => c.valid).at(-1); // the later one is the one that was reconsidered
    if (done) return done.output as T;
    // A judge whose answer decides alone gets its two answers in each run. A panel's first judges get
    // theirs across all runs, because the chief steps in for one that can't answer.
    const used = role === "chief" || deps.mode === "single" ? 0 : mine.length;
    const labels = labelsOf(role);
    const base: Message[] = [
      { role: "system", content: systemPrompt(role) },
      { role: "user", content: userMessage(d, labels, extra) },
    ];
    let messages = base;
    let config = deps.config[role];
    let retried = false;
    // A usable answer the judge was asked to look at again. Whatever goes wrong with that, it still counts.
    let usable: T | null = null;
    for (let n = used; n < MAX_ANSWERS; n++) {
      if (n > used && deps.timeLeft() < CORRECTION_MIN_MS) {
        if (usable) return usable;
        throw new OutOfTime();
      }
      const request: Request = {
        config, messages,
        schemaName: SCHEMA_NAMES[role],
        schema: role === "independent" ? compactSchema(idsOf(labels)) : fullSchema(idsOf(labels), !!motionFor(d.topic)),
        timeoutMs: Math.min(config.timeoutMs, deps.timeLeft()),
      };
      const started = Date.now();
      const record = { role, model: config.model, effort: config.effort, prompt_version: VERSIONS.prompt };
      let reply;
      try {
        reply = await deps.ask(request);
      } catch (error) {
        const message = error instanceof ServiceError ? error.message : "The request failed";
        save({ ...record, valid: false, output: null, problems: [], usage: null, cost_usd: null, latency_ms: Date.now() - started, error: message });
        if (usable) return usable;
        // A blip costs a second here, or five minutes if it is left to the maintenance job.
        if (retried || !(error instanceof ServiceError) || !error.transient || deps.timeLeft() < TRANSIENT_MIN_MS) throw error;
        retried = true;
        timings.retries++;
        timings.retry_pauses += TRANSIENT_RETRY_MS;
        await (deps.pause ?? sleep)(TRANSIENT_RETRY_MS);
        n--; // nothing came back, so this wasn't one of its answers
        continue;
      }
      const latency = Date.now() - started, checking = performance.now();
      const checked: Checked<T> = reply.content === null
        ? { ok: false, problems: [`No usable answer (${reply.problem})`] }
        : read(reply.content);
      timings.validation += performance.now() - checking;
      save({
        ...record, model: reply.model,
        valid: checked.ok, output: checked.ok ? checked.value : null, problems: checked.ok ? checked.notes : checked.problems,
        // Priced by the model asked for: the reply may name a dated version of it.
        usage: reply.usage, cost_usd: costOf(config.model, reply.usage), latency_ms: latency, error: null,
      });
      if (checked.ok && (checked.revise.length === 0 || n + 1 >= MAX_ANSWERS)) return checked.value;
      if (checked.ok) usable = checked.value;
      if (reply.problem === "cut_off") config = { ...config, maxOutputTokens: Math.round(config.maxOutputTokens * 1.5) };
      messages = reply.content === null
        ? base
        : [...base, { role: "assistant", content: reply.content }, { role: "user", content: correction(checked.ok ? checked.revise : checked.problems) }];
    }
    return usable;
  }

  try {
    deps.onStage?.("reviewing");
    const judging = performance.now();
    if (deps.mode === "single") {
      const only = await judge<FullJudgment>("primary", "", (c) => readFull(c, d, labelsOf("primary")));
      timings.first_judges = since(judging);
      // Not a draw: nobody judged the debate. The run fails and is tried again later.
      if (!only) throw new Error("The judge gave no usable judgment");
      deps.onStage?.("preparing");
      return settle(d, only, marginOf(only), { route: "single", reasons: [], primary: brief(only), independent: null, chief: null, margin_basis: null });
    }
    // Both at once. If one fails to arrive, the other's answer is still saved for the next run.
    const pair = await Promise.allSettled([
      judge<FullJudgment>("primary", "", (c) => readFull(c, d, labelsOf("primary"))),
      judge<CompactJudgment>("independent", "", (c) => readCompact(c, d, labelsOf("independent"))),
    ]);
    timings.first_judges = since(judging);
    const failed = pair.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    // A real failure outranks running out of time, so an outage can't look like progress.
    const worst = failed.find((r) => !(r.reason instanceof OutOfTime)) ?? failed[0];
    if (worst) throw worst.reason;
    const primary = (pair[0] as PromiseFulfilledResult<FullJudgment | null>).value;
    const independent = (pair[1] as PromiseFulfilledResult<CompactJudgment | null>).value;

    const reasons = escalationReasons(primary, independent, d);
    const trace: Trace = { route: "agreement", reasons, primary: brief(primary), independent: brief(independent), chief: null, margin_basis: null };
    if (reasons.length === 0) {
      const { level, basis } = agreedMargin(primary!, independent!);
      deps.onStage?.("preparing");
      return settle(d, primary!, level, { ...trace, margin_basis: basis });
    }

    const chiefSaved = saved.some((c) => c.role === "chief" && c.valid);
    if (!chiefSaved && deps.timeLeft() < CHIEF_MIN_MS) return { kind: "continue" };
    deps.onStage?.("resolving");
    const resolving = performance.now();
    const dispute = disputeBrief(reasons, primary, independent, labelsOf("independent"), labelsOf("chief"));
    const chief = await judge<FullJudgment>("chief", dispute, (c) => readFull(c, d, labelsOf("chief")));
    timings.chief = since(resolving);
    // Not a draw: nobody judged the debate. The run fails and is tried again later.
    if (!chief) throw new Error("The chief adjudicator gave no usable judgment");
    deps.onStage?.("preparing");
    return settle(d, chief, marginOf(chief), { ...trace, route: "reviewed", chief: brief(chief) });
  } catch (error) {
    if (error instanceof OutOfTime) return { kind: "continue" };
    throw error;
  }
}

function settle(d: DebateInput, j: FullJudgment, margin: MarginLevel, trace: Trace): Outcome {
  if (j.verdict.winner === "insufficient_material") {
    return {
      kind: "final",
      judgment: noContest(d, "There wasn’t enough argument to judge.", "Neither player put forward enough of an argument to judge, so the debate has no result. Ratings were not changed."),
      trace: { ...trace, route: "insufficient_material", margin_basis: null },
    };
  }
  return { kind: "final", judgment: publicJudgment(d, j, margin, trace.route as "single" | "agreement" | "reviewed"), trace };
}
