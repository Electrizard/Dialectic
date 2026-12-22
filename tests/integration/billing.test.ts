// Billing end to end: the real Edge Functions and database, with a small fake
// Stripe API on the host. Needs the functions served with
// `--env-file tests/integration/functions.env`.
import { createClient } from "@supabase/supabase-js";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CRON_HEADERS, LEGAL } from "./fixtures";

const url = process.env.LOCAL_SUPABASE_URL!;
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY!;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY!;
const WEBHOOK_SECRET = "local-fake-webhook-secret"; // matches functions.env
const FAKE_STRIPE_PORT = 12111;

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const run = randomUUID().slice(0, 8);
const createdUsers: string[] = [];

// ------------------------------------------------------------ fake Stripe
interface FakeCustomer { id: string; email: string | null; metadata: Record<string, string> }
interface FakeSub { id: string; customer: string; status: string; created: number; metadata: Record<string, string>; trial_end?: number | null }
interface FakeCharge { id: string; object: "charge"; customer: string; amount: number; currency: string; created: number; paid: boolean; status: string; refunded: boolean }
interface FakeSession { id: string; customer: string; client_reference_id: string | null; mode: string; url: string }

const stripe = {
  customers: new Map<string, FakeCustomer>(),
  subs: [] as FakeSub[],
  sessions: new Map<string, FakeSession>(),
  checkoutRequests: [] as Record<string, string>[],
  charges: [] as FakeCharge[],
  refunds: [] as { id: string; charge: string; key: string | null }[],
  cancelRequests: [] as { id: string; form: Record<string, string> }[],
  failCancels: false,
  portalRequests: [] as Record<string, string>[],
};
const fakeId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
const list = (data: unknown[]) => ({ object: "list", data, has_more: false, url: "/v1/x" });

function addSubscription(customer: string, status: string, metadata: Record<string, string> = {}): FakeSub {
  const sub = { id: fakeId("sub"), customer, status, created: Math.floor(Date.now() / 1000) + stripe.subs.length, metadata };
  stripe.subs.push(sub);
  return sub;
}

function addCharge(customer: string, createdAt = Math.floor(Date.now() / 1000)): FakeCharge {
  const c: FakeCharge = { id: fakeId("ch"), object: "charge", customer, amount: 1500, currency: "usd", created: createdAt, paid: true, status: "succeeded", refunded: false };
  stripe.charges.push(c);
  return c;
}

function subscriptionObject(s: FakeSub) {
  return {
    id: s.id, object: "subscription", customer: s.customer, status: s.status, created: s.created, metadata: s.metadata,
    trial_end: s.trial_end ?? null,
    items: { object: "list", data: [{ id: fakeId("si"), current_period_end: s.created + 30 * 86400 }], has_more: false },
  };
}

async function readForm(req: IncomingMessage): Promise<Record<string, string>> {
  let body = "";
  for await (const chunk of req) body += chunk;
  return Object.fromEntries(new URLSearchParams(body));
}

const notFound = (what: string): [number, unknown] => [404, { error: { type: "invalid_request_error", message: `No such ${what}` } }];

function handleStripe(method: string, path: string, query: URLSearchParams, form: Record<string, string>, idempotencyKey: string | null): [number, unknown] {
  if (method === "GET" && path === "/v1/customers") {
    return [200, list([...stripe.customers.values()].filter((c) => c.email === query.get("email")))];
  }
  if (method === "POST" && path === "/v1/customers") {
    const c = { id: fakeId("cus"), object: "customer", email: form.email ?? null, metadata: { supabase_user_id: form["metadata[supabase_user_id]"] } };
    stripe.customers.set(c.id, c);
    return [200, c];
  }
  const customer = path.match(/^\/v1\/customers\/(cus_\w+)$/);
  if (method === "GET" && customer) {
    const c = stripe.customers.get(customer[1]);
    return c ? [200, { object: "customer", ...c }] : [404, { error: { type: "invalid_request_error", message: "No such customer" } }];
  }
  if (method === "GET" && path === "/v1/subscriptions") {
    const subs = stripe.subs.filter((s) => s.customer === query.get("customer")).sort((a, b) => b.created - a.created);
    return [200, list(subs.map(subscriptionObject))];
  }
  if (method === "POST" && path === "/v1/checkout/sessions") {
    stripe.checkoutRequests.push(form);
    const s = { id: fakeId("cs_test"), object: "checkout.session", customer: form.customer, client_reference_id: form.client_reference_id ?? null, mode: form.mode, url: "https://checkout.example/pay" };
    stripe.sessions.set(s.id, s);
    return [200, s];
  }
  const session = path.match(/^\/v1\/checkout\/sessions\/(cs_\w+)$/);
  if (method === "GET" && session) {
    const s = stripe.sessions.get(session[1]);
    return s ? [200, s] : [404, { error: { type: "invalid_request_error", message: "No such session" } }];
  }
  const subscription = path.match(/^\/v1\/subscriptions\/(sub_\w+)$/);
  if (subscription) {
    const sub = stripe.subs.find((x) => x.id === subscription[1]);
    if (!sub) return notFound("subscription");
    if (method === "DELETE") {
      if (stripe.failCancels) return [500, { error: { type: "api_error", message: "fake outage" } }];
      stripe.cancelRequests.push({ id: sub.id, form });
      sub.status = "canceled";
    } else if (method === "POST" && form.trial_end) {
      sub.trial_end = Number(form.trial_end);
      sub.status = "trialing";
    }
    return [200, subscriptionObject(sub)];
  }
  if (method === "GET" && path === "/v1/charges") {
    const data = stripe.charges.filter((c) => c.customer === query.get("customer")).sort((a, b) => b.created - a.created);
    return [200, list(data)];
  }
  const charge = path.match(/^\/v1\/charges\/(ch_\w+)$/);
  if (method === "GET" && charge) {
    const c = stripe.charges.find((x) => x.id === charge[1]);
    return c ? [200, c] : notFound("charge");
  }
  if (method === "POST" && path === "/v1/refunds") {
    // Like Stripe: the same idempotency key returns the first refund.
    const earlier = idempotencyKey && stripe.refunds.find((r) => r.key === idempotencyKey);
    if (earlier) return [200, { object: "refund", ...earlier }];
    const c = stripe.charges.find((x) => x.id === form.charge);
    if (!c) return notFound("charge");
    if (c.refunded) return [400, { error: { type: "invalid_request_error", message: "Charge has already been refunded" } }];
    c.refunded = true;
    const r = { id: fakeId("re"), charge: c.id, key: idempotencyKey };
    stripe.refunds.push(r);
    return [200, { object: "refund", ...r }];
  }
  if (method === "POST" && path === "/v1/billing_portal/sessions") {
    stripe.portalRequests.push(form);
    return [200, { id: fakeId("bps"), object: "billing_portal.session", customer: form.customer, url: "https://portal.example/" }];
  }
  return [404, { error: { type: "invalid_request_error", message: `fake Stripe: no route ${method} ${path}` } }];
}

let server: Server;

// ------------------------------------------------------------ helpers
async function createUser(name: string, confirmed = true) {
  const email = `${name}-${run}@test.local`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: confirmed, user_metadata: { username: `${name}_${run}`, ...LEGAL },
  });
  if (error) throw error;
  createdUsers.push(data.user.id);
  return { id: data.user.id, email, password };
}

async function signedInUser(name: string) {
  const { id, email, password } = await createUser(name);
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: session, error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id, email, password, token: session.session!.access_token };
}

/** A signed-in user with a linked customer and an active subscription. */
async function subscriber(name: string) {
  const user = await signedInUser(name);
  const customer = { id: fakeId("cus"), email: user.email, metadata: { supabase_user_id: user.id } };
  stripe.customers.set(customer.id, customer);
  await admin.rpc("link_stripe_customer", { p_user_id: user.id, p_customer_id: customer.id });
  const sub = addSubscription(customer.id, "active", { supabase_user_id: user.id });
  await sendWebhook("customer.subscription.created", subscriptionObject(sub));
  return { ...user, customerId: customer.id, sub };
}

async function alerts(userId: string, kind: string) {
  const { data, error } = await admin.from("billing_alerts").select("kind, stripe_object_id, details").eq("user_id", userId).eq("kind", kind);
  if (error) throw error;
  return data;
}

const CONSENT = { consent_version: "premium-2026-12-20" }; // matches _shared/consent.ts

async function callFunction(name: string, token: string | null, body: unknown = {}, extra: Record<string, string> = {}) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function sendWebhook(type: string, object: unknown, signature?: string, eventId = fakeId("evt")) {
  const payload = JSON.stringify({ id: eventId, object: "event", type, created: Math.floor(Date.now() / 1000), data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${payload}`).digest("hex");
  const res = await fetch(`${url}/functions/v1/stripe-webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Stripe-Signature": signature ?? `t=${t},v1=${v1}` },
    body: payload,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function isPremium(userId: string): Promise<boolean> {
  const { data, error } = await admin.from("profiles").select("is_premium").eq("user_id", userId).single();
  if (error) throw error;
  return data.is_premium;
}

async function linkedCustomer(userId: string): Promise<string | null> {
  const { data, error } = await admin.rpc("get_stripe_customer", { p_user_id: userId });
  if (error) throw error;
  return data;
}

let alice: Awaited<ReturnType<typeof signedInUser>>;
let bob: Awaited<ReturnType<typeof signedInUser>>;
let carol: Awaited<ReturnType<typeof signedInUser>>;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const u = new URL(req.url!, "http://localhost");
    const key = (req.headers["idempotency-key"] as string | undefined) ?? null;
    // stripe-node sends DELETE parameters in the query string.
    const form = { ...(req.method === "DELETE" ? Object.fromEntries(u.searchParams) : {}), ...(await readForm(req)) };
    const [status, body] = handleStripe(req.method!, u.pathname, u.searchParams, form, key);
    res.writeHead(status, { "Content-Type": "application/json", "Request-Id": fakeId("req") });
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(FAKE_STRIPE_PORT, "0.0.0.0", resolve));
  [alice, bob, carol] = await Promise.all([signedInUser("alice"), signedInUser("bob"), signedInUser("carol")]);
});

afterAll(async () => {
  for (const id of createdUsers) await admin.auth.admin.deleteUser(id);
  await new Promise((resolve) => server?.close(resolve));
});

// ------------------------------------------------------------ tests
describe("stripe-webhook", () => {
  it("rejects unsigned and wrongly signed events", async () => {
    const event = { id: "sub_x", object: "subscription", customer: "cus_x", status: "active" };
    expect((await sendWebhook("customer.subscription.created", event, "")).status).toBe(400);
    expect((await sendWebhook("customer.subscription.created", event, `t=${Math.floor(Date.now() / 1000)},v1=deadbeef`)).status).toBe(400);
  });

  it("ignores customers that are not linked to a user", async () => {
    const stranger = { id: fakeId("cus"), email: `nobody-${run}@test.local`, metadata: {} };
    stripe.customers.set(stranger.id, stranger);
    const sub = addSubscription(stranger.id, "active");
    const res = await sendWebhook("customer.subscription.created", subscriptionObject(sub));
    expect(res.status).toBe(200);
  });
});

describe("checkout and subscription lifecycle", () => {
  let customerId: string;
  let sessionId: string;

  it("create-checkout needs a signed-in user", async () => {
    expect((await callFunction("create-checkout", null, CONSENT)).status).toBe(401);
  });

  it("create-checkout creates and links one customer, and tags the session with the user", async () => {
    const res = await callFunction("create-checkout", alice.token, CONSENT);
    expect(res.status).toBe(200);
    expect(res.body.url).toBe("https://checkout.example/pay");

    customerId = (await linkedCustomer(alice.id))!;
    expect(customerId).toMatch(/^cus_/);
    expect(stripe.customers.get(customerId)?.metadata.supabase_user_id).toBe(alice.id);

    const form = stripe.checkoutRequests.at(-1)!;
    expect(form.customer).toBe(customerId);
    expect(form.client_reference_id).toBe(alice.id);
    expect(form["subscription_data[metadata][supabase_user_id]"]).toBe(alice.id);
    expect(form["line_items[0][price]"]).toBe("price_local_test");
    sessionId = [...stripe.sessions.values()].at(-1)!.id;

    // A second click reuses the same customer.
    await callFunction("create-checkout", alice.token, CONSENT);
    expect(await linkedCustomer(alice.id)).toBe(customerId);
  });

  it("another user cannot claim alice's checkout session", async () => {
    const res = await callFunction("check-subscription", bob.token, { session_id: sessionId });
    expect(res.status).toBe(403);
    expect(await isPremium(bob.id)).toBe(false);
  });

  it("a subscription event grants premium", async () => {
    const sub = addSubscription(customerId, "active", { supabase_user_id: alice.id });
    const res = await sendWebhook("customer.subscription.created", subscriptionObject(sub));
    expect(res.status).toBe(200);
    expect(await isPremium(alice.id)).toBe(true);
  });

  it("returning from checkout reconciles and reports the plan", async () => {
    const res = await callFunction("check-subscription", alice.token, { session_id: sessionId });
    expect(res.status).toBe(200);
    expect(res.body.subscribed).toBe(true);
    expect(res.body.subscription_end).toBeTruthy();
  });

  it("create-checkout refuses a second subscription", async () => {
    expect((await callFunction("create-checkout", alice.token, CONSENT)).status).toBe(409);
  });

  it("customer-portal opens for the linked customer", async () => {
    const res = await callFunction("customer-portal", alice.token);
    expect(res.status).toBe(200);
    expect(res.body.url).toBe("https://portal.example/");
    expect((await callFunction("customer-portal", bob.token)).status).toBe(404);
  });

  it("cancellation removes premium, using Stripe's state rather than the event's", async () => {
    const sub = stripe.subs.find((s) => s.customer === customerId)!;
    sub.status = "canceled";
    // Even an event claiming "active" cannot override what Stripe reports.
    const res = await sendWebhook("customer.subscription.deleted", { ...subscriptionObject(sub), status: "active" });
    expect(res.status).toBe(200);
    expect(await isPremium(alice.id)).toBe(false);
  });
});

describe("customers created before IDs were stored", () => {
  it("check-subscription links a confirmed user's existing customer by email", async () => {
    const legacy = { id: fakeId("cus"), email: carol.email, metadata: {} };
    stripe.customers.set(legacy.id, legacy);
    addSubscription(legacy.id, "active");

    const res = await callFunction("check-subscription", carol.token);
    expect(res.status).toBe(200);
    expect(res.body.subscribed).toBe(true);
    expect(await linkedCustomer(carol.id)).toBe(legacy.id);
    expect(await isPremium(carol.id)).toBe(true);
  });

  it("the webhook links an unlinked customer to the user with that confirmed email", async () => {
    const dave = await createUser("dave");
    const legacy = { id: fakeId("cus"), email: dave.email, metadata: {} };
    stripe.customers.set(legacy.id, legacy);
    await admin.from("profiles").update({ is_premium: true }).eq("user_id", dave.id); // granted by the old system
    const sub = addSubscription(legacy.id, "canceled");

    expect((await sendWebhook("customer.subscription.deleted", subscriptionObject(sub))).status).toBe(200);
    expect(await linkedCustomer(dave.id)).toBe(legacy.id);
    expect(await isPremium(dave.id)).toBe(false);
  });

  it("an unconfirmed email never claims a customer", async () => {
    const erin = await createUser("erin", false);
    const legacy = { id: fakeId("cus"), email: erin.email, metadata: {} };
    stripe.customers.set(legacy.id, legacy);
    const sub = addSubscription(legacy.id, "active");

    expect((await sendWebhook("customer.subscription.created", subscriptionObject(sub))).status).toBe(200);
    expect(await linkedCustomer(erin.id)).toBeNull();
    expect(await isPremium(erin.id)).toBe(false);
  });

  it("a user with no customer is simply not subscribed", async () => {
    const res = await callFunction("check-subscription", bob.token);
    expect(res.status).toBe(200);
    expect(res.body.subscribed).toBe(false);
  });
});

describe("checkout consent, eligibility and return address", () => {
  it("refuses a checkout without the current subscription terms, and creates no session", async () => {
    const before = stripe.checkoutRequests.length;
    for (const body of [{}, { consent_version: "premium-2020-01-01" }]) {
      const res = await callFunction("create-checkout", bob.token, body);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("consent_required");
    }
    expect(stripe.checkoutRequests.length).toBe(before);
  });

  it("stores what the buyer agreed to with the checkout session", async () => {
    const res = await callFunction("create-checkout", bob.token, CONSENT);
    expect(res.status).toBe(200);
    const session = [...stripe.sessions.values()].at(-1)!;
    const { data } = await admin.from("subscription_consents").select("consent_version, disclosure, checkout_session_id").eq("user_id", bob.id);
    expect(data).toHaveLength(1);
    expect(data![0].consent_version).toBe("premium-2026-12-20");
    expect(data![0].checkout_session_id).toBe(session.id);
    expect(data![0].disclosure).toMatch(/\$15 a month/);
    expect(data![0].disclosure).toMatch(/until you cancel/);
    expect(stripe.checkoutRequests.at(-1)!["subscription_data[metadata][consent_version]"]).toBe("premium-2026-12-20");
  });

  it("sends the browser back only to the site's own addresses", async () => {
    await callFunction("create-checkout", bob.token, CONSENT, { Origin: "https://evil.example" });
    expect(stripe.checkoutRequests.at(-1)!.success_url).toBe("http://localhost:8080/dashboard?session_id={CHECKOUT_SESSION_ID}");
    expect(stripe.checkoutRequests.at(-1)!.cancel_url).toBe("http://localhost:8080/dashboard");
    await callFunction("create-checkout", bob.token, CONSENT, { Origin: "http://127.0.0.1:8080" });
    expect(stripe.checkoutRequests.at(-1)!.success_url).toMatch(/^http:\/\/127\.0\.0\.1:8080\/dashboard/);

    await callFunction("customer-portal", bob.token, {}, { Origin: "https://evil.example" });
    expect(stripe.portalRequests.at(-1)!.return_url).toBe("http://localhost:8080/account");
  });

  it("refuses a suspended account", async () => {
    const sam = await signedInUser("sam");
    await admin.rpc("admin_set_suspension", { p_user_id: sam.id, p_until: new Date(Date.now() + 86400_000).toISOString(), p_note: "test" });
    const res = await callFunction("create-checkout", sam.token, CONSENT);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("account_suspended");
  });

  it("refuses an account that hasn't accepted the current documents", async () => {
    const { id, email, password } = await createUser("nolegal");
    await admin.from("legal_acceptances").delete().eq("user_id", id);
    const client = createClient(url, anonKey, { auth: { persistSession: false } });
    const { data } = await client.auth.signInWithPassword({ email, password });
    const res = await callFunction("create-checkout", data.session!.access_token, CONSENT);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("legal_acceptance_required");
  });
});

describe("webhook records", () => {
  it("handles a redelivered event once", async () => {
    const user = await subscriber("redeliver");
    const eventId = fakeId("evt");
    expect((await sendWebhook("customer.subscription.updated", subscriptionObject(user.sub), undefined, eventId)).body).toEqual({ received: true });
    expect((await sendWebhook("customer.subscription.updated", subscriptionObject(user.sub), undefined, eventId)).body).toEqual({ received: true, duplicate: true });
    const { data } = await admin.from("stripe_events").select("type").eq("id", eventId);
    expect(data).toEqual([{ type: "customer.subscription.updated" }]);
  });

  it("logs a dispute for an admin", async () => {
    const user = await subscriber("disputer");
    const charge = addCharge(user.customerId);
    const dispute = { id: fakeId("dp"), object: "dispute", charge: charge.id, amount: 1500, currency: "usd", reason: "fraudulent" };
    expect((await sendWebhook("charge.dispute.created", dispute)).status).toBe(200);
    const rows = await alerts(user.id, "dispute");
    expect(rows).toHaveLength(1);
    expect(rows[0].stripe_object_id).toBe(dispute.id);
    expect(rows[0].details).toMatch(/fraudulent/);
  });

  it("doesn't refund an ordinary charge", async () => {
    const user = await subscriber("ordinary");
    const charge = addCharge(user.customerId);
    expect((await sendWebhook("charge.succeeded", charge)).status).toBe(200);
    expect(charge.refunded).toBe(false);
  });
});

describe("delete-account", () => {
  it("needs the right password", async () => {
    const user = await signedInUser("wrongpw");
    expect((await callFunction("delete-account", null, { password: user.password })).status).toBe(401);
    const missing = await callFunction("delete-account", user.token, {});
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe("password_required");
    const wrong = await callFunction("delete-account", user.token, { password: "not-it" });
    expect(wrong.status).toBe(403);
    expect(wrong.body.code).toBe("wrong_password");
    const { data } = await admin.from("account_deletions").select("user_id").eq("user_id", user.id);
    expect(data).toEqual([]);
  });

  it("cancels the subscription without proration, closes the account and locks out the old session", async () => {
    const user = await subscriber("leaver");
    expect(await isPremium(user.id)).toBe(true);
    const oldCharge = addCharge(user.customerId, Math.floor(Date.now() / 1000) - 3600);

    const res = await callFunction("delete-account", user.token, { password: user.password });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("completed");

    const cancel = stripe.cancelRequests.find((c) => c.id === user.sub.id)!;
    expect(cancel).toBeTruthy();
    expect(cancel.form.prorate).toBe("false");
    expect(user.sub.status).toBe("canceled");
    expect(oldCharge.refunded).toBe(false); // remaining time isn't refunded

    const { data: auth } = await admin.auth.admin.getUserById(user.id);
    expect(auth.user ?? null).toBeNull();
    const { data: profile } = await admin.from("profiles").select("username, is_premium, deleted_at").eq("user_id", user.id).single();
    expect(profile!.username).toMatch(/^former_player_/);
    expect(profile!.is_premium).toBe(false);
    expect(profile!.deleted_at).not.toBeNull();

    // The access token still has up to an hour to run, but opens nothing.
    const stale = createClient(url, anonKey, {
      auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${user.token}` } },
    });
    expect((await stale.rpc("get_my_profile")).error).not.toBeNull();
    expect((await stale.from("profiles").select("user_id")).data).toEqual([]);
    expect((await stale.rpc("join_queue", { p_queue_type: "quick_play" })).error).not.toBeNull();
    // And it can't buy anything.
    expect((await callFunction("create-checkout", user.token, CONSENT)).status).toBe(401);
  });

  it("refunds a charge made after the request, exactly once, and stops what's still billing", async () => {
    const user = await subscriber("latecharge");
    const res = await callFunction("delete-account", user.token, { password: user.password });
    expect(res.body.status).toBe("completed");

    // A checkout opened earlier completes afterwards.
    const late = addSubscription(user.customerId, "active", { supabase_user_id: user.id });
    await sendWebhook("customer.subscription.created", subscriptionObject(late));
    expect(late.status).toBe("canceled");

    const charge = addCharge(user.customerId, Math.floor(Date.now() / 1000) + 5);
    expect((await sendWebhook("charge.succeeded", charge)).status).toBe(200);
    expect(charge.refunded).toBe(true);
    // Redelivered under a new event ID: the idempotency key stops a second refund.
    charge.refunded = false; // as the event payload would still say
    expect((await sendWebhook("charge.succeeded", charge)).status).toBe(200);
    expect(stripe.refunds.filter((r) => r.charge === charge.id)).toHaveLength(1);
    expect(await alerts(user.id, "refund_after_deletion")).not.toHaveLength(0);
  });

  it("keeps the request pending when Stripe can't be reached, and finishes on retry", async () => {
    const user = await subscriber("outage");
    stripe.failCancels = true;
    try {
      const res = await callFunction("delete-account", user.token, { password: user.password });
      expect(res.status).toBe(202);
      expect(res.body.status).toBe("pending");
    } finally {
      stripe.failCancels = false;
    }
    const { data: pending } = await admin.from("account_deletions").select("billing_cleared_at, completed_at, last_error").eq("user_id", user.id).single();
    expect(pending!.billing_cleared_at).toBeNull();
    expect(pending!.completed_at).toBeNull();
    expect(pending!.last_error).toBeTruthy();
    expect(await alerts(user.id, "deletion_billing_failed")).toHaveLength(1);

    // Pending: no new games, no purchases.
    const gate = await callFunction("create-checkout", user.token, CONSENT);
    expect(gate.status).toBe(403);
    expect(gate.body.code).toBe("account_closing");

    const retry = await callFunction("delete-account", user.token, { password: user.password });
    expect(retry.body.status).toBe("completed");
    expect(user.sub.status).toBe("canceled");
  });
});

describe("a deletion Stripe held up", () => {
  const sweep = () => callFunction("auto-abort-check", null, {}, CRON_HEADERS);
  const request = async (id: string) => (await admin.from("account_deletions").select("attempts, completed_at").eq("user_id", id).single()).data!;
  const until = async (ok: () => Promise<boolean>) => {
    for (let i = 0; i < 50 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 200));
    expect(await ok()).toBe(true);
  };
  /** As if the player had asked `minutes` ago. */
  const age = async (id: string, minutes: number) => {
    const { error } = await admin.from("account_deletions").update({ requested_at: new Date(Date.now() - minutes * 60_000).toISOString() }).eq("user_id", id);
    expect(error).toBeNull();
  };
  const openAlerts = async (id: string) => (await admin.from("billing_alerts").select("id").eq("user_id", id).is("resolved_at", null)).data!;

  it("is finished by the maintenance job, five minutes apart, with one alert that closes itself", async () => {
    const user = await subscriber("heldup");
    stripe.failCancels = true;
    try {
      expect((await callFunction("delete-account", user.token, { password: user.password })).status).toBe(202);
      // Too soon: nothing is tried.
      expect((await sweep()).status).toBe(200);
      await new Promise((r) => setTimeout(r, 1000));
      expect((await request(user.id)).attempts).toBe(0);
      // Due, but Stripe is still down: the maintenance job itself is fine, and nobody is alerted twice.
      await age(user.id, 6);
      expect((await sweep()).status).toBe(200);
      await until(async () => (await request(user.id)).attempts === 1);
      await new Promise((r) => setTimeout(r, 1500));
      expect((await request(user.id)).completed_at).toBeNull();
      expect(await openAlerts(user.id)).toHaveLength(1);
    } finally {
      stripe.failCancels = false;
    }
    await age(user.id, 11);
    expect((await sweep()).status).toBe(200);
    await until(async () => (await request(user.id)).completed_at !== null);
    expect(user.sub.status).toBe("canceled");
    expect(await openAlerts(user.id)).toHaveLength(0);
  });

  it("is left to the admin when an admin closed the account", async () => {
    const user = await subscriber("heldadmin");
    stripe.failCancels = true;
    try {
      await callFunction("admin-account", serviceKey, { action: "close_account", user_id: user.id, refund_latest_payment: true });
    } finally {
      stripe.failCancels = false;
    }
    await age(user.id, 30);
    expect((await sweep()).status).toBe(200);
    await new Promise((r) => setTimeout(r, 1500));
    expect(await request(user.id)).toMatchObject({ attempts: 0, completed_at: null });
  });
});

describe("admin-account", () => {
  it("is closed to everyone but the service role", async () => {
    const res = await callFunction("admin-account", alice.token, { action: "export_user", user_id: alice.id });
    expect(res.status).toBe(401);
    expect((await callFunction("admin-account", anonKey, { action: "export_user", user_id: alice.id })).status).toBe(401);
  });

  it("extends Premium by pushing the next charge back", async () => {
    const user = await subscriber("extend");
    const periodEnd = subscriptionObject(user.sub).items.data[0].current_period_end;
    const res = await callFunction("admin-account", serviceKey, { action: "extend_premium", user_id: user.id, days: 7 });
    expect(res.status).toBe(200);
    expect(user.sub.trial_end).toBe(periodEnd + 7 * 86400);
    expect(await isPremium(user.id)).toBe(true);
    expect((await callFunction("admin-account", serviceKey, { action: "extend_premium", user_id: user.id, days: 0 })).status).toBe(400);
  });

  it("closes an under-13 account and refunds the latest payment", async () => {
    const user = await subscriber("young");
    const older = addCharge(user.customerId, Math.floor(Date.now() / 1000) - 40 * 86400);
    const latest = addCharge(user.customerId, Math.floor(Date.now() / 1000) - 86400);
    const res = await callFunction("admin-account", serviceKey, { action: "close_account", user_id: user.id, refund_latest_payment: true });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("completed");
    expect(res.body.refunded.charge).toBe(latest.id);
    expect(latest.refunded).toBe(true);
    expect(older.refunded).toBe(false);
    // Running it again changes nothing.
    const again = await callFunction("admin-account", serviceKey, { action: "close_account", user_id: user.id, refund_latest_payment: true });
    expect(again.body.status).toBe("completed");
    expect(stripe.refunds.filter((r) => r.charge === latest.id)).toHaveLength(1);
  });

  it("exports what is held about a user", async () => {
    const res = await callFunction("admin-account", serviceKey, { action: "export_user", user_id: bob.id });
    expect(res.status).toBe(200);
    expect(res.body.account.email).toBe(bob.email);
    expect(res.body.subscription_consents.length).toBeGreaterThan(0);
    expect(res.body.data).toBeTruthy();
  });
});
