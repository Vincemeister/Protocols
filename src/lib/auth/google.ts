import "server-only";
import { cacheLife } from "next/cache";
import { SUPABASE_KEY, SUPABASE_URL, hasSupabase } from "@/lib/supabase/env";

/**
 * Whether Google sign-in is switched on in the Supabase project. Supabase
 * publishes this at /auth/v1/settings. True when we cannot ask: the normal
 * flow then reports any problem itself.
 */
export async function askGoogleEnabled() {
  if (!hasSupabase()) return true;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY! }, cache: "no-store" });
    const settings = (await res.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return true;
  }
}

/**
 * The same answer, remembered for a few minutes, for the sign-in page: it
 * shows "Continue with Google" only while Google is set up, so nobody taps a
 * button that cannot work. The button appears by itself within minutes of
 * the provider being switched on in the Supabase dashboard; no deploy needed.
 */
export async function googleSignInEnabled() {
  "use cache";
  cacheLife("minutes");
  return askGoogleEnabled();
}
