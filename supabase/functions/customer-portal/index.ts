// Open the Stripe customer portal for the signed-in user's linked customer.
import {
  adminClient, corsHeaders, errorResponse, findLegacyCustomer, HttpError, json, linkCustomer,
  requireUser, storedCustomer, stripeClient,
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
      if (legacy) customerId = await linkCustomer(admin, user.id, legacy);
    }
    if (!customerId) throw new HttpError(404, "No subscription found for this account");

    const origin = req.headers.get("origin") ?? "http://localhost:8080";
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/dashboard`,
    });
    return json({ url: portal.url });
  } catch (error) {
    return errorResponse("CUSTOMER-PORTAL", error);
  }
});
