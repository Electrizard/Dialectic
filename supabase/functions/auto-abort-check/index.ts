// Debate maintenance, run every minute by the `auto-abort-check` cron job.
//   1. Abort active debates whose current player never made a first move in
//      time (min(2 minutes, half their clock)). No result, no Elo.
//   2. Finish debates whose current player's clock ran out (server clock), even
//      if nobody has the page open.
//   3. Ask ai-judge to judge finished debates that are still unjudged (new
//      timeouts, and retries of failed judging).
//   4. Finish account deletions whose subscription couldn't be canceled because
//      Stripe was unreachable, in the background so debates never wait for it.
//   5. Tell the owner on Discord about new problems, also in the background.
// Every step is idempotent, so extra invocations are harmless.
//
// Callers: the cron job only. It must send either the header
// `x-cron-secret: <CRON_SECRET>` or the service role key as its bearer token;
// anything else is refused, and so is every call when neither is configured.
// (The production cron job's headers are set in the Supabase dashboard: see
// docs/admin-runbook.md, "Scheduled jobs".)
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { sendAlerts } from "../_shared/alerts.ts";
import { MAX_JUDGING_ATTEMPTS } from "../_shared/adjudicator/config.ts";
import { isServiceRole, safeEqual } from "../_shared/billing.ts";
import { retryPendingClosures } from "../_shared/closure.ts";

function authorized(req: Request): boolean {
  const secret = Deno.env.get("CRON_SECRET") ?? "";
  const given = req.headers.get("x-cron-secret") ?? "";
  if (secret !== "" && given !== "" && safeEqual(given, secret)) return true;
  return isServiceRole(req);
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FIRST_MOVE_LIMIT_MS = 120_000;

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (!authorized(req)) return json({ error: "Unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const summary = { aborted: 0, timed_out: 0, judging_requested: 0, errors: 0 };
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;

  const closures = retryPendingClosures(admin)
    .catch((e) => console.error("Retrying account deletions failed", e instanceof Error ? e.message : e));
  const alerts = sendAlerts(admin, Deno.env.get("DISCORD_ALERT_WEBHOOK_URL") ?? "")
    .catch((e) => console.error("Sending alerts failed", e instanceof Error ? e.message : e));
  if (runtime?.waitUntil) runtime.waitUntil(Promise.all([closures, alerts]));

  try {
    // 1. First-move inactivity.
    const { data: active, error: activeError } = await admin
      .from("debates")
      .select("id, player1_id, player2_id, current_turn, player1_time_remaining, player2_time_remaining, turn_started_at")
      .eq("status", "active")
      .not("turn_started_at", "is", null);
    if (activeError) throw activeError;

    for (const d of active ?? []) {
      if (!d.current_turn) continue;
      const { count, error: countError } = await admin
        .from("debate_messages")
        .select("id", { count: "exact", head: true })
        .eq("debate_id", d.id)
        .eq("user_id", d.current_turn);
      if (countError) {
        summary.errors++;
        continue;
      }
      if ((count ?? 0) > 0) continue;

      const isPlayer1 = d.current_turn === d.player1_id;
      const clock = isPlayer1 ? d.player1_time_remaining : d.player2_time_remaining;
      const limitMs = Math.min(FIRST_MOVE_LIMIT_MS, (clock * 1000) / 2);
      if (Date.now() - new Date(d.turn_started_at).getTime() < limitMs) continue;

      const reasoning = `Game automatically aborted: Player ${isPlayer1 ? 1 : 2} did not make a first move in time.`;
      const { data: updated, error: updateError } = await admin
        .from("debates")
        .update({
          status: "finished",
          winner_id: null,
          ended_reason: "abort",
          ended_at: new Date().toISOString(),
          result_processed: true,
          end_requested_by: null,
          ai_judgment: JSON.stringify({ winner: "Aborted", winner_id: null, reasoning }),
        })
        .eq("id", d.id)
        .eq("status", "active") // never overwrite a debate that ended meanwhile
        .eq("current_turn", d.current_turn)
        .select("id");
      if (updateError) summary.errors++;
      else if (updated?.length) summary.aborted++;
    }

    // 2. Clock expiry, by the server clock.
    const { data: expired, error: expireError } = await admin.rpc("expire_timed_out_debates");
    if (expireError) {
      console.error("expire_timed_out_debates failed", expireError);
      summary.errors++;
    } else {
      summary.timed_out = (expired as string[] | null)?.length ?? 0;
    }

    // 3. Judge finished, unjudged debates from the last day.
    const staleClaim = new Date(Date.now() - 5 * 60_000).toISOString();
    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const { data: pending, error: pendingError } = await admin
      .from("debates")
      .select("id")
      .eq("status", "finished")
      .eq("result_processed", false)
      .lte("judging_attempts", MAX_JUDGING_ATTEMPTS)
      .gte("ended_at", since)
      .or(`judging_started_at.is.null,judging_started_at.lt.${staleClaim}`)
      .order("ended_at") // the longest wait first, so a backlog can't pass anyone over
      .limit(10);
    if (pendingError) throw pendingError;

    // Fire the judge requests in parallel and do not wait for OpenAI here.
    const requests = (pending ?? []).map((d) =>
      fetch(`${supabaseUrl}/functions/v1/ai-judge`, {
        method: "POST",
        headers: { Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ debate_id: d.id }),
      }).catch((e) => console.error(`ai-judge request for ${d.id} failed`, e))
    );
    summary.judging_requested = requests.length;
    // Keep the function alive until the requests are sent.
    if (runtime?.waitUntil) runtime.waitUntil(Promise.all(requests));
    else await Promise.all(requests);

    return json({ success: true, ...summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Debate maintenance failed:", message);
    return json({ error: message, ...summary }, 500);
  }
});
