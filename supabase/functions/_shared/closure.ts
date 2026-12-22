// Closing an account, shared by delete-account (the player) and admin-account.
//
// Stripe and the database can't change in one transaction, so closure runs in
// steps that are each safe to repeat:
//   1. begin_account_deletion: the request is recorded; from now on the
//      account can't play or buy, and the webhook refunds any later charge;
//   2. every Stripe subscription is canceled at once (no proration);
//   3. mark_deletion_billing_cleared;
//   4. finalize_account_deletion: done now, or by the every-5-minute job once
//      the player's last active debate ends.
// If step 2 fails the request stays pending with the error recorded and a
// billing alert; calling closeAccount again picks up where it stopped. For a
// player's own request, auto-abort-check does that (retryPendingClosures).
import type Stripe from "npm:stripe@18.5.0";
import type { SupabaseClient, User } from "npm:@supabase/supabase-js@2.57.2";
import {
  billingAlert, cancelAllSubscriptions, findLegacyCustomer, storedCustomer, stripeClient, syncCustomer,
} from "./billing.ts";

export type ClosureStatus = "completed" | "waiting_for_debate" | "waiting_for_billing" | "billing_failed";

export interface ClosureOptions {
  requestedBy: "user" | "admin";
  /** Refund the most recent successful payment (an under-13 closure: Terms, section 1). */
  refundLatestPayment?: boolean;
}

export interface ClosureResult {
  status: ClosureStatus;
  refunded?: { charge: string; amount: number; currency: string } | null;
}

async function refundLatest(stripe: Stripe, customerId: string) {
  const charges = await stripe.charges.list({ customer: customerId, limit: 10 });
  const latest = charges.data.find((c) => c.paid && c.status === "succeeded");
  if (!latest) return null;
  if (!latest.refunded) {
    await stripe.refunds.create(
      { charge: latest.id, reason: "requested_by_customer", metadata: { why: "account closed: under 13" } },
      { idempotencyKey: `refund-latest-${latest.id}` },
    );
  }
  return { charge: latest.id, amount: latest.amount, currency: latest.currency };
}

const openAlerts = (admin: SupabaseClient, userId: string) =>
  admin.from("billing_alerts").select("id", { count: "exact", head: true })
    .eq("kind", "deletion_billing_failed").eq("user_id", userId).is("resolved_at", null);

export async function closeAccount(
  stripe: Stripe, admin: SupabaseClient, user: Pick<User, "id" | "email" | "email_confirmed_at">, options: ClosureOptions,
): Promise<ClosureResult> {
  const { error: beginError } = await admin.rpc("begin_account_deletion", {
    p_user_id: user.id, p_requested_by: options.requestedBy,
  });
  if (beginError) throw beginError;

  let refunded: ClosureResult["refunded"] = null;
  try {
    let customerId = await storedCustomer(admin, user.id);
    if (!customerId) customerId = await findLegacyCustomer(stripe, user as User);
    if (customerId) {
      await cancelAllSubscriptions(stripe, customerId);
      if (options.refundLatestPayment) refunded = await refundLatest(stripe, customerId);
      // Premium off now rather than at the next event.
      await syncCustomer(stripe, admin, customerId);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await admin.rpc("record_deletion_error", { p_user_id: user.id, p_error: message.slice(0, 500) });
    // One open alert per account, however many tries it takes.
    const { count } = await openAlerts(admin, user.id);
    if (!count) {
      await billingAlert(admin, "deletion_billing_failed", user.id, null,
        `Couldn't cancel billing while closing the account: ${message}. ` + (options.requestedBy === "user"
          ? "It is tried again every few minutes; this alert closes itself when that works."
          : "Retry with admin-account close_account."));
    }
    console.error("[CLOSE-ACCOUNT] billing step failed", user.id, message);
    return { status: "billing_failed", refunded };
  }

  const { error: clearedError } = await admin.rpc("mark_deletion_billing_cleared", { p_user_id: user.id });
  if (clearedError) throw clearedError;
  await admin.from("billing_alerts").update({ resolved_at: new Date().toISOString() })
    .eq("kind", "deletion_billing_failed").eq("user_id", user.id).is("resolved_at", null);

  const { data: status, error: finalizeError } = await admin.rpc("finalize_account_deletion", { p_user_id: user.id });
  if (finalizeError) throw finalizeError;
  return { status: status as ClosureStatus, refunded };
}

const RETRY_EVERY_MS = 5 * 60_000;

/**
 * Finish deletions that players asked for while Stripe couldn't be reached.
 * Tries are 5 minutes apart, counted from the request: every try adds one to
 * `attempts`. Accounts closed by an admin are left to the admin, who may have
 * promised a refund with it. Returns how many are closed or only waiting for a debate.
 */
export async function retryPendingClosures(admin: SupabaseClient, now = Date.now()): Promise<number> {
  const { data, error } = await admin.from("account_deletions")
    .select("user_id, requested_at, attempts")
    .eq("requested_by", "user").is("completed_at", null).is("billing_cleared_at", null)
    .order("requested_at").limit(50);
  if (error) throw error;
  const due = (data ?? [])
    .filter((d) => now >= new Date(d.requested_at).getTime() + RETRY_EVERY_MS * (d.attempts + 1))
    .slice(0, 5);
  if (due.length === 0) return 0;

  const stripe = stripeClient();
  let cleared = 0;
  for (const d of due) {
    try {
      const { data: found, error: userError } = await admin.auth.admin.getUserById(d.user_id);
      if (userError || !found.user) throw userError ?? new Error("user not found");
      const { status } = await closeAccount(stripe, admin, found.user, { requestedBy: "user" });
      if (status !== "billing_failed") cleared++;
    } catch (e) {
      console.error("[CLOSE-ACCOUNT] retry failed", d.user_id, e instanceof Error ? e.message : e);
    }
  }
  return cleared;
}
