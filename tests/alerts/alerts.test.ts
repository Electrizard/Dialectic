import { afterEach, describe, expect, it, vi } from "vitest";
import { messages, sendAlerts, type Alert } from "../../supabase/functions/_shared/alerts.ts";

const HOOK = "https://discord.test/api/webhooks/1/hidden";
const alert = (kind: string, ref: string, info: string | null = null, urgent = false): Alert => ({ kind, ref, info, urgent });
const text = (alerts: Alert[]) => messages(alerts).map((m) => m.content).join("\n");

/** A database with these alerts due, and a Discord answering with these statuses. */
function setup(due: Alert[], statuses: (number | Error)[]) {
  const marked: unknown[] = [];
  const admin = {
    rpc: vi.fn(async (name: string, args?: Record<string, unknown>) => {
      if (name === "mark_alerts_sent") marked.push(args);
      return { data: name === "claim_alerts" ? due : null, error: null };
    }),
  };
  const post = vi.fn(async (_url: unknown, _init?: RequestInit) => {
    const s = statuses.shift() ?? 204;
    if (s instanceof Error) throw s;
    return new Response(null, { status: s });
  });
  return { admin, post: post as unknown as typeof fetch, calls: post.mock.calls, marked };
}

afterEach(() => { vi.restoreAllMocks(); });

describe("messages", () => {
  it("names the reason and the ID, and marks what is urgent", () => {
    const out = text([alert("report", "r1", "minor_safety", true), alert("report", "r2", "spam"), alert("billing", "7", "dispute", true)]);
    expect(out.split("\n")).toEqual([
      "🔴 **URGENT** A player reported safety of a minor. Report `r1`",
      "A player reported spam. Report `r2`",
      "🔴 **URGENT** A payment is disputed. Answer it in Stripe before its deadline. Billing alert `7`",
    ]);
  });

  it("puts every debate of an outage on one line, with OpenAI's code", () => {
    const out = text(["a", "b", "c", "d", "e"].map((id) => alert("judge_delayed", id, "OpenAI 429 insufficient_quota")));
    expect(out).toBe("⚠️ **The judge is late:** 5 debates without a verdict after 10 minutes. Last error: OpenAI 429 insufficient_quota. `a`, `b`, `c` and 2 more");
  });

  it("leaves out an error it doesn't know", () => {
    expect(text([alert("judge_failed", "a", "duplicate key (email)=(kim@test.local)")])).not.toContain("kim");
  });

  it("splits what is too long for Discord, losing nothing", () => {
    const many = Array.from({ length: 50 }, (_, i) => alert("report", `report-${i}-${"x".repeat(36)}`, "other"));
    const out = messages(many);
    expect(out.length).toBeGreaterThan(1);
    expect(out.every((m) => m.content.length <= 2000)).toBe(true);
    expect(out.flatMap((m) => m.alerts)).toEqual(many);
  });
});

describe("sendAlerts", () => {
  it("does nothing until an address is set", async () => {
    const { admin, post } = setup([alert("report", "r1", "spam")], []);
    expect(await sendAlerts(admin, "", post)).toBe(0);
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it("marks as sent what Discord took, by kind, and can't ping anyone", async () => {
    const { admin, post, calls, marked } = setup([alert("report", "r1", "spam"), alert("judge_failed", "d1"), alert("judge_failed", "d2")], [204]);
    expect(await sendAlerts(admin, HOOK, post)).toBe(3);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0][1]!.body as string).allowed_mentions).toEqual({ parse: [] });
    expect(marked).toEqual([{ p_kind: "report", p_refs: ["r1"] }, { p_kind: "judge_failed", p_refs: ["d1", "d2"] }]);
  });

  it("leaves a refused message to be tried again, and never logs the address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const answer of [429, 404, new Error(`failed to fetch ${HOOK}`)]) {
      const { admin, post, marked } = setup([alert("report", "r1", "spam")], [answer]);
      expect(await sendAlerts(admin, HOOK, post)).toBe(0);
      expect(marked).toEqual([]);
    }
    expect(log).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(log.mock.calls)).not.toContain("hidden");
  });
});
