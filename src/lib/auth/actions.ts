"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { askGoogleEnabled } from "@/lib/auth/google";
import { NEXT_COOKIE, safeNext } from "@/lib/auth/next";
import { hasSupabase } from "@/lib/supabase/env";
import { createUserClient } from "@/lib/supabase/server";

export interface SignInState {
  /** Shown under the email field, in the design system's error style. */
  error?: string;
}

/** Where Supabase sends the browser back to after Google or the emailed link. */
async function callbackUrl() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/auth/callback`;
}

/** Keeps the page to return to while the person is in their mailbox or at Google. A form without the field ("Resend link") leaves what is kept. */
async function rememberNext(form: FormData): Promise<string | null> {
  const field = form.get("next");
  const jar = await cookies();
  if (field === null) return safeNext(jar.get(NEXT_COOKIE)?.value);
  const next = safeNext(field);
  if (next) jar.set(NEXT_COOKIE, next, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 });
  else jar.delete(NEXT_COOKIE);
  return next;
}

const NOT_CONNECTED = "Sign-in isn't connected yet: add the Supabase values to .env.local.";

/** B1 "Send me a link": emails a magic link, new or returning, then shows B2. */
export async function sendLink(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter your email address, like you@example.com." };
  if (!hasSupabase()) return { error: NOT_CONNECTED };

  const supabase = await createUserClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: await callbackUrl(), shouldCreateUser: true },
  });
  if (error) {
    return {
      error: error.status === 429
        ? "We just sent you a link. Give it a minute before asking for another."
        : "We couldn't send the link. Check the address and try again.",
    };
  }
  const next = await rememberNext(form);
  redirect(`/sign-in/check-email?email=${encodeURIComponent(email)}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
}

/** B1 "Continue with Google": hands over to Google, which returns to /auth/callback. */
export async function continueWithGoogle(form: FormData): Promise<void> {
  await rememberNext(form);
  if (!hasSupabase()) redirect("/sign-in?error=not-connected");
  // Asked afresh, not from the page's few-minute memory: the button may have been drawn before Google was switched off.
  if (!(await askGoogleEnabled())) redirect("/sign-in?error=google-off");
  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callbackUrl() },
  });
  if (error || !data.url) redirect("/sign-in?error=google");
  redirect(data.url);
}

export async function signOut(): Promise<void> {
  if (hasSupabase()) {
    const supabase = await createUserClient();
    await supabase.auth.signOut();
  }
  redirect("/");
}
