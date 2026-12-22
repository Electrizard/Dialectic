// Judges a finished debate and records the result exactly once.
//
// Callers: a participant of the debate (user JWT), or the maintenance function
// (service role key). The answer is 202 as soon as the debate is claimed: judging
// goes on in the background and the players' page follows the debate row.
//
// The judging itself is in _shared/adjudicator (see docs/adjudicator.md). This
// file loads the debate, runs it, and records the outcome. The database does the
// bookkeeping:
//   claim_debate_judging    only one judge at a time; stale claims retry after 5 min
//   release_debate_judging  hands over to a fresh run when time is short
//   set_judging_stage       what the waiting players may see of the progress
//   apply_debate_result     writes the result and applies Elo exactly once
//
// Privacy (Privacy Policy, "AI judging"): OpenAI receives the proposition, the
// sides and the arguments under neutral labels, never usernames, notes or drafts,
// and every request sets `store: false`. Arguments and the verdict also go through
// OpenAI's moderation check; a flag is recorded for review (and a flagged verdict's
// words are held from view) but never changes the result.
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { loadConfig, loadMode, MAX_JUDGING_ATTEMPTS, RUN_BUDGET_MS, VERSIONS } from "../_shared/adjudicator/config.ts";
import { openaiClient } from "../_shared/adjudicator/openai.ts";
import { adjudicate, type CallRecord, type CallStore, type Stage } from "../_shared/adjudicator/pipeline.ts";
import { noContest, proseOf } from "../_shared/adjudicator/publish.ts";
import type { DebateInput, PublicJudgment } from "../_shared/adjudicator/types.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MODERATION_MODEL = "omni-moderation-latest";
// OPENAI_API_URL points at a fake OpenAI in local tests only.
const OPENAI_API_URL = (Deno.env.get("OPENAI_API_URL") ?? "https://api.openai.com").replace(/\/+$/, "");

type Json = Record<string, unknown>;

interface Debate {
  id: string;
  topic: string;
  player1_id: string;
  player2_id: string;
  player1_side: string | null;
  player2_side: string | null;
  source: string;
  ended_reason: string | null;
  judging_attempts: number;
}

function json(body: Json, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

/**
 * OpenAI's moderation check on some texts. Returns the flagged categories, or
 * null when nothing was flagged. Never throws: a failed check is logged and
 * treated as no flag, so it can't hold up a result.
 */
async function moderate(apiKey: string, texts: string[]): Promise<string[] | null> {
  const input = texts.filter((t) => t.trim() !== "");
  if (input.length === 0) return null;
  try {
    const response = await fetch(`${OPENAI_API_URL}/v1/moderations`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: MODERATION_MODEL, input }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`moderation API error ${response.status}`);
    const body = await response.json();
    const flagged = new Set<string>();
    for (const r of body?.results ?? []) {
      if (!r?.flagged) continue;
      for (const [category, hit] of Object.entries(r.categories ?? {})) if (hit) flagged.add(category);
      if (flagged.size === 0) flagged.add("flagged");
    }
    return flagged.size ? [...flagged].sort() : null;
  } catch (error) {
    console.error("Moderation check failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** The finished calls of this debate, kept so a retry doesn't pay for them again. */
function callStore(debateId: string): CallStore {
  return {
    async load() {
      const { data, error } = await admin.from("adjudication_calls")
        .select("role, model, effort, prompt_version, valid, output, problems, latency_ms, error")
        .eq("debate_id", debateId).order("id");
      if (error) throw error;
      // A judgment whose text was cleared can't be reused.
      return (data ?? []).filter((c) => !c.valid || c.output)
        .map((c) => ({ ...c, problems: c.problems ?? [], usage: null, cost_usd: null }) as CallRecord);
    },
    async save({ usage, ...c }) {
      const { error } = await admin.from("adjudication_calls").insert({
        debate_id: debateId, ...c,
        input_tokens: usage?.input ?? null, cached_tokens: usage?.cached ?? null,
        output_tokens: usage?.output ?? null, reasoning_tokens: usage?.reasoning ?? null,
      });
      // Losing a record costs money on a retry, but mustn't cost the players their result.
      if (error) console.error(`Saving a ${c.role} call for ${debateId} failed:`, error.message);
    },
  };
}

function debateInput(d: Debate, messages: { user_id: string; message: string; turn_number: number }[]): DebateInput {
  const p1For = d.player1_side === "affirm" || (d.player1_side !== "negate" && d.player2_side !== "affirm");
  return {
    matchId: d.id,
    topic: d.topic,
    sides: p1For ? { A: "affirmative", B: "negative" } : { A: "negative", B: "affirmative" },
    turns: messages.map((m) => ({ turn: m.turn_number, player: m.user_id === d.player1_id ? "A" : "B", text: m.message })),
    ranked: d.source === "ranked",
    termination: d.ended_reason === "timeout" ? "time_expired" : d.ended_reason === "agreed_end" ? "mutual_agreement" : "other",
  };
}

async function record(debate: Debate, judgment: PublicJudgment): Promise<boolean> {
  const winnerId = judgment.result.winner === "A" ? debate.player1_id : judgment.result.winner === "B" ? debate.player2_id : null;
  const { data, error } = await admin.rpc("apply_debate_result", {
    p_debate_id: debate.id,
    p_winner_id: winnerId,
    p_judgment: JSON.stringify({ ...judgment, winner_id: winnerId }),
    p_rated: judgment.result.type !== "no_contest",
  });
  if (error) throw error;
  return data === true;
}

async function note(debateId: string, values: Json) {
  const { error } = await admin.from("adjudications").update(values).eq("debate_id", debateId);
  if (error) console.error(`Updating the adjudication record of ${debateId} failed:`, error.message);
}

/**
 * Shows the players which stage has really begun. In order, one after another, and never
 * waited for by the judging; `done` lets the run finish them before it records anything.
 */
function progress(debate: Debate) {
  let last: Promise<unknown> = Promise.resolve();
  const say = (stage: Stage | null) => {
    last = last.then(() => admin.rpc("set_judging_stage", { p_debate_id: debate.id, p_attempt: debate.judging_attempts, p_stage: stage }))
      .then((r) => { if (r?.error) console.error(`Showing the stage of ${debate.id} failed:`, r.error.message); }, () => {});
  };
  return { say, done: () => last };
}

async function judge(debate: Debate, startedAt: number): Promise<void> {
  let input = debateInput(debate, []);
  const stages = progress(debate);
  // Measured from the moment the request arrived.
  const steps: Record<string, number> = { claimed: Date.now() - startedAt };
  try {
    // Three reads and writes that don't depend on each other. The judges wait for the slowest, not the sum.
    const store = callStore(debate.id), saved = store.load();
    saved.catch(() => {}); // reported below, where it is awaited
    const [started, found] = await Promise.all([
      admin.from("adjudications").upsert({
        debate_id: debate.id, prompt_version: VERSIONS.prompt, rubric_version: VERSIONS.rubric,
        policy_version: VERSIONS.policy, motion_version: VERSIONS.motions, schema_version: VERSIONS.schema,
      }, { onConflict: "debate_id" }),
      admin.from("debate_messages").select("user_id, message, turn_number")
        .eq("debate_id", debate.id).order("turn_number", { ascending: true }),
    ]);
    if (started.error) throw started.error;
    if (found.error) throw found.error;
    input = debateInput(debate, found.data ?? []);
    steps.prepared = Date.now() - startedAt;

    const apiKey = Deno.env.get("OPENAI_API_KEY") ?? "";
    if (!apiKey && input.turns.length > 0) throw new Error("OPENAI_API_KEY is not set");
    // The arguments are known already, so their check runs beside the judging. It never affects it.
    const transcriptCheck = input.turns.length > 0 ? moderate(apiKey, [input.topic, ...input.turns.map((t) => t.text)]) : Promise.resolve(null);
    const result = await adjudicate(input, {
      mode: loadMode((name) => Deno.env.get(name)),
      config: loadConfig((name) => Deno.env.get(name)),
      ask: openaiClient(apiKey, OPENAI_API_URL),
      store: { ...store, load: () => saved },
      timeLeft: () => RUN_BUDGET_MS - (Date.now() - startedAt),
      onStage: stages.say,
    });

    if (result.kind === "continue") {
      await stages.done();
      const { data: released, error } = await admin.rpc("release_debate_judging", { p_debate_id: debate.id });
      if (error || !released) throw new Error("Judging ran out of time");
      // A fresh run with its own time limit. If this request is lost, the every-minute job sends another.
      await fetch(`${supabaseUrl}/functions/v1/ai-judge`, {
        method: "POST",
        headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ debate_id: debate.id }),
      }).catch((e) => console.error(`Continuing ${debate.id} failed`, e));
      return;
    }

    const { judgment, trace } = result;
    const judged = judgment.result.type !== "no_contest";
    steps.judged = Date.now() - startedAt;
    const [transcriptFlags, verdictFlags] = judged
      ? await Promise.all([transcriptCheck, moderate(apiKey, proseOf(judgment)), stages.done()])
      : [null, null];
    steps.moderated = Date.now() - startedAt;
    // A flagged verdict still decides the debate; only its words wait for review.
    const applied = await record(debate, { ...judgment, ...(verdictFlags && { moderation_hold: true as const }) });

    steps.recorded = Date.now() - startedAt;

    const { claimed, prepared, judged: verdictAt, moderated, recorded } = steps, { total, ...parts } = result.timings;
    await note(debate.id, {
      timings: {
        ...parts, judging_overhead: Math.max(0, total - parts.first_judges - parts.chief),
        claim: claimed, database_before: prepared - claimed, moderation_wait: moderated - verdictAt, database_record: recorded - moderated, whole_run: recorded,
      },
      status: "final", route: trace.route, escalation_reasons: trace.reasons, trace,
      winner: judged ? judgment.result.winner ?? "draw" : null, margin: judgment.result.margin?.level ?? null,
      finished_at: new Date().toISOString(), last_error: null,
    });
    for (const [target, categories] of [["transcript", transcriptFlags], ["verdict", verdictFlags]] as const) {
      if (!categories || !applied) continue;
      const { error } = await admin.rpc("record_moderation_flag", { p_debate_id: debate.id, p_target: target, p_categories: categories });
      if (error) console.error(`Recording the ${target} moderation flag failed:`, error.message);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : (error as { message?: string })?.message ?? "Unknown error";
    console.error(`Judging debate ${debate.id} failed (attempt ${debate.judging_attempts}):`, message);
    stages.say(null);
    await Promise.all([note(debate.id, { last_error: message.slice(0, 300) }), stages.done()]);
    // Otherwise the claim expires after 5 minutes and the maintenance job tries again.
    if (debate.judging_attempts < MAX_JUDGING_ATTEMPTS) return;
    // A technical failure is never a draw: nobody's rating moves.
    try {
      await record(debate, noContest(input, "The judge couldn’t assess this debate.",
        "The AI judge could not evaluate this debate, so it was closed as a no contest. Ratings were not changed."));
      await note(debate.id, { status: "failed", route: "technical_failure", finished_at: new Date().toISOString() });
    } catch (inner) {
      console.error("Recording no contest failed:", inner);
    }
  }
}

Deno.serve(async (req) => {
  const startedAt = Date.now();
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let debateId: string;
  try {
    const body = await req.json();
    debateId = body?.debate_id;
    if (typeof debateId !== "string" || !/^[0-9a-f-]{36}$/i.test(debateId)) {
      return json({ error: "debate_id is required" }, 400);
    }
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  // Authorize: the service role, or a signed-in participant of this debate.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Unauthorized" }, 401);
  if (token !== serviceKey) {
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData.user) return json({ error: "Unauthorized" }, 401);
    const { data: players } = await admin
      .from("debates").select("player1_id, player2_id").eq("id", debateId).maybeSingle();
    if (!players || ![players.player1_id, players.player2_id].includes(userData.user.id)) {
      return json({ error: "Debate not found" }, 404);
    }
  }

  // Claim it. Null means already judged, still being judged, or not finished.
  const { data: claimed, error: claimError } = await admin.rpc("claim_debate_judging", { p_debate_id: debateId });
  if (claimError) {
    console.error("claim failed", claimError);
    return json({ error: "Could not claim debate for judging" }, 500);
  }
  if (!claimed) return json({ success: true, message: "Nothing to judge" });

  const work = judge(claimed as Debate, startedAt);
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(work);
  else await work;
  return json({ success: true, judging: true }, 202);
});
