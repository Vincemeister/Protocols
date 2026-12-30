"use client";

import { useActionState } from "react";
import { Button, TextField } from "@/components/ui";
import { continueWithGoogle, sendLink, type SignInState } from "@/lib/auth/actions";
import type { Why } from "@/lib/auth/intent";

/**
 * B1: Google, or an email address for a magic link. One form for new and
 * returning people; no passwords. `google` is false while Google sign-in is
 * not set up in Supabase: the button and its divider are then left out.
 */
export function SignInForm({ notice, next = "", why, google = true }: { notice?: string; /** The page to return to once signed in. */ next?: string; /** What they were about to do. */ why?: Why; google?: boolean }) {
  // useActionState runs the server action on submit and hands back its result
  // (here: an error to show under the field) plus a pending flag.
  const [state, submit, pending] = useActionState<SignInState, FormData>(sendLink, {});
  return (
    <>
      {google ? (
        <>
          <form action={continueWithGoogle}>
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="why" value={why ?? ""} />
            <Button type="submit" variant="tertiary" size="lg" block label="Continue with Google" />
          </form>
          <div className="wall-or caption">OR</div>
        </>
      ) : null}
      {/* noValidate: the action says what is wrong, in the page's own style, instead of the browser's bubble. */}
      <form action={submit} noValidate>
        <input type="hidden" name="next" value={next} />
        <input type="hidden" name="why" value={why ?? ""} />
        <TextField
          id="email" name="email" type="email" label="Email" placeholder="you@example.com"
          autocomplete="email" required error={state.error ?? notice}
        />
        <Button type="submit" variant="primary" size="lg" block disabled={pending} label={pending ? "Sending…" : "Send me a link"} />
      </form>
      <p className="caption wall-muted">No passwords. We&apos;ll email you a link that signs you in, new or returning.</p>
    </>
  );
}
