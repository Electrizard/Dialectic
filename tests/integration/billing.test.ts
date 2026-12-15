// Billing end to end: the real Edge Functions and database, with a small fake
// Stripe API on the host. Needs the functions served with
// `--env-file tests/integration/functions.env`.
import { createClient } from "@supabase/supabase-js";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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
interface FakeSub { id: string; customer: string; status: string; created: number; metadata: Record<string, string> }
interface FakeSession { id: string; customer: string; client_reference_id: string | null; mode: string; url: string }

const stripe = {
  customers: new Map<string, FakeCustomer>(),
  subs: [] as FakeSub[],
  sessions: new Map<string, FakeSession>(),
  checkoutRequests: [] as Record<string, string>[],
};
const fakeId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
const list = (data: unknown[]) => ({ object: "list", data, has_more: false, url: "/v1/x" });

function addSubscription(customer: string, status: string, metadata: Record<string, string> = {}): FakeSub {
  const sub = { id: fakeId("sub"), customer, status, created: Math.floor(Date.now() / 1000) + stripe.subs.length, metadata };
  stripe.subs.push(sub);
  return sub;
}

function subscriptionObject(s: FakeSub) {
  return {
    id: s.id, object: "subscription", customer: s.customer, status: s.status, created: s.created, metadata: s.metadata,
    items: { object: "list", data: [{ id: fakeId("si"), current_period_end: s.created + 30 * 86400 }], has_more: false },
  };
}

async function readForm(req: IncomingMessage): Promise<Record<string, string>> {
  let body = "";
  for await (const chunk of req) body += chunk;
  return Object.fromEntries(new URLSearchParams(body));
}

function handleStripe(method: string, path: string, query: URLSearchParams, form: Record<string, string>): [number, unknown] {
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
  if (method === "POST" && path === "/v1/billing_portal/sessions") {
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
    email, password, email_confirm: confirmed, user_metadata: { username: `${name}_${run}` },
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
  return { id, email, token: session.session!.access_token };
}

async function callFunction(name: string, token: string | null, body: unknown = {}) {
  const res = await fetch(`${url}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

async function sendWebhook(type: string, object: unknown, signature?: string) {
  const payload = JSON.stringify({ id: fakeId("evt"), object: "event", type, created: Math.floor(Date.now() / 1000), data: { object } });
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
    const [status, body] = handleStripe(req.method!, u.pathname, u.searchParams, await readForm(req));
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
    expect((await callFunction("create-checkout", null)).status).toBe(401);
  });

  it("create-checkout creates and links one customer, and tags the session with the user", async () => {
    const res = await callFunction("create-checkout", alice.token);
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
    await callFunction("create-checkout", alice.token);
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
    expect((await callFunction("create-checkout", alice.token)).status).toBe(409);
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
