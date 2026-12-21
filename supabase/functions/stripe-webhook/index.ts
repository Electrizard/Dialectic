// Stripe webhook: the source of truth for is_premium.
//
// Stripe signs every event; unsigned or altered requests are rejected. For each
// subscription change we re-read the customer's subscriptions from Stripe and
// store that state (see syncCustomer), so retries and out-of-order delivery
// are harmless.
//
// It also keeps two promises of the Terms (sections 8 and 11):
//   - a charge made after the customer asked to close their account is
//     refunded in full, and any subscription still running is canceled;
//   - disputes are recorded in billing_alerts for an admin to answer.
// Each side effect uses a Stripe idempotency key, so a redelivered event never
// refunds twice. Handled events are recorded in stripe_events.
import Stripe from "npm:stripe@18.5.0";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.2";
import {
  adminClient, billingAlert, cancelAllSubscriptions, customerIdOf, json, linkCustomer, stripeClient, syncCustomer,
} from "../_shared/billing.ts";

const SUBSCRIPTION_EVENTS = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);
const HANDLED = new Set([...SUBSCRIPTION_EVENTS, "charge.succeeded", "charge.dispute.created"]);

const cryptoProvider = Stripe.createSubtleCryptoProvider();

interface AccountState { user_id: string; deletion_requested_at: string | null }

async function accountState(admin: SupabaseClient, customerId: string): Promise<AccountState | null> {
  const { data, error } = await admin.rpc("billing_account_state", { p_customer_id: customerId });
  if (error) throw error;
  return (data as AccountState | null) ?? null;
}

async function userForLegacyCustomer(stripe: Stripe, admin: SupabaseClient, customerId: string): Promise<string | null> {
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted || !customer.email) return null;
  const { data, error } = await admin.rpc("find_confirmed_user_by_email", { p_email: customer.email });
  if (error) throw error;
  return (data as string | null) ?? null;
}

async function handleSubscriptionEvent(stripe: Stripe, admin: SupabaseClient, event: Stripe.Event): Promise<string | null> {
  let customerId: string | null;
  let userId: string | null = null;

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.mode !== "subscription") return "not a subscription";
    customerId = customerIdOf(session.customer);
    userId = session.client_reference_id;
  } else {
    const sub = event.data.object as Stripe.Subscription;
    customerId = customerIdOf(sub.customer);
    userId = sub.metadata?.supabase_user_id ?? null;
  }
  if (!customerId) return "no customer";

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
    return null;
  }

  // A checkout opened before the account was closed can still complete
  // afterwards. Stop it at once; its charge is refunded by charge.succeeded.
  if (result.subscribed) {
    const state = await accountState(admin, customerId);
    if (state?.deletion_requested_at) {
      await cancelAllSubscriptions(stripe, customerId);
      await syncCustomer(stripe, admin, customerId);
    }
  }
  return null;
}

async function handleCharge(stripe: Stripe, admin: SupabaseClient, charge: Stripe.Charge): Promise<string | null> {
  const customerId = customerIdOf(charge.customer);
  if (!customerId || !charge.paid || charge.refunded) return "nothing to do";
  const state = await accountState(admin, customerId);
  if (!state?.deletion_requested_at) return "account open";
  if (charge.created * 1000 <= new Date(state.deletion_requested_at).getTime()) return "charged before the request";

  try {
    const refund = await stripe.refunds.create(
      { charge: charge.id, reason: "requested_by_customer", metadata: { why: "charged after account closure request" } },
      { idempotencyKey: `refund-after-closure-${charge.id}` },
    );
    await billingAlert(admin, "refund_after_deletion", state.user_id, charge.id,
      `Refunded ${charge.amount} ${charge.currency} (refund ${refund.id}): charged after the account closure request.`);
    // Anything still billing is stopped as well.
    await cancelAllSubscriptions(stripe, customerId);
    return null;
  } catch (error) {
    await billingAlert(admin, "refund_failed", state.user_id, charge.id,
      `Automatic refund after closure failed: ${error instanceof Error ? error.message : String(error)}`);
    throw error; // Stripe retries the event; the idempotency key prevents a second refund.
  }
}

async function handleDispute(stripe: Stripe, admin: SupabaseClient, dispute: Stripe.Dispute): Promise<null> {
  const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
  const charge = await stripe.charges.retrieve(chargeId);
  const customerId = customerIdOf(charge.customer);
  const state = customerId ? await accountState(admin, customerId) : null;
  await billingAlert(admin, "dispute", state?.user_id ?? null, dispute.id,
    `Dispute on charge ${chargeId}: ${dispute.amount} ${dispute.currency}, reason ${dispute.reason}. ` +
    `Respond in the Stripe dashboard before the evidence deadline.`);
  return null;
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
    // A redelivery of an event already handled in full changes nothing.
    const { data: seen, error: seenError } = await admin.from("stripe_events").select("id").eq("id", event.id).maybeSingle();
    if (seenError) throw seenError;
    if (seen) return json({ received: true, duplicate: true });

    let ignored: string | null;
    if (SUBSCRIPTION_EVENTS.has(event.type)) {
      ignored = await handleSubscriptionEvent(stripe, admin, event);
    } else if (event.type === "charge.succeeded") {
      ignored = await handleCharge(stripe, admin, event.data.object as Stripe.Charge);
    } else {
      ignored = await handleDispute(stripe, admin, event.data.object as Stripe.Dispute);
    }

    // Only after success, so a failed attempt is retried in full.
    const { error: recordError } = await admin.from("stripe_events")
      .upsert({ id: event.id, type: event.type }, { onConflict: "id", ignoreDuplicates: true });
    if (recordError) console.error("[STRIPE-WEBHOOK] could not record event", event.id, recordError.message);

    return json({ received: true, ...(ignored && { ignored }) });
  } catch (error) {
    // Non-2xx makes Stripe retry with backoff.
    console.error("[STRIPE-WEBHOOK] failed:", event.id, error instanceof Error ? error.message : error);
    return json({ error: "Processing failed" }, 500);
  }
});
