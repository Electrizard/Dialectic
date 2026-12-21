// Open the Stripe customer portal for the signed-in user's linked customer.
// Cancelling there keeps Premium to the end of the paid period (portal setting:
// "cancel at end of billing period"; see docs/admin-runbook.md).
import {
  adminClient, corsHeaders, errorResponse, findLegacyCustomer, HttpError, json, linkCustomer,
  requireUser, siteOrigin, storedCustomer, stripeClient,
} from "../_shared/billing.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const admin = adminClient();
    const user = await requireUser(req, admin);
    const stripe = stripeClient();

    let customerId = await storedCustomer(admin, user.id);
    if (!customerId) {
      const legacy = await findLegacyCustomer(stripe, user);
      if (legacy) customerId = await linkCustomer(admin, user.id, legacy);
    }
    if (!customerId) throw new HttpError(404, "No subscription found for this account", "no_customer");

    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${siteOrigin(req)}/account`,
    });
    return json({ url: portal.url });
  } catch (error) {
    return errorResponse("CUSTOMER-PORTAL", error);
  }
});
