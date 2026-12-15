// Stripe webhook: the source of truth for is_premium.
//
// Stripe signs every event; unsigned or altered requests are rejected. For each
// subscription change we re-read the customer's subscriptions from Stripe and
// store that state (see syncCustomer), so retries and out-of-order delivery
// are harmless.
import Stripe from "npm:stripe@18.5.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.2";
import { adminClient, customerIdOf, json, linkCustomer, stripeClient, syncCustomer } from "../_shared/billing.ts";

const HANDLED = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

const cryptoProvider = Stripe.createSubtleCryptoProvider();

async function userForLegacyCustomer(stripe: Stripe, admin: SupabaseClient, customerId: string): Promise<string | null> {
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted || !customer.email) return null;
  const { data, error } = await admin.rpc("find_confirmed_user_by_email", { p_email: customer.email });
  if (error) throw error;
  return (data as string | null) ?? null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) {
    console.error("[STRIPE-WEBHOOK] STRIPE_WEBHOOK_SECRET is not set");
    return json({ error: "Webhook not configured" }, 500);
  }

  const signature = req.headers.get("stripe-signature");
  const payload = await req.text();
  const stripe = stripeClient();

  let event: Stripe.Event;
  try {
    if (!signature) throw new Error("missing signature");
    event = await stripe.webhooks.constructEventAsync(payload, signature, secret, undefined, cryptoProvider);
  } catch (error) {
    console.warn("[STRIPE-WEBHOOK] rejected:", error instanceof Error ? error.message : error);
    return json({ error: "Invalid signature" }, 400);
  }

  if (!HANDLED.has(event.type)) return json({ received: true, ignored: event.type });

  try {
    const admin = adminClient();
    let customerId: string | null;
    let userId: string | null = null;

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "subscription") return json({ received: true, ignored: "not a subscription" });
      customerId = customerIdOf(session.customer);
      userId = session.client_reference_id;
    } else {
      const sub = event.data.object as Stripe.Subscription;
      customerId = customerIdOf(sub.customer);
      userId = sub.metadata?.supabase_user_id ?? null;
    }
    if (!customerId) return json({ received: true, ignored: "no customer" });

    // Checkouts made by create-checkout carry the user ID; link it in case the
    // link was never stored (first link wins, so this cannot move a customer).
    if (userId) await linkCustomer(admin, userId, customerId);

    let result = await syncCustomer(stripe, admin, customerId);
    if (!result.userId) {
      // A customer from before IDs were stored: match it by confirmed email.
      const legacyUser = await userForLegacyCustomer(stripe, admin, customerId);
      if (legacyUser && (await linkCustomer(admin, legacyUser, customerId)) === customerId) {
        result = await syncCustomer(stripe, admin, customerId);
      }
    }
    if (!result.userId) {
      console.warn("[STRIPE-WEBHOOK] customer not linked to a user:", customerId, event.type);
    }
    return json({ received: true });
  } catch (error) {
    // Non-2xx makes Stripe retry with backoff.
    console.error("[STRIPE-WEBHOOK] failed:", event.id, error instanceof Error ? error.message : error);
    return json({ error: "Processing failed" }, 500);
  }
});
