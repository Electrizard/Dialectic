// Start a Stripe Checkout for Dialectic Premium. Each user gets exactly one
// Stripe customer, stored in billing_customers; the checkout carries the user
// ID so the webhook can match it even before the link is stored.
import {
  adminClient, corsHeaders, errorResponse, findLegacyCustomer, HttpError, json, linkCustomer,
  PREMIUM_PRICE_ID, requireUser, storedCustomer, stripeClient, syncCustomer,
} from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const admin = adminClient();
    const user = await requireUser(req, admin);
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
    if (current.subscribed) throw new HttpError(409, "You already have Premium");

    const origin = req.headers.get("origin") ?? "http://localhost:8080";
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: PREMIUM_PRICE_ID, quantity: 1 }],
      subscription_data: { metadata: { supabase_user_id: user.id } },
      success_url: `${origin}/dashboard?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/dashboard`,
    });

    return json({ url: session.url });
  } catch (error) {
    return errorResponse("CREATE-CHECKOUT", error);
  }
});
