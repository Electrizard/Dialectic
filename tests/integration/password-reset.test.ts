// Password reset end to end through the local auth server: the link a reset
// email carries, the recovery redirect the app's /reset-password page
// receives, setting the new password, and a used link being refused.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { authRedirectError, RESET_PASSWORD_PATH } from "@/lib/authRedirect";

const url = process.env.LOCAL_SUPABASE_URL!;
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY!;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

// The local auth server's site URL is http://127.0.0.1:3000, so redirects there are allowed.
const redirectTo = `http://127.0.0.1:3000${RESET_PASSWORD_PATH}`;
const email = `reset-${randomUUID().slice(0, 8)}@test.local`;
const oldPassword = `old-${randomUUID()}`;
const newPassword = `new-${randomUUID()}`;
let userId: string;
let actionLink: string;

afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
});

async function canSignIn(password: string): Promise<boolean> {
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  return !error;
}

async function follow(link: string): Promise<URL> {
  const res = await fetch(link, { redirect: "manual" });
  expect(res.status).toBe(303);
  return new URL(res.headers.get("location")!);
}

describe("password reset", () => {
  it("the reset link redirects to /reset-password with a recovery session", async () => {
    const { data: created, error } = await admin.auth.admin.createUser({
      email, password: oldPassword, email_confirm: true, user_metadata: { username: `reset_${randomUUID().slice(0, 8)}`, terms_version: "draft-2026-12-20", privacy_version: "draft-2026-12-20" },
    });
    if (error) throw error;
    userId = created.user.id;

    // The same link resetPasswordForEmail puts in the email.
    const { data, error: linkError } = await admin.auth.admin.generateLink({
      type: "recovery", email, options: { redirectTo },
    });
    if (linkError) throw linkError;
    actionLink = data.properties.action_link;

    const target = await follow(actionLink);
    expect(`${target.origin}${target.pathname}`).toBe(redirectTo);
    const fragment = new URLSearchParams(target.hash.slice(1));
    expect(fragment.get("type")).toBe("recovery");
    expect(authRedirectError(target.hash)).toBeNull();

    // What the page does: the client signs in from the fragment, then updateUser.
    const client = createClient(url, anonKey, { auth: { persistSession: false } });
    const { error: sessionError } = await client.auth.setSession({
      access_token: fragment.get("access_token")!, refresh_token: fragment.get("refresh_token")!,
    });
    expect(sessionError).toBeNull();
    const { error: updateError } = await client.auth.updateUser({ password: newPassword });
    expect(updateError).toBeNull();
  });

  it("the new password works and the old one does not", async () => {
    expect(await canSignIn(newPassword)).toBe(true);
    expect(await canSignIn(oldPassword)).toBe(false);
  });

  it("a used link comes back with an error the page explains", async () => {
    const target = await follow(actionLink);
    expect(authRedirectError(target.hash, target.search)).toMatch(/expired or was already used/);
  });

  it("asking for a reset does not reveal whether an account exists", async () => {
    const client = createClient(url, anonKey, { auth: { persistSession: false } });
    const { error } = await client.auth.resetPasswordForEmail(`nobody-${randomUUID()}@test.local`, { redirectTo });
    expect(error).toBeNull();
  });
});
