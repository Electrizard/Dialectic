// The judge end to end with a fake OpenAI on the host (port 12112, reached
// through OPENAI_API_URL in functions.env): what is sent, what is stored, and
// what the moderation check does. Nothing here talks to the real OpenAI.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LEGAL } from "./fixtures";

const url = process.env.LOCAL_SUPABASE_URL!;
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY!;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY!;
const FAKE_OPENAI_PORT = 12112;

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const run = randomUUID().slice(0, 8);
const createdUsers: string[] = [];

// ------------------------------------------------------------ fake OpenAI
const openai = {
  chatRequests: [] as Record<string, unknown>[],
  moderationRequests: [] as { input: string[]; model: string }[],
  reasoning: "Player 1 engaged with the objections; Player 2 restated their case.",
  failChat: false,
};
const FLAG_WORD = "FLAGTHIS"; // moderation flags any text containing it

function judgmentJson() {
  return JSON.stringify({
    winner: "Player 1",
    reasoning: openai.reasoning,
    criteria_assessments: {
      player1: { clarity: "High", relevance: "On-topic", coherence: "Logical", responsiveness: "Engaged", justification: "Partial", logical_validity: "Valid" },
      player2: { clarity: "Medium", relevance: "On-topic", coherence: "Incomplete", responsiveness: "Avoided", justification: "Partial", logical_validity: "Questionable" },
    },
    detailed_analysis: { overall_assessment: "Player 1 was more responsive." },
    minimum_standards_met: { player1: true, player2: true },
  });
}

let server: Server;

// ------------------------------------------------------------ helpers
async function signedInUser(name: string): Promise<{ id: string; client: SupabaseClient; token: string; username: string }> {
  const email = `${name}-${run}@test.local`;
  const password = `pw-${randomUUID()}`;
  const username = `${name}_${run}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username, ...LEGAL } });
  if (error) throw error;
  createdUsers.push(data.user.id);
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: session, error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, client, token: session.session!.access_token, username };
}

async function callJudge(token: string, debateId: string) {
  const res = await fetch(`${url}/functions/v1/ai-judge`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ debate_id: debateId }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

type Player = Awaited<ReturnType<typeof signedInUser>>;

/** Two players debate the given arguments and agree to end; returns the debate ID. */
async function playDebate(a: Player, b: Player, args: string[]): Promise<string> {
  await admin.from("matchmaking_queue").delete().neq("user_id", "00000000-0000-0000-0000-000000000000");
  await a.client.rpc("join_queue", { p_queue_type: "quick_play" });
  const { data: debateId, error } = await b.client.rpc("join_queue", { p_queue_type: "quick_play" });
  if (error || !debateId) throw error ?? new Error("no match");
  await admin.from("debates").update({ turn_started_at: new Date(Date.now() - 1000).toISOString() }).eq("id", debateId);
  for (const message of args) {
    const { data } = await a.client.from("debates").select("current_turn").eq("id", debateId).single();
    const mover = data!.current_turn === a.id ? a : b;
    const sent = await mover.client.rpc("submit_turn", { p_debate_id: debateId, p_message: message });
    if (sent.error) throw sent.error;
  }
  await a.client.rpc("request_end", { p_debate_id: debateId });
  await b.client.rpc("respond_end", { p_debate_id: debateId, p_accept: true });
  return debateId;
}

let ann: Player;
let ben: Player;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    let status = 200;
    let reply: unknown;
    if (req.url === "/v1/chat/completions") {
      openai.chatRequests.push(body);
      if (openai.failChat) {
        status = 500;
        reply = { error: { message: "fake outage" } };
      } else {
        reply = { choices: [{ message: { role: "assistant", content: judgmentJson() } }] };
      }
    } else if (req.url === "/v1/moderations") {
      openai.moderationRequests.push(body);
      reply = {
        results: (body.input as string[]).map((t) => {
          const hit = t.includes(FLAG_WORD);
          return { flagged: hit, categories: { harassment: hit, violence: false } };
        }),
      };
    } else {
      status = 404;
      reply = { error: { message: `fake OpenAI: no route ${req.url}` } };
    }
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(reply));
  });
  await new Promise<void>((resolve) => server.listen(FAKE_OPENAI_PORT, "0.0.0.0", resolve));
  [ann, ben] = await Promise.all([signedInUser("ann"), signedInUser("ben")]);
});

afterAll(async () => {
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  await new Promise((resolve) => server?.close(resolve));
});

async function storedJudgment(debateId: string) {
  const { data } = await admin.from("debates").select("ai_judgment, winner_id, result_processed").eq("id", debateId).single();
  return { ...data!, judgment: JSON.parse(data!.ai_judgment!) };
}

async function flags(debateId: string) {
  const { data } = await admin.from("reports").select("source, reason, categories").eq("debate_id", debateId);
  return data ?? [];
}

// ------------------------------------------------------------ tests
describe("what the judge sends", () => {
  let debateId: string;

  it("judges a debate once and records the result", async () => {
    debateId = await playDebate(ann, ben, [`I am ${ann.username} and I say yes`, "I say no, for three reasons"]);
    const res = await callJudge(ann.token, debateId);
    expect(res.status).toBe(200);
    expect(res.body.applied).toBe(true);
    const stored = await storedJudgment(debateId);
    expect(stored.result_processed).toBe(true);
    expect(stored.judgment.winner).toBe("Player 1");
    expect(stored.judgment.moderation_hold).toBeUndefined();

    // A second request judges nothing and sends nothing.
    const sent = openai.chatRequests.length;
    expect((await callJudge(ben.token, debateId)).body.message).toBe("Nothing to judge");
    expect(openai.chatRequests.length).toBe(sent);
  });

  it("labels the players instead of naming them, and asks OpenAI not to store it", async () => {
    const request = openai.chatRequests.at(-1)!;
    expect(request.store).toBe(false);
    const text = JSON.stringify(request.messages);
    // Either player may open, so turn 1 can be either label.
    expect(text).toMatch(/Player 1 \(turn [12]\)/);
    expect(text).toMatch(/Player 2 \(turn [12]\)/);
    // ann typed her own name into her argument (hers to send); ben's never appears.
    expect(text).not.toContain(ben.username);
    expect(text).not.toContain("PARTICIPANTS");
    expect(text).not.toContain(ann.id);
    expect(text).not.toContain(ben.id);
  });

  it("runs the arguments and the verdict through moderation without flagging clean text", async () => {
    const inputs = openai.moderationRequests.flatMap((r) => r.input);
    expect(inputs).toContain("I say no, for three reasons");
    expect(inputs).toContain(openai.reasoning);
    expect(await flags(debateId)).toEqual([]);
  });
});

describe("moderation flags", () => {
  it("records a flagged argument for review without changing the result", async () => {
    const debateId = await playDebate(ann, ben, [`An opening ${FLAG_WORD}`, "A calm reply"]);
    expect((await callJudge(ann.token, debateId)).status).toBe(200);
    const stored = await storedJudgment(debateId);
    expect(stored.judgment.winner).toBe("Player 1");
    expect(stored.judgment.moderation_hold).toBeUndefined();
    const rows = await flags(debateId);
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe("automatic");
    expect(rows[0].categories).toEqual(["harassment"]);
  });

  it("holds a flagged verdict's words for review, but still decides the debate", async () => {
    openai.reasoning = `Player 1 wins ${FLAG_WORD}`;
    try {
      const debateId = await playDebate(ann, ben, ["Yes", "No"]);
      expect((await callJudge(ann.token, debateId)).status).toBe(200);
      const stored = await storedJudgment(debateId);
      expect(stored.winner_id).toBe(stored.judgment.winner_id);
      expect(stored.judgment.moderation_hold).toBe(true);
      expect((await flags(debateId)).map((r) => r.reason)).toEqual(["verdict"]);

      await admin.rpc("admin_release_judgment", { p_debate_id: debateId });
      expect((await storedJudgment(debateId)).judgment.moderation_hold).toBeUndefined();
    } finally {
      openai.reasoning = "Player 1 engaged with the objections; Player 2 restated their case.";
    }
  });
});

describe("when the judge fails", () => {
  it("retries, then closes the debate as a no contest without touching ratings", async () => {
    openai.failChat = true;
    try {
      const debateId = await playDebate(ann, ben, ["Yes", "No"]);
      const { data: before } = await admin.from("profiles").select("user_id, elo_rating").in("user_id", [ann.id, ben.id]);
      expect((await callJudge(ann.token, debateId)).status).toBe(502);
      for (let attempt = 2; attempt <= 3; attempt++) {
        // Let the claim go stale, as the maintenance job would.
        await admin.from("debates").update({ judging_started_at: new Date(Date.now() - 10 * 60_000).toISOString() }).eq("id", debateId);
        await callJudge(ann.token, debateId);
      }
      const stored = await storedJudgment(debateId);
      expect(stored.result_processed).toBe(true);
      expect(stored.judgment.winner).toBe("No contest");
      const { data: after } = await admin.from("profiles").select("user_id, elo_rating").in("user_id", [ann.id, ben.id]);
      expect(after).toEqual(expect.arrayContaining(before!));
    } finally {
      openai.failChat = false;
    }
  });
});
