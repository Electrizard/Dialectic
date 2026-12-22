// The adjudication of one debate: two independent judges at once, fixed rules on
// whether they agree, and the chief only for a real dispute.
//
// Every call is saved as it finishes, so a run that is cut short (Supabase stops
// a function after 150 s on the Free plan) resumes without paying for it again.
import { CHIEF_MIN_MS, CORRECTION_MIN_MS, type JudgeConfig, type Role, VERSIONS } from "./config.ts";
import { type AskModel, type Message, type Request, ServiceError } from "./openai.ts";
import { idsOf, type Labels, labelsFor, userMessage } from "./prepare.ts";
import { costOf, type Usage } from "./pricing.ts";
import { correction, systemPrompt } from "./prompts.ts";
import { noContest, publicJudgment } from "./publish.ts";
import { agreedMargin, disputeBrief, escalationReasons } from "./route.ts";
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
  route: "agreement" | "reviewed" | "insufficient_material";
  reasons: EscalationReason[];
  primary: { winner: string; margin: MarginLevel } | null;
  independent: { winner: string; margin: MarginLevel } | null;
  chief: { winner: string; margin: MarginLevel } | null;
}

export type Result =
  | { kind: "final"; judgment: PublicJudgment; trace: Trace }
  /** Out of time: run again; the finished calls are kept. */
  | { kind: "continue" };

export interface Deps {
  config: JudgeConfig;
  ask: AskModel;
  store: CallStore;
  /** Milliseconds left in this run. */
  timeLeft: () => number;
  /** Evaluations only: other names or listing order, to measure whether they matter. */
  labels?: (role: Role) => Labels;
}

/** One corrected retry, then the answer is unusable. */
const MAX_ANSWERS = 2;

class OutOfTime extends Error {}

const brief = (j: CompactJudgment | null) => (j ? { winner: j.verdict.winner, margin: marginOf(j) } : null);

export async function adjudicate(d: DebateInput, deps: Deps): Promise<Result> {
  if (d.turns.length === 0) {
    return {
      kind: "final",
      judgment: noContest(d, "No arguments were submitted.", "No arguments were submitted, so there is nothing to judge. Ratings were not changed."),
      trace: { route: "insufficient_material", reasons: [], primary: null, independent: null, chief: null },
    };
  }
  const labelsOf = deps.labels ?? labelsFor;
  const saved = (await deps.store.load()).filter((c) => c.prompt_version === VERSIONS.prompt);

  /** A role's checked judgment, or null if it couldn't produce one. Throws ServiceError or OutOfTime. */
  async function judge<T extends CompactJudgment>(role: Role, extra: string, read: (content: string) => Checked<T>): Promise<T | null> {
    const mine = saved.filter((c) => c.role === role && c.error === null);
    const done = mine.find((c) => c.valid);
    if (done) return done.output as T;
    // The two first judges get their two answers across all runs; the chief, in each run.
    const used = role === "chief" ? 0 : mine.length;
    const labels = labelsOf(role);
    const base: Message[] = [
      { role: "system", content: systemPrompt(role) },
      { role: "user", content: userMessage(d, labels, extra) },
    ];
    let messages = base;
    let config = deps.config[role];
    for (let n = used; n < MAX_ANSWERS; n++) {
      if (n > used && deps.timeLeft() < CORRECTION_MIN_MS) throw new OutOfTime();
      const request: Request = {
        config, messages,
        schemaName: role === "independent" ? "compact_judgment" : "full_judgment",
        schema: role === "independent" ? compactSchema(idsOf(labels)) : fullSchema(idsOf(labels), role === "chief"),
        timeoutMs: Math.min(config.timeoutMs, deps.timeLeft()),
      };
      const started = Date.now();
      const record = { role, model: config.model, effort: config.effort, prompt_version: VERSIONS.prompt };
      let reply;
      try {
        reply = await deps.ask(request);
      } catch (error) {
        const message = error instanceof ServiceError ? error.message : "The request failed";
        await deps.store.save({ ...record, valid: false, output: null, problems: [], usage: null, cost_usd: null, latency_ms: Date.now() - started, error: message });
        throw error;
      }
      const checked: Checked<T> = reply.content === null
        ? { ok: false, problems: [`No usable answer (${reply.problem})`] }
        : read(reply.content);
      await deps.store.save({
        ...record, model: reply.model,
        valid: checked.ok, output: checked.ok ? checked.value : null, problems: checked.ok ? [] : checked.problems,
        // Priced by the model asked for: the reply may name a dated version of it.
        usage: reply.usage, cost_usd: costOf(config.model, reply.usage), latency_ms: Date.now() - started, error: null,
      });
      if (checked.ok) return checked.value;
      if (reply.problem === "cut_off") config = { ...config, maxOutputTokens: Math.round(config.maxOutputTokens * 1.5) };
      messages = reply.content === null
        ? base
        : [...base, { role: "assistant", content: reply.content }, { role: "user", content: correction(checked.problems) }];
    }
    return null;
  }

  try {
    // Both at once. If one fails to arrive, the other's answer is still saved for the next run.
    const pair = await Promise.allSettled([
      judge<FullJudgment>("primary", "", (c) => readFull(c, d, labelsOf("primary"))),
      judge<CompactJudgment>("independent", "", (c) => readCompact(c, d, labelsOf("independent"))),
    ]);
    const failed = pair.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    // A real failure outranks running out of time, so an outage can't look like progress.
    const worst = failed.find((r) => !(r.reason instanceof OutOfTime)) ?? failed[0];
    if (worst) throw worst.reason;
    const primary = (pair[0] as PromiseFulfilledResult<FullJudgment | null>).value;
    const independent = (pair[1] as PromiseFulfilledResult<CompactJudgment | null>).value;

    const reasons = escalationReasons(primary, independent, d);
    const trace: Trace = { route: "agreement", reasons, primary: brief(primary), independent: brief(independent), chief: null };
    if (reasons.length === 0) return settle(d, primary!, agreedMargin(primary!, independent!), trace);

    const chiefSaved = saved.some((c) => c.role === "chief" && c.valid);
    if (!chiefSaved && deps.timeLeft() < CHIEF_MIN_MS) return { kind: "continue" };
    const dispute = disputeBrief(reasons, primary, independent, labelsOf("independent"), labelsOf("chief"));
    const chief = await judge<FullJudgment>("chief", dispute, (c) => readFull(c, d, labelsOf("chief"), true));
    // Not a draw: nobody judged the debate. The run fails and is tried again later.
    if (!chief) throw new Error("The chief adjudicator gave no usable judgment");
    return settle(d, chief, marginOf(chief), { ...trace, route: "reviewed", chief: brief(chief) });
  } catch (error) {
    if (error instanceof OutOfTime) return { kind: "continue" };
    throw error;
  }
}

function settle(d: DebateInput, j: FullJudgment, margin: MarginLevel, trace: Trace): Result {
  if (j.verdict.winner === "insufficient_material") {
    return {
      kind: "final",
      judgment: noContest(d, "There wasn’t enough argument to judge.", "Neither player put forward enough of an argument to judge, so the debate has no result. Ratings were not changed."),
      trace: { ...trace, route: "insufficient_material" },
    };
  }
  return { kind: "final", judgment: publicJudgment(d, j, margin, trace.route === "reviewed"), trace };
}
