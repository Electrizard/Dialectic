// Alerts end to end with a fake Discord on the host (port 12113, DISCORD_ALERT_WEBHOOK_URL in
// functions.env): the every-minute job posts each problem once, and tries again when refused.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, expect, it } from "vitest";
import { CRON_HEADERS } from "./fixtures";

const url = process.env.LOCAL_SUPABASE_URL!;
const admin = createClient(url, process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const reports: string[] = [];
const discord = { status: 204, posts: [] as string[] };
let server: Server;

const sweep = async () => {
  const res = await fetch(`${url}/functions/v1/auto-abort-check`, { method: "POST", headers: { "Content-Type": "application/json", ...CRON_HEADERS }, body: "{}" });
  expect(res.status).toBe(200);
};
const posted = (what: string) => discord.posts.filter((p) => p.includes(what)).length;
/** Runs the job until the fake Discord has seen this. */
async function sweepUntil(what: string) {
  for (let i = 0; i < 20 && !posted(what); i++) {
    await sweep();
    await new Promise((r) => setTimeout(r, 400));
  }
  expect(posted(what)).toBe(1);
}
const row = async (ref: string) => (await admin.from("admin_alerts").select("sent_at").eq("ref", ref).maybeSingle()).data;
async function report(reason: string) {
  const id = randomUUID();
  const { error } = await admin.from("reports").insert({ id, source: "player", reporter_id: randomUUID(), reason, details: "words a player wrote" });
  if (error) throw error;
  reports.push(id);
  return id;
}

beforeAll(async () => {
  server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    discord.posts.push(JSON.parse(raw).content);
    res.writeHead(discord.status).end();
  });
  await new Promise<void>((resolve) => server.listen(12113, "0.0.0.0", resolve));
  await admin.from("admin_alerts").delete().neq("ref", "");
});
afterAll(async () => {
  await admin.from("reports").delete().in("id", reports);
  server?.closeAllConnections();
  await new Promise((resolve) => server?.close(resolve));
});

it("says once that alerts are on", async () => {
  await sweepUntil("alerts are on");
  await expect.poll(async () => (await row("setup"))?.sent_at ?? null).not.toBeNull();
});

it("posts a report once, without the player's words", async () => {
  const id = await report("threat");
  await sweepUntil(id);
  await expect.poll(async () => (await row(id))?.sent_at ?? null).not.toBeNull();
  await sweep();
  await new Promise((r) => setTimeout(r, 1000));
  expect(posted(id)).toBe(1);
  expect(discord.posts.find((p) => p.includes(id))).toContain("URGENT");
  expect(discord.posts.join()).not.toContain("words a player wrote");
});

it("a refused message goes out later, and the job itself is fine", async () => {
  const id = await report("spam");
  discord.status = 500;
  await sweepUntil(id);
  discord.status = 204;
  discord.posts.length = 0;
  await sweep();
  await new Promise((r) => setTimeout(r, 1000));
  expect(posted(id)).toBe(0); // not before 5 minutes
  expect((await row(id))?.sent_at).toBeNull();
  await admin.from("admin_alerts").update({ claimed_at: new Date(Date.now() - 6 * 60_000).toISOString() }).eq("ref", id);
  await sweepUntil(id);
  await expect.poll(async () => (await row(id))?.sent_at ?? null).not.toBeNull();
});
