// Account work an admin does on request (docs/admin-runbook.md). Callable only
// with the service role key, never from the app.
//
//   { action: "close_account", user_id, refund_latest_payment?: boolean }
//       Close an account (a parent's request, an under-13 account, or a retry
//       of a closure whose billing step failed). refund_latest_payment refunds
//       the most recent payment, which the Terms promise for under-13 closures.
//   { action: "extend_premium", user_id, days }
//       Push the next charge back by `days` (1-60): the remedy for a disruption
//       in Terms section 8. Done with Stripe's trial_end, so nothing is charged
//       for the extra days.
//   { action: "export_user", user_id }
//       Everything held about the user, for an access request.
import {
  adminClient, errorResponse, HttpError, isServiceRole, json, storedCustomer, stripeClient, syncCustomer,
} from "../_shared/billing.ts";
import { closeAccount } from "../_shared/closure.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!isServiceRole(req)) return json({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const userId = body?.user_id;
    if (typeof userId !== "string" || !UUID.test(userId)) throw new HttpError(400, "user_id is required");
    const admin = adminClient();
    const stripe = stripeClient();

    switch (body.action) {
      case "close_account": {
        const { data, error } = await admin.auth.admin.getUserById(userId);
        // Already fully closed: the auth user is gone; re-running is harmless.
        const user = error || !data.user ? { id: userId, email: undefined, email_confirmed_at: undefined } : data.user;
        const result = await closeAccount(stripe, admin, user, {
          requestedBy: "admin", refundLatestPayment: body.refund_latest_payment === true,
        });
        return json(result);
      }

      case "extend_premium": {
        const days = Number(body.days);
        if (!Number.isInteger(days) || days < 1 || days > 60) throw new HttpError(400, "days must be 1 to 60");
        const customerId = await storedCustomer(admin, userId);
        if (!customerId) throw new HttpError(404, "This user has no Stripe customer");
        const subs = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
        const sub = subs.data.find((s) => s.status === "active" || s.status === "trialing");
        if (!sub) throw new HttpError(409, "No active subscription to extend");
        const periodEnd = sub.trial_end ?? sub.items.data[0]?.current_period_end;
        if (!periodEnd) throw new HttpError(409, "The subscription has no period end");
        const newEnd = periodEnd + days * 86400;
        await stripe.subscriptions.update(sub.id, { trial_end: newEnd, proration_behavior: "none" },
          { idempotencyKey: `extend-${sub.id}-${periodEnd}-${days}` });
        await syncCustomer(stripe, admin, customerId);
        return json({ subscription: sub.id, next_charge: new Date(newEnd * 1000).toISOString() });
      }

      case "export_user": {
        const [{ data: exported, error: exportError }, { data: auth }, { data: consents }] = await Promise.all([
          admin.rpc("admin_export_user", { p_user_id: userId }),
          admin.auth.admin.getUserById(userId),
          admin.from("subscription_consents").select("consent_version, disclosure, created_at").eq("user_id", userId),
        ]);
        if (exportError) throw exportError;
        return json({
          account: auth?.user ? { email: auth.user.email, created_at: auth.user.created_at, last_sign_in_at: auth.user.last_sign_in_at } : null,
          data: exported,
          subscription_consents: consents ?? [],
        });
      }

      default:
        throw new HttpError(400, "Unknown action");
    }
  } catch (error) {
    return errorResponse("ADMIN-ACCOUNT", error);
  }
});
