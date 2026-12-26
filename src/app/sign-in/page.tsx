import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ProductWall } from "@/components/auth/ProductWall";
import { SignInForm } from "@/components/auth/SignInForm";
import { Button, Mark } from "@/components/ui";
import { safeNext } from "@/lib/auth/next";
import { googleSignInEnabled } from "@/lib/auth/google";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  link: "That link has expired or was already used. Ask for a new one.",
  google: "Google sign-in didn't go through. Try again, or use your email.",
  "google-off": "Google sign-in isn't set up yet. Enter your email and we'll send you a link.",
  "not-connected": "Sign-in isn't connected yet: add the Supabase values to .env.local.",
};

// B1 Sign up / sign in, on the product wall.
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  // A cached answer, so it is part of the page as first sent: no button that appears or vanishes a moment later.
  const google = await googleSignInEnabled();
  return (
    <div className="wall-screen">
      <ProductWall />
      <main className="wall-card">
        <div className="wall-mobile">
          <Link className="wall-brand" href="/">
            <span className="fv-mark-box"><Mark /></span>
            <span className="heading-3">{APP_NAME}</span>
          </Link>
        </div>
        <h1 className="heading-3 wall-title wall-desktop">Sign in or create your {APP_NAME}</h1>
        <p className="body wall-muted">The products people actually use, reviewed in their own words.</p>
        {/* searchParams is request data, so the part that reads it streams in behind Suspense. */}
        <Suspense fallback={<SignInForm google={google} />}>
          <FormWithNotice searchParams={searchParams} google={google} />
        </Suspense>
        <div className="wall-foot">
          <Button variant="link" size="sm" href="/creators" label="Just browsing? Explore creators" />
        </div>
      </main>
    </div>
  );
}

async function FormWithNotice({ searchParams, google }: { searchParams: Promise<{ error?: string; next?: string }>; google: boolean }) {
  const { error, next } = await searchParams;
  return <SignInForm notice={error ? NOTICES[error] : undefined} next={safeNext(next) ?? undefined} google={google} />;
}
