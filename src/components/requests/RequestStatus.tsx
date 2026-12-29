"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CreatorScreen } from "@/components/creator/CreatorScreen";
import { ShareIcon } from "@/components/social/controls";
import { Alert, Button } from "@/components/ui";
import { claimPage, signInToClaim, switchAccount, type AskState } from "@/lib/requests/actions";
import type { PageRequest } from "@/lib/requests/data";
import "./requests.css";

/** What was asked, as a list in words. Shared by the request's own page and the admin's tab. */
export function Asked({ request: r }: { request: PageRequest }) {
  const parts = [
    ...(r.takeDown ? ["Take the whole page down"] : []),
    ...(r.lessText ? ["Quote less of the writing"] : []),
    ...r.products.map((name) => `Take down ${name}`),
  ];
  if (!parts.length) return null;
  return <ul className="request-asked body-sm">{parts.map((p, i) => <li key={i}>{p}</li>)}</ul>;
}

/**
 * One request's own page, for whoever has its link: where it stands, what to
 * do next, our answer. It stands in for the emails we cannot send yet.
 * `viewer` is who is signed in, for the last step of a claim.
 */
export function RequestStatus({ token, request: r, viewer }: { token: string; request: PageRequest; viewer: { email?: string; username?: string } | null }) {
  const claim = r.kind === "claim";
  const [heading, intro] = {
    open: claim ? ["We've got your claim", `Next, show us you're ${r.creator}. Then we hand you the page.`] : ["We've got your request", "Someone reads every one. The answer appears on this page."],
    approved: ["The page is ready for you", `We've checked, and @${r.username} is yours to take over.`],
    done: claim ? ["This page is yours", `@${r.username} was handed over.`] : ["Done", `What you asked for on @${r.username} has been done.`],
    declined: ["We didn't do this", claim ? "We couldn't confirm that this page is yours." : "We've read your request and left the page as it is."],
    closed: ["This is closed", `@${r.username} now belongs to its creator, who decides what's on it.`],
  }[r.status];

  return (
    <CreatorScreen title={claim ? "Your claim" : "Your request"} backHref={r.takeDown && r.status === "done" ? "/" : `/${r.username}`} close>
      <div className="creator-intro">
        <h2 className="heading-4">{heading}</h2>
        <p className="body-sm creator-muted">{intro}</p>
      </div>
      {r.answer ? <section className="request-section"><h3 className="fv-overline">Our answer</h3><p className="body request-quote">{r.answer}</p></section> : null}

      {r.status === "approved" ? <TakeOver token={token} request={r} viewer={viewer} /> : null}

      {r.status === "open" ? (
        <ol className="request-steps">
          <Step n={1} title="Save this link">
            <p className="body-sm creator-muted">We don&apos;t send emails yet, so this page is where the answer appears.</p>
            <div className="creator-pair" style={{ display: "flex", alignItems: "center" }}><ShareIcon title={claim ? "Your claim" : "Your request"} label="Share or copy this link" /><span className="body-sm">Share or copy the link</span></div>
          </Step>
          <Step n={2} title="Show us it's you">
            <p className="body-sm creator-muted">Put this code where only {r.creator} can: a bio, a video description, a post, a page on their site. You can remove it once we&apos;ve answered.</p>
            <code className="request-code body">{r.proofCode}</code>
          </Step>
          <Step n={3} title={claim ? "Take the page over" : "We do what you asked"}>
            <p className="body-sm creator-muted">{claim ? `When we've seen the code, a button appears here. Sign in with ${r.email} and the page is yours.` : "When it's done, this page says so."}</p>
          </Step>
        </ol>
      ) : null}

      {!claim || r.message ? (
        <section className="request-section">
          <h3 className="fv-overline">What you asked, {r.date}</h3>
          <Asked request={r} />
          {r.message ? <p className="body-sm request-quote">{r.message}</p> : null}
        </section>
      ) : null}
    </CreatorScreen>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li>
      <span className="request-step-n body">{n}</span>
      <div className="request-step-text"><h3 className="heading-6" style={{ margin: 0 }}>{title}</h3>{children}</div>
    </li>
  );
}

/** An approved claim's last step, depending on who is signed in. */
function TakeOver({ token, request: r, viewer }: { token: string; request: PageRequest; viewer: { email?: string; username?: string } | null }) {
  const [state, action, pending] = useActionState<AskState, FormData>(claimPage, {});
  if (!viewer) {
    return (
      <form action={signInToClaim.bind(null, token)}>
        <p className="body">Sign in with {r.email} and you&apos;ll come back here to finish.</p>
        <Button type="submit" variant="primary" size="lg" block label="Sign in to take it over" />
      </form>
    );
  }
  if (viewer.email?.toLowerCase() !== r.email) {
    return (
      <form action={switchAccount.bind(null, token)}>
        <Alert tone="warning" message={`You're signed in as ${viewer.email}. This claim was approved for ${r.email}.`} />
        <Button type="submit" variant="primary" size="lg" block label="Sign in with the other address" />
      </form>
    );
  }
  if (viewer.username) {
    return (
      <>
        <Alert tone="warning" message={`This account already has a page, @${viewer.username}, and an account holds one. Delete that account first, or send a new claim with another address.`} />
        <Link href={`/claim/${encodeURIComponent(r.username)}`} className="fv-btn fv-btn-tertiary fv-btn-lg fv-btn-block">Claim with another address</Link>
      </>
    );
  }
  return (
    <form action={action}>
      <input type="hidden" name="token" value={token} />
      <p className="body">Everything on it becomes yours: change it, add to it, or delete it. We stop adding to it. Our weekly check that its deals still work goes on, and you decide what to do with what it finds.</p>
      {state.error ? <Alert tone="danger" message={state.error} /> : null}
      <Button type="submit" variant="primary" size="lg" block disabled={pending} label={pending ? "Handing it over…" : "Take over this page"} />
    </form>
  );
}
