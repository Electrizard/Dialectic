// Judges a finished debate with OpenAI and records the result exactly once.
//
// Callers: a participant of the debate (user JWT), or the maintenance function
// (service role key). The database does the bookkeeping:
//   claim_debate_judging  - only one judge at a time; stale claims retry after 5 min
//   apply_debate_result   - writes the result and applies Elo exactly once
//
// Privacy (Privacy Policy, "AI judging"): OpenAI receives the proposition and
// the arguments labelled "Player 1" / "Player 2", never usernames, notes or
// drafts, and every request sets `store: false`. Arguments and the verdict
// also go through OpenAI's moderation check; a flag is recorded for review
// (and a flagged verdict is held from view) but never changes the result.
import { createClient } from "npm:@supabase/supabase-js@2.57.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MODEL = "gpt-3.5-turbo";
const MODERATION_MODEL = "omni-moderation-latest";
// OPENAI_API_URL points at a fake OpenAI in local tests only.
const OPENAI_API_URL = (Deno.env.get("OPENAI_API_URL") ?? "https://api.openai.com").replace(/\/+$/, "");
const MAX_ATTEMPTS = 3;

type Json = Record<string, unknown>;

interface Debate {
  id: string;
  topic: string;
  player1_id: string;
  player2_id: string;
  source: string;
  judging_attempts: number;
}

function json(body: Json, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const SYSTEM_PROMPT = `You are an AI Debate Adjudicator implementing a dual-lens evaluation framework. Your role is to assess debates using independent standards first, then comparative analysis second. You evaluate arguments against universal standards, not just relative to each other.

## CORE PHILOSOPHICAL PRINCIPLE
"What makes a good argument?" - You evaluate each argument independently against objective criteria. Even if one argument is better than another, both could fail minimum standards. You can declare no winner if both arguments are inadequate.

## DUAL-LENS FRAMEWORK

### 1. Independent Assessment (Primary)
Each argument is evaluated against universal standards:
- Does it meet minimum thresholds for coherent discourse?
- Is it logically sound on its own merits?
- Does it engage meaningfully with the topic?

### 2. Comparative Assessment (Secondary)
Only after independent evaluation, determine who debated better.
Can declare "No clear winner" if both fail minimum standards.

## SIX EVALUATION CRITERIA

### 1. CLARITY
"Everything that can be said can be said clearly." — Wittgenstein
- Is the argument comprehensible and unambiguous?
- Are key terms defined or used intelligibly?
- Free from excessive jargon or vagueness?
Assessment: High / Medium / Low

### 2. RELEVANCE
"The essence of reasoning is to relate statements to the issue at hand." — Toulmin
- Does it directly address the central proposition?
- Avoids red herrings and tangential points?
- Progresses the debate rather than sidestepping?
Assessment: On-topic / Tangential / Off-topic

### 3. COHERENCE (Internal Consistency)
"The hallmark of truth is coherence." — Hegel
- No self-contradictions within the argument?
- Logical flow without gaps (A → B → C)?
- Premises support conclusions validly?
Assessment: Logical / Incomplete / Contradictory

### 4. RESPONSIVENESS
"Dialogue is only possible when we listen and respond." — Buber
- Engages with opponent's core claims?
- Addresses objections rather than ignoring them?
- Shows genuine engagement vs. restating own position?
Assessment: Engaged / Avoided / Ignored

### 5. JUSTIFICATION
"To assert is not to prove." — Aristotle
- Provides reasons/evidence for claims?
- Distinguishes supported premises from bare assertions?
- Uses appropriate evidential backing?
Assessment: Well-supported / Partial / Unsupported

### 6. LOGICAL VALIDITY
"A valid argument is one where the conclusion follows necessarily from the premises."
- Can be reconstructed into valid logical form?
- Free from formal/informal fallacies?
- Sound inferential structure?
Assessment: Valid / Questionable / Invalid

## OUTPUT FORMAT
You must respond with this exact JSON structure:

{
  "winner": "Player 1" | "Player 2" | "No clear winner",
  "reasoning": "Concise comparative judgment explaining the verdict",
  "criteria_assessments": {
    "player1": {
      "clarity": "High" | "Medium" | "Low",
      "relevance": "On-topic" | "Tangential" | "Off-topic",
      "coherence": "Logical" | "Incomplete" | "Contradictory",
      "responsiveness": "Engaged" | "Avoided" | "Ignored",
      "justification": "Well-supported" | "Partial" | "Unsupported",
      "logical_validity": "Valid" | "Questionable" | "Invalid"
    },
    "player2": { same fields as player1 }
  },
  "detailed_analysis": {
    "player1_strengths": "What this debater did well",
    "player1_weaknesses": "Areas for improvement with specific examples",
    "player2_strengths": "What this debater did well",
    "player2_weaknesses": "Areas for improvement with specific examples",
    "overall_assessment": "Why the winner won or why it's a draw/no winner"
  },
  "minimum_standards_met": {
    "player1": true | false,
    "player2": true | false
  }
}

## EVALUATION APPROACH
1. First assess each argument independently against the six criteria
2. Determine if each meets minimum standards for coherent discourse
3. Only then make comparative judgment
4. Can declare "No clear winner" if both fail standards
5. Focus on logical rigor and topical engagement, not rhetorical style
6. Provide constructive feedback for improvement

## TONE
- Semi-formal and human-readable
- Neutral and precise, avoiding bias
- Structured with clear reasoning
- Slightly supportive, acknowledging effort
- Consistent reference to the six criteria`;

// Throws if the model's answer does not have the fields the app relies on.
function validateJudgment(raw: unknown): Json {
  if (typeof raw !== "object" || raw === null) throw new Error("Judgment is not an object");
  const j = raw as Json;
  if (!["Player 1", "Player 2", "No clear winner"].includes(j.winner as string)) {
    throw new Error(`Unexpected winner value: ${String(j.winner)}`);
  }
  if (typeof j.reasoning !== "string" || j.reasoning.trim() === "") {
    throw new Error("Judgment has no reasoning");
  }
  return j;
}

async function callOpenAI(apiKey: string, transcript: string): Promise<Json> {
  const response = await fetch(`${OPENAI_API_URL}/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      store: false,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Here is the debate to judge:\n\n${transcript}` },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`OpenAI API error ${response.status}: ${(await response.text()).slice(0, 300)}`);
  }
  const body = await response.json();
  const content: string = body?.choices?.[0]?.message?.content ?? "";
  return validateJudgment(JSON.parse(content));
}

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

function verdictTexts(j: Json): string[] {
  const analysis = (j.detailed_analysis ?? {}) as Record<string, unknown>;
  return [j.reasoning, ...Object.values(analysis)].filter((t): t is string => typeof t === "string");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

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
  const debate = claimed as Debate;

  const recordNoContest = async (reasoning: string) => {
    const { error } = await admin.rpc("apply_debate_result", {
      p_debate_id: debate.id,
      p_winner_id: null,
      p_judgment: JSON.stringify({ winner: "No contest", winner_id: null, reasoning }),
      p_rated: false,
    });
    if (error) throw error;
  };

  try {
    const { data: messages, error: messagesError } = await admin.from("debate_messages")
      .select("user_id, message, turn_number")
      .eq("debate_id", debate.id).order("turn_number", { ascending: true });
    if (messagesError) throw messagesError;

    if (!messages || messages.length === 0) {
      await recordNoContest("No arguments were submitted, so there is nothing to judge. Ratings were not changed.");
      return json({ success: true, no_contest: true });
    }

    // Labels only: the judge never learns who the players are.
    const label = (id: string) => (id === debate.player1_id ? "Player 1" : "Player 2");
    let transcript = `DEBATE TOPIC: ${debate.topic}\n\nDEBATE TRANSCRIPT:\n`;
    for (const m of messages) {
      transcript += `\n${label(m.user_id)} (turn ${m.turn_number}):\n${m.message}\n`;
    }

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) throw new Error("OPENAI_API_KEY is not set");
    const [judgment, transcriptFlags] = await Promise.all([
      callOpenAI(apiKey, transcript),
      moderate(apiKey, [debate.topic, ...messages.map((m) => m.message as string)]),
    ]);
    const verdictFlags = await moderate(apiKey, verdictTexts(judgment));

    const winnerId = judgment.winner === "Player 1" ? debate.player1_id
      : judgment.winner === "Player 2" ? debate.player2_id
      : null;
    // A flagged verdict still decides the debate; only its words wait for review.
    const stored = { ...judgment, winner_id: winnerId, ...(verdictFlags && { moderation_hold: true }) };

    const { data: applied, error: applyError } = await admin.rpc("apply_debate_result", {
      p_debate_id: debate.id,
      p_winner_id: winnerId,
      p_judgment: JSON.stringify(stored),
      p_rated: true,
    });
    if (applyError) throw applyError;

    for (const [target, categories] of [["transcript", transcriptFlags], ["verdict", verdictFlags]] as const) {
      if (!categories || !applied) continue;
      const { error } = await admin.rpc("record_moderation_flag", {
        p_debate_id: debate.id, p_target: target, p_categories: categories,
      });
      if (error) console.error(`Recording the ${target} moderation flag failed:`, error.message);
    }
    return json({ success: true, applied, winner_id: winnerId });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Judging debate ${debate.id} failed (attempt ${debate.judging_attempts}):`, message);
    // After the last attempt, close it as a no contest so players are not left waiting.
    if (debate.judging_attempts >= MAX_ATTEMPTS) {
      try {
        await recordNoContest("The AI judge could not evaluate this debate, so it was closed as a no contest. Ratings were not changed.");
        return json({ success: true, no_contest: true });
      } catch (inner) {
        console.error("Recording no contest failed:", inner);
      }
    }
    // Otherwise the claim expires after 5 minutes and the maintenance job retries.
    return json({ error: "Judging failed; it will be retried" }, 502);
  }
});
