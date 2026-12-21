// Shared Stripe billing helpers for the Edge Functions.
import Stripe from "npm:stripe@18.5.0";
import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2.57.2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, stripe-signature",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** An error whose message is safe to show the caller; `code` is for the app. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export function errorResponse(tag: string, error: unknown): Response {
  if (error instanceof HttpError) {
    return json({ error: error.message, ...(error.code && { code: error.code }) }, error.status);
  }
  console.error(`[${tag}]`, error instanceof Error ? error.message : error);
  return json({ error: "Something went wrong" }, 500);
}

interface RpcError { code?: string; message?: string; hint?: string | null }

/**
 * The account checks (private.assert_can_play) raise P0001 with a message for
 * the player and a hint naming the reason. Pass those on; anything else is a
 * server error.
 */
export function accountGateError(error: RpcError): Error {
  if (error.code === "P0001" && error.message) return new HttpError(403, error.message, error.hint ?? undefined);
  return new Error(error.message ?? "RPC failed");
}

const DEFAULT_ORIGINS = "https://dialectic-delta.vercel.app";

/**
 * Where to send the browser back after Stripe. Only the site's own origins
 * (ALLOWED_ORIGINS, comma-separated; the first is the default): a request from
 * anywhere else returns to the default, never to the caller's origin.
 */
export function siteOrigin(req: Request): string {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? DEFAULT_ORIGINS)
    .split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean);
  const origin = req.headers.get("origin");
  return origin && allowed.includes(origin) ? origin : allowed[0];
}

/** True when the bearer token is the service role key (constant-time compare). */
export function isServiceRole(req: Request): boolean {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return key !== "" && safeEqual(token, key);
}

export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Record something an admin has to look at (see docs/admin-runbook.md). */
export async function billingAlert(
  admin: SupabaseClient, kind: string, userId: string | null, objectId: string | null, details: string,
): Promise<void> {
  const { error } = await admin.from("billing_alerts")
    .insert({ kind, user_id: userId, stripe_object_id: objectId, details });
  if (error) console.error("[BILLING-ALERT] could not record", kind, objectId, error.message);
}

const ENDED_STATUSES = new Set(["canceled", "incomplete_expired"]);

/**
 * Cancel every live subscription of the customer at once, with no proration
 * (unused time isn't refunded: Terms, section 11). Safe to repeat.
 */
export async function cancelAllSubscriptions(stripe: Stripe, customerId: string): Promise<number> {
  const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
  let canceled = 0;
  for (const sub of subs.data) {
    if (ENDED_STATUSES.has(sub.status)) continue;
    await stripe.subscriptions.cancel(sub.id, { prorate: false, invoice_now: false });
    canceled++;
  }
  return canceled;
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

export function stripeClient(): Stripe {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  // STRIPE_API_URL points the client at a fake Stripe in local tests only.
  const apiUrl = Deno.env.get("STRIPE_API_URL");
  const target = apiUrl ? new URL(apiUrl) : null;
  return new Stripe(key, {
    apiVersion: "2025-08-27.basil",
    httpClient: Stripe.createFetchHttpClient(),
    ...(target && {
      protocol: target.protocol.replace(":", "") as "http" | "https",
      host: target.hostname,
      port: Number(target.port || (target.protocol === "https:" ? 443 : 80)),
    }),
  });
}

export const PREMIUM_PRICE_ID = Deno.env.get("STRIPE_PRICE_ID") ?? "price_1SHE8sHuDOabVakywYlSyRFI";

export async function requireUser(req: Request, admin: SupabaseClient): Promise<User> {
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "Not signed in");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Not signed in");
  return data.user;
}

/** The Stripe customer linked to the user, or null. */
export async function storedCustomer(admin: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await admin.rpc("get_stripe_customer", { p_user_id: userId });
  if (error) throw error;
  return (data as string | null) ?? null;
}

/** Link a user to a customer; returns the customer now stored for the user (first link wins). */
export async function linkCustomer(admin: SupabaseClient, userId: string, customerId: string): Promise<string> {
  const { data, error } = await admin.rpc("link_stripe_customer", { p_user_id: userId, p_customer_id: customerId });
  if (error) throw error;
  return data as string;
}

/**
 * Customers created before the webhook existed were never linked. Link one by
 * the user's email, but only if that email is confirmed (otherwise anyone
 * could sign up with a subscriber's address and claim their plan).
 */
export async function findLegacyCustomer(stripe: Stripe, user: User): Promise<string | null> {
  if (!user.email || !user.email_confirmed_at) return null;
  const customers = await stripe.customers.list({ email: user.email, limit: 1 });
  return customers.data[0]?.id ?? null;
}

const PREMIUM_STATUSES = new Set(["active", "trialing"]);

export interface SyncResult {
  userId: string | null;
  subscribed: boolean;
  subscriptionEnd: string | null;
}

/**
 * Read the customer's subscriptions from Stripe and store the state. The
 * Stripe API, not the event payload, is the source of truth, so events that
 * arrive late, twice or out of order still end in the right state.
 */
export async function syncCustomer(stripe: Stripe, admin: SupabaseClient, customerId: string): Promise<SyncResult> {
  const readAt = new Date().toISOString();
  const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  // Newest first; prefer one that grants premium.
  const sub = subs.data.find((s) => PREMIUM_STATUSES.has(s.status)) ?? subs.data[0] ?? null;
  const periodEnd = sub?.items.data[0]?.current_period_end ?? null;
  const subscriptionEnd = periodEnd ? new Date(periodEnd * 1000).toISOString() : null;

  const { data, error } = await admin.rpc("apply_stripe_subscription", {
    p_customer_id: customerId,
    p_subscription_id: sub?.id ?? null,
    p_status: sub?.status ?? null,
    p_current_period_end: subscriptionEnd,
    p_synced_at: readAt,
  });
  if (error) throw error;

  return {
    userId: (data as string | null) ?? null,
    subscribed: !!sub && PREMIUM_STATUSES.has(sub.status),
    subscriptionEnd,
  };
}

export function customerIdOf(customer: string | Stripe.Customer | Stripe.DeletedCustomer | null): string | null {
  if (!customer) return null;
  return typeof customer === "string" ? customer : customer.id;
}
