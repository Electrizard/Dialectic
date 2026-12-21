// Start a Stripe Checkout for Dialectic Premium. Each user gets exactly one
// Stripe customer, stored in billing_customers; the checkout carries the user
// ID so the webhook can match it even before the link is stored.
//
// Before any of that: the account must be allowed to play (terms accepted, not
// suspended, banned, ineligible or closing), and the buyer must have agreed to
// the current subscription terms, which are stored with the session ID.
// Premium itself is granted only by the webhook, never by this function or the
// browser's return from Stripe.
import {
  accountGateError, adminClient, corsHeaders, errorResponse, findLegacyCustomer, HttpError, json, linkCustomer,
  PREMIUM_PRICE_ID, requireUser, siteOrigin, storedCustomer, stripeClient, syncCustomer,
} from "../_shared/billing.ts";
import { CONSENT_DISCLOSURE, CONSENT_VERSION } from "../_shared/consent.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const admin = adminClient();
    const user = await requireUser(req, admin);

    const body = await req.json().catch(() => ({}));
    if (body?.consent_version !== CONSENT_VERSION) {
      throw new HttpError(400, "Please read and accept the subscription terms first", "consent_required");
    }

    const { error: gateError } = await admin.rpc("assert_can_purchase", { p_user_id: user.id });
    if (gateError) throw accountGateError(gateError);

    const stripe = stripeClient();
    let customerId = await storedCustomer(admin, user.id);
    if (!customerId) {
      const legacy = await findLegacyCustomer(stripe, user);
      const created = legacy ?? (await stripe.customers.create(
        { email: user.email, metadata: { supabase_user_id: user.id } },
        // Two quick clicks create one customer, not two.
        { idempotencyKey: `customer-for-${user.id}` },
      )).id;
      customerId = await linkCustomer(admin, user.id, created);
    }

    // Don't sell a second subscription to someone who already has one.
    const current = await syncCustomer(stripe, admin, customerId);
    if (current.subscribed) throw new HttpError(409, "You already have Premium", "already_premium");

    const origin = siteOrigin(req);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: PREMIUM_PRICE_ID, quantity: 1 }],
      subscription_data: { metadata: { supabase_user_id: user.id, consent_version: CONSENT_VERSION } },
      metadata: { consent_version: CONSENT_VERSION },
      success_url: `${origin}/dashboard?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard`,
    });

    // The record of what this buyer agreed to. Without it, no checkout link.
    const { error: consentError } = await admin.from("subscription_consents").insert({
      user_id: user.id,
      consent_version: CONSENT_VERSION,
      disclosure: CONSENT_DISCLOSURE,
      checkout_session_id: session.id,
    });
    if (consentError) throw consentError;

    return json({ url: session.url });
  } catch (error) {
    return errorResponse("CREATE-CHECKOUT", error);
  }
});
