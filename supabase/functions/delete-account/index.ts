// The player closes their own account (Terms, section 11; Privacy Policy,
// "Deleting your account"). They must be signed in and confirm their password,
// so a borrowed or stolen session alone can't close an account.
// See _shared/closure.ts for the steps and how a failure is retried.
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import {
  adminClient, corsHeaders, errorResponse, HttpError, json, requireUser, stripeClient,
} from "../_shared/billing.ts";
import { closeAccount } from "../_shared/closure.ts";

async function passwordMatches(email: string, password: string): Promise<boolean> {
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) return false;
  // Drop the session this check created; the player's own stays as it is.
  await client.auth.signOut({ scope: "local" });
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const admin = adminClient();
    const user = await requireUser(req, admin);
    const body = await req.json().catch(() => ({}));
    const password = typeof body?.password === "string" ? body.password : "";

    if (!user.email) throw new HttpError(400, "This account has no email address. Contact support to close it.", "no_email");
    if (!password) throw new HttpError(400, "Enter your password to confirm", "password_required");
    if (!(await passwordMatches(user.email, password))) {
      throw new HttpError(403, "That password isn't right", "wrong_password");
    }

    const result = await closeAccount(stripeClient(), admin, user, { requestedBy: "user" });
    if (result.status === "billing_failed") {
      // Nothing is lost: the request is recorded and charges after it are refunded.
      return json({
        status: "pending",
        message: "We couldn't reach Stripe to cancel your subscription just now. You don't need to do anything: we'll keep trying every few minutes, and refund any charge made after your request.",
      }, 202);
    }
    return json({ status: result.status });
  } catch (error) {
    return errorResponse("DELETE-ACCOUNT", error);
  }
});
