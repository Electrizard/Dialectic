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

/** An error whose message is safe to show the caller. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export function errorResponse(tag: string, error: unknown): Response {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  console.error(`[${tag}]`, error instanceof Error ? error.message : error);
  return json({ error: "Something went wrong" }, 500);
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
