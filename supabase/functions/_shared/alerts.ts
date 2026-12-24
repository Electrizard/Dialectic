// Tells the owner, in a private Discord channel, that something needs a person: a report, a
// billing problem, a stuck account deletion, or a judge that isn't working.
//
// What is due, and what was sent already, is decided by claim_alerts() in the database. Messages
// carry a reason and an ID to look up (docs/admin-runbook.md, "Alerts"), never usernames, emails
// or anything a player wrote: Discord isn't one of the companies the Privacy Policy names.
// Off until the function secret DISCORD_ALERT_WEBHOOK_URL is set. That address is a password:
// anyone who has it can post in the channel, so it is never logged.

export interface Alert { kind: string; ref: string; urgent: boolean; info: string | null }
export interface Message { content: string; alerts: Alert[] }

/** The part of the Supabase client this needs. */
interface Rpc { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> }

/** Discord refuses messages over 2,000 characters. */
const MAX_LENGTH = 1900;

const REASONS: Record<string, string> = {
  harassment: "harassment", hate: "hate", sexual: "sexual content", minor_safety: "safety of a minor", self_harm: "self-harm",
  threat: "a threat", personal_info: "personal information", cheating: "cheating", spam: "spam", username: "a username",
  verdict: "a verdict", other: "something else (may be a refund, privacy or appeal request)",
};
const BILLING: Record<string, string> = {
  dispute: "A payment is disputed. Answer it in Stripe before its deadline",
  refund_after_deletion: "A charge after an account deletion was refunded",
  refund_failed: "A refund failed",
  deletion_billing_failed: "Billing couldn't be cancelled for an account being deleted",
};

/** Only errors known to be ours or a code from OpenAI: anything else stays in the database. */
const cause = (info: string | null) =>
  info && /^(OpenAI |OPENAI_API_KEY |The (chief adjudicator|judge) gave |Judging ran out)/.test(info) ? ` Last error: ${info.slice(0, 120)}.` : "";

function line(a: Alert): string {
  const mark = a.urgent ? "🔴 **URGENT** " : "";
  switch (a.kind) {
    case "alerts_on": return "✅ Dialectic alerts are on. Problems on the live site will show up here.";
    case "report": return a.info?.startsWith("automatic: ")
      ? `${mark}Automatic safety flag (${a.info.slice(11, 200)}). Report \`${a.ref}\``
      : `${mark}A player reported ${REASONS[a.info ?? ""] ?? "a problem"}. Report \`${a.ref}\``;
    case "billing": return `${mark}${BILLING[a.info ?? ""] ?? "Billing problem"}. Billing alert \`${a.ref}\``;
    case "deletion_stuck": return `An account deletion has been unfinished for over a day. Account \`${a.ref}\``;
    default: return `Something needs a look (${a.kind}) \`${a.ref}\``;
  }
}

/** One line for all the debates an outage touches. */
function judgeLine(kind: string, alerts: Alert[]): string {
  const n = alerts.length, debates = n === 1 ? "1 debate" : `${n} debates`;
  const ids = alerts.slice(0, 3).map((a) => `\`${a.ref}\``).join(", ") + (n > 3 ? ` and ${n - 3} more` : "");
  const why = cause(alerts.find((a) => cause(a.info))?.info ?? null);
  return kind === "judge_failed"
    ? `⚠️ **The judge gave up on ${debates}**, closed as no contest.${why} ${ids}`
    : `⚠️ **The judge is late:** ${debates} without a verdict after 10 minutes.${why} ${ids}`;
}

/** The messages to post, each with the alerts it covers. */
export function messages(alerts: Alert[]): Message[] {
  const lines: Message[] = [];
  const judge = new Map<string, Alert[]>();
  for (const a of alerts) {
    if (a.kind === "judge_failed" || a.kind === "judge_delayed") judge.set(a.kind, [...(judge.get(a.kind) ?? []), a]);
    else lines.push({ content: line(a), alerts: [a] });
  }
  for (const [kind, list] of judge) lines.push({ content: judgeLine(kind, list), alerts: list });

  const out: Message[] = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    if (last && last.content.length + 1 + l.content.length <= MAX_LENGTH) {
      last.content += `\n${l.content}`;
      last.alerts.push(...l.alerts);
    } else out.push({ content: l.content, alerts: [...l.alerts] });
  }
  return out;
}

/** Sends what is due. A message Discord didn't take is tried again after 5 minutes. Returns how many alerts went out. */
export async function sendAlerts(admin: Rpc, webhookUrl: string, post: typeof fetch = fetch): Promise<number> {
  if (!webhookUrl) return 0;
  const { data, error } = await admin.rpc("claim_alerts");
  if (error) throw new Error(error.message);
  let sent = 0;
  for (const m of messages((data ?? []) as Alert[])) {
    let status: number;
    try {
      const res = await post(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: "Dialectic alerts", content: m.content, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(10_000),
      });
      await res.body?.cancel();
      status = res.status;
    } catch {
      status = 0; // the error itself can contain the address
    }
    if (status < 200 || status >= 300) {
      console.error(`Sending alerts to Discord failed: ${status || "no answer"}`);
      break;
    }
    for (const kind of new Set(m.alerts.map((a) => a.kind))) {
      const refs = m.alerts.filter((a) => a.kind === kind).map((a) => a.ref);
      const marked = await admin.rpc("mark_alerts_sent", { p_kind: kind, p_refs: refs });
      if (marked.error) console.error("Marking alerts as sent failed:", marked.error.message);
    }
    sent += m.alerts.length;
  }
  return sent;
}
