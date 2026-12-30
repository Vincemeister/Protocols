// Coming back after sign-in to the page one was on: the address travels as
// /sign-in?next=…, and in a cookie while the person is away in their mailbox
// or at Google. Pure.

import type { Why } from "./intent";

export const NEXT_COOKIE = "fv-next";

/** An address on this site, or null: never another site's, whatever a crafted link says. */
export function safeNext(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500 || !value.startsWith("/")) return null;
  try {
    // Read the way the browser will: "//other.site" and "/\other.site" lead away from here.
    const url = new URL(value, "http://here.invalid");
    if (url.origin !== "http://here.invalid" || /^\/(sign-in|auth)(\/|$)/.test(url.pathname) || url.pathname.startsWith("//")) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

/** `why`: what they were about to do, which the sign-in page then names (intent.ts). */
export function signInHref(next?: string | null, why?: Why): string {
  const to = safeNext(next);
  const query = [to && to !== "/" ? `next=${encodeURIComponent(to)}` : "", why ? `why=${why}` : ""].filter(Boolean).join("&");
  return query ? `/sign-in?${query}` : "/sign-in";
}

/** For someone who has just made their profile: back to the creator's page they came from, but not to screens that are still empty for them. */
export function nextForNewcomer(value: unknown): string | null {
  const to = safeNext(value);
  return to && to !== "/" && !/^\/(create|lists|saved|notifications|welcome|settings)([/?]|$)/.test(to) ? to : null;
}
