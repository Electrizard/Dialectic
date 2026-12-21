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
// billing alert; calling closeAccount again picks up where it stopped.
import type Stripe from "npm:stripe@18.5.0";
import type { SupabaseClient, User } from "npm:@supabase/supabase-js@2.57.2";
import {
  billingAlert, cancelAllSubscriptions, findLegacyCustomer, storedCustomer, syncCustomer,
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
    await billingAlert(admin, "deletion_billing_failed", user.id, null,
      `Couldn't cancel billing while closing the account: ${message}. Retry with admin-account close_account.`);
    console.error("[CLOSE-ACCOUNT] billing step failed", user.id, message);
    return { status: "billing_failed", refunded };
  }

  const { error: clearedError } = await admin.rpc("mark_deletion_billing_cleared", { p_user_id: user.id });
  if (clearedError) throw clearedError;

  const { data: status, error: finalizeError } = await admin.rpc("finalize_account_deletion", { p_user_id: user.id });
  if (finalizeError) throw finalizeError;
  return { status: status as ClosureStatus, refunded };
}
