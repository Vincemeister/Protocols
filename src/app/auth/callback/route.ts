import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { CLAIM_COOKIE } from "@/lib/requests/cookie";
import { carryOut } from "@/lib/auth/carry-out";
import { INTENT_COOKIE, readIntent } from "@/lib/auth/intent";
import { NEXT_COOKIE, safeNext, signInHref } from "@/lib/auth/next";
import { hasSupabase } from "@/lib/supabase/env";
import { createUserClient } from "@/lib/supabase/server";

// Google and the emailed link both come back here with a one-time code,
// which is exchanged for a session cookie.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNext(request.cookies.get(NEXT_COOKIE)?.value);
  const failed = new URL(signInHref(next), request.url);
  failed.searchParams.set("error", "link");
  if (!code || !hasSupabase()) return NextResponse.redirect(failed);

  const supabase = await createUserClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(failed);
  // Someone who came to sign in to take over a curated page goes back to their claim, not to making a new page.
  const claim = request.cookies.get(CLAIM_COOKIE)?.value;
  if (claim && /^[0-9a-f-]{36}$/i.test(claim)) {
    const back = NextResponse.redirect(new URL(`/requests/${claim}`, request.url));
    back.cookies.delete(CLAIM_COOKIE);
    back.cookies.delete(INTENT_COOKIE);
    return back;
  }
  // Someone signing in for the first time has no profile yet: they choose a name and username first.
  const { data: profile } = await supabase.rpc("my_profile").maybeSingle<{ id: string }>();
  // (The page to return to, and the follow or save that waits, are kept until then: createProfile reads them.)
  if (!profile) return NextResponse.redirect(new URL("/welcome", request.url));
  // The follow or save they pressed before signing in. Without updateTag (Server Actions only), "expire: 0" is what throws a page away.
  const intent = readIntent(request.cookies.get(INTENT_COOKIE)?.value);
  if (intent) for (const tag of await carryOut(supabase, profile.id, intent)) revalidateTag(tag, { expire: 0 });
  // Back to the page they were on when they pressed Follow, Save or Sign in.
  const back = NextResponse.redirect(new URL(next ?? "/", request.url));
  back.cookies.delete(NEXT_COOKIE);
  back.cookies.delete(INTENT_COOKIE);
  return back;
}
