// Reconcile the signed-in user's plan with Stripe. The webhook normally keeps
// is_premium current; this covers the return from Checkout (before the webhook
// may have arrived), a missed webhook, and linking customers created before
// customer IDs were stored.
//
// Body (optional): { "session_id": "cs_..." } after returning from Checkout.
import {
  adminClient, corsHeaders, customerIdOf, errorResponse, findLegacyCustomer, HttpError, json, linkCustomer,
  requireUser, storedCustomer, stripeClient, syncCustomer,
} from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const admin = adminClient();
    const user = await requireUser(req, admin);
    const stripe = stripeClient();
    const body = await req.json().catch(() => ({}));
    const sessionId = typeof body?.session_id === "string" ? body.session_id : null;

    let customerId = await storedCustomer(admin, user.id);

    if (sessionId) {
      if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new HttpError(400, "Invalid checkout session");
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      // Only the user who started the checkout may claim it.
      if (session.client_reference_id !== user.id) throw new HttpError(403, "This checkout belongs to another account");
      const sessionCustomer = customerIdOf(session.customer);
      if (sessionCustomer) customerId = await linkCustomer(admin, user.id, sessionCustomer);
    }

    if (!customerId) {
      const legacy = await findLegacyCustomer(stripe, user);
      if (legacy) customerId = await linkCustomer(admin, user.id, legacy);
    }

    if (!customerId) return json({ subscribed: false, subscription_end: null });

    const result = await syncCustomer(stripe, admin, customerId);
    return json({ subscribed: result.subscribed, subscription_end: result.subscriptionEnd });
  } catch (error) {
    return errorResponse("CHECK-SUBSCRIPTION", error);
  }
});
