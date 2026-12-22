// End-to-end checks through the real HTTP APIs of the local Supabase stack:
// sign-in, PostgREST RPCs and grants, and the Edge Functions.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CRON_HEADERS, LEGAL } from "./fixtures";

const url = process.env.LOCAL_SUPABASE_URL!;
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY!;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY!;

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const run = randomUUID().slice(0, 8);
const createdUsers: string[] = [];

async function signedInUser(name: string): Promise<{ id: string; client: SupabaseClient; token: string }> {
  const email = `${name}-${run}@test.local`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { username: `${name}_${run}`, ...LEGAL },
  });
  if (error) throw error;
  createdUsers.push(data.user.id);
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: session, error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, client, token: session.session!.access_token };
}

async function callFunction(name: string, token: string | null, body: unknown, extra: Record<string, string> = {}) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

let alice: Awaited<ReturnType<typeof signedInUser>>;
let bob: Awaited<ReturnType<typeof signedInUser>>;
let carol: Awaited<ReturnType<typeof signedInUser>>;

beforeAll(async () => {
  [alice, bob, carol] = await Promise.all([signedInUser("alice"), signedInUser("bob"), signedInUser("carol")]);
});

afterAll(async () => {
  // Deletes the sign-ins; profiles, debates and messages stay in the local database
  // (nothing cascades from auth.users any more).
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
});

describe("API security boundary", () => {
  it("rejects the Elo function for signed-in and anonymous callers", async () => {
    const asUser = await alice.client.rpc("update_elo_ratings", { winner_id: alice.id, loser_id: bob.id, is_tie: false });
    expect(asUser.error).not.toBeNull();
    const anon = createClient(url, anonKey, { auth: { persistSession: false } });
    const asAnon = await anon.rpc("update_elo_ratings", { winner_id: alice.id, loser_id: bob.id, is_tie: false });
    expect(asAnon.error).not.toBeNull();
  });

  it("rejects direct profile writes", async () => {
    const { error } = await alice.client.from("profiles").update({ is_premium: true }).eq("user_id", alice.id);
    expect(error?.code).toBe("42501");
  });

  it("returns the caller's profile", async () => {
    const { data, error } = await alice.client.rpc("get_my_profile");
    expect(error).toBeNull();
    expect(data.username).toBe(`alice_${run}`);
    expect(data.debates_today).toBe(0);
  });
});

describe("ranked game through the API", () => {
  let debateId: string;

  it("matches two Quick Play players", async () => {
    const first = await alice.client.rpc("join_queue", { p_queue_type: "quick_play" });
    expect(first.error).toBeNull();
    expect(first.data).toBeNull();
    const second = await bob.client.rpc("join_queue", { p_queue_type: "quick_play" });
    expect(second.error).toBeNull();
    debateId = second.data;
    expect(debateId).toBeTruthy();
    // Alice's next poll finds the same debate.
    const poll = await alice.client.rpc("try_match");
    expect(poll.data).toBe(debateId);
  });

  it("holds the first clock for the start grace period", async () => {
    const { data: debate } = await alice.client.from("debates").select("current_turn, started_at, turn_started_at, player1_time_remaining").eq("id", debateId).single();
    const { data: serverNow } = await alice.client.rpc("server_now");
    expect(new Date(debate!.turn_started_at).getTime() - new Date(debate!.started_at).getTime()).toBe(8000);
    expect(new Date(debate!.turn_started_at).getTime()).toBeGreaterThan(new Date(serverNow).getTime());
    const mover = debate!.current_turn === alice.id ? alice : bob;
    const early = await mover.client.rpc("submit_turn", { p_debate_id: debateId, p_message: "Too early" });
    expect(early.error?.message).toBe("The debate has not started yet");
    // Skip the rest of the wait (the database tests cover the edges).
    await admin.from("debates").update({ turn_started_at: new Date(Date.now() - 1000).toISOString() }).eq("id", debateId);
  });

  it("enforces turn order", async () => {
    const { data: debate } = await alice.client.from("debates").select("current_turn").eq("id", debateId).single();
    const [mover, waiter] = debate!.current_turn === alice.id ? [alice, bob] : [bob, alice];
    const wrong = await waiter.client.rpc("submit_turn", { p_debate_id: debateId, p_message: "Out of turn" });
    expect(wrong.error?.message).toBe("It is not your turn");
    const ok = await mover.client.rpc("submit_turn", { p_debate_id: debateId, p_message: "Opening argument" });
    expect(ok.error).toBeNull();
    expect(ok.data.status).toBe("ok");
    const reply = await waiter.client.rpc("submit_turn", { p_debate_id: debateId, p_message: "Rebuttal\nwith a line break" });
    expect(reply.error).toBeNull();
    const { data: messages } = await alice.client
      .from("debate_messages").select("turn_number, message").eq("debate_id", debateId).order("turn_number");
    expect(messages).toEqual([
      { turn_number: 1, message: "Opening argument" },
      { turn_number: 2, message: "Rebuttal\nwith a line break" },
    ]);
  });

  it("ai-judge refuses unauthenticated callers and non-participants", async () => {
    expect((await callFunction("ai-judge", null, { debate_id: debateId })).status).toBe(401);
    expect((await callFunction("ai-judge", carol.token, { debate_id: debateId })).status).toBe(404);
  });

  it("ai-judge does nothing while the debate is still running", async () => {
    const res = await callFunction("ai-judge", alice.token, { debate_id: debateId });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe("Nothing to judge");
  });

  it("the maintenance job finishes a debate whose clock ran out", async () => {
    // Simulate the current player's clock having run out 10 minutes ago.
    await admin.from("debates").update({ turn_started_at: new Date(Date.now() - 600_000).toISOString() }).eq("id", debateId);
    // Only the cron job's secret (or the service role) may run it.
    expect((await callFunction("auto-abort-check", anonKey, {})).status).toBe(401);
    expect((await callFunction("auto-abort-check", null, {}, { "x-cron-secret": "wrong" })).status).toBe(401);
    expect((await callFunction("auto-abort-check", alice.token, {})).status).toBe(401);
    const res = await callFunction("auto-abort-check", null, {}, CRON_HEADERS);
    expect(res.status).toBe(200);
    expect(res.body.timed_out).toBeGreaterThanOrEqual(1);
    const { data } = await alice.client.from("debates").select("status, ended_reason").eq("id", debateId).single();
    expect(data).toEqual({ status: "finished", ended_reason: "timeout" });
  });
});

describe("no-contest judging", () => {
  it("records a debate with no arguments as a no contest without changing Elo", async () => {
    await alice.client.rpc("join_queue", { p_queue_type: "quick_play" });
    const { data: debateId } = await carol.client.rpc("join_queue", { p_queue_type: "quick_play" });
    expect(debateId).toBeTruthy();

    expect((await alice.client.rpc("request_end", { p_debate_id: debateId })).error).toBeNull();
    const accepted = await carol.client.rpc("respond_end", { p_debate_id: debateId, p_accept: true });
    expect(accepted.data).toBe(true);

    const res = await callFunction("ai-judge", carol.token, { debate_id: debateId });
    expect(res.status).toBe(202);
    // Judging goes on in the background, even when there is nothing to read.
    for (let i = 0; i < 50; i++) {
      const { data } = await carol.client.from("debates").select("result_processed").eq("id", debateId).single();
      if (data?.result_processed) break;
      await new Promise((r) => setTimeout(r, 100));
    }

    const again = await callFunction("ai-judge", carol.token, { debate_id: debateId });
    expect(again.body.message).toBe("Nothing to judge");

    const { data: debate } = await carol.client
      .from("debates").select("result_processed, ended_reason, winner_id, ai_judgment").eq("id", debateId).single();
    expect(debate!.result_processed).toBe(true);
    expect(debate!.ended_reason).toBe("no_contest");
    expect(debate!.winner_id).toBeNull();
    expect(JSON.parse(debate!.ai_judgment!).winner).toBe("No contest");

    const { data: profile } = await carol.client.rpc("get_my_profile");
    expect(profile.elo_rating).toBe(1200);
    expect(profile.ties).toBe(0);
  });
});

describe("custom games through the API", () => {
  it("creates, previews (even signed out) and joins an invite exactly once", async () => {
    const { data: code, error } = await carol.client.rpc("create_custom_game", {
      p_topic: "Cats make better pets than dogs", p_side: "affirm", p_time_limit: 60,
    });
    expect(error).toBeNull();

    const anon = createClient(url, anonKey, { auth: { persistSession: false } });
    const preview = await anon.rpc("get_custom_game", { p_invite_code: code });
    expect(preview.data).toEqual([expect.objectContaining({
      topic: "Cats make better pets than dogs", creator_side: "affirm", time_limit: 60,
      creator_username: `carol_${run}`, is_creator: false,
    })]);

    // Others cannot list invites.
    const listed = await bob.client.from("custom_games").select("id");
    expect(listed.data).toEqual([]);

    // bob's ranked debate has finished, so he is free to join.
    const joined = await bob.client.rpc("join_custom_game", { p_invite_code: code });
    expect(joined.error).toBeNull();
    const again = await alice.client.rpc("join_custom_game", { p_invite_code: code });
    expect(again.error?.message).toBe("This invite link is invalid or has already been used");
  });
});
