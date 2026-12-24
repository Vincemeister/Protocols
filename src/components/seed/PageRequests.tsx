"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Asked } from "@/components/requests/RequestStatus";
import { Alert, Badge, EmptyState, TextArea, type Tone } from "@/components/ui";
import type { AnswerState } from "@/lib/requests/actions";
import type { AdminRequest, RequestStatus } from "@/lib/requests/data";
import "./curation.css";

type Act = (state: AnswerState, form: FormData) => Promise<AnswerState>;
const BADGE: Record<RequestStatus, { label: string; tone?: Tone }> = {
  open: { label: "Open" }, approved: { label: "Approved" }, done: { label: "Done", tone: "success" }, declined: { label: "Declined" }, closed: { label: "Closed" },
};

/**
 * C18, Requests: what creators ask about their curated pages. One button does
 * exactly what was asked, another declines, and either can be undone until
 * the page is claimed. The reply appears on the request's own page.
 */
export function PageRequests({ requests, answer }: { requests: AdminRequest[]; answer: Act }) {
  if (!requests.length) {
    return <EmptyState icon="check" title="No requests" message="When a creator claims a curated page or asks for changes to it, it appears here." />;
  }
  return <div className="curation">{requests.map((r) => <Request key={r.id} request={r} answer={answer} />)}</div>;
}

function Request({ request: r, answer }: { request: AdminRequest; answer: Act }) {
  const [state, action, pending] = useActionState(answer, null);
  const claim = r.kind === "claim";
  const nothingToDo = !claim && !r.takeDown && !r.lessText && !r.products.length;
  const accept = claim ? "Approve claim" : nothingToDo ? "Mark as done" : "Do this";
  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <div className="fv-overline"><Link href={`/${r.username}`}>@{r.username}</Link> · {r.date}</div>
          <h2 className="heading-6">{claim ? `Someone claims ${r.creator}'s page` : `Changes to ${r.creator}'s page`}</h2>
        </div>
        <Badge {...BADGE[r.status]} />
      </div>
      <Asked request={r} />
      {r.status === "approved" ? <p className="body-sm request-quote">The button to take the page over is on their link now. It works once they sign in with their address.</p> : null}
      {r.message ? <p className="body-sm request-quote">{r.message}</p> : null}
      <div className="curation-facts caption">
        <span>From <a href={`mailto:${r.email}?subject=${encodeURIComponent(`Your Favolist request about @${r.username}`)}`}>{r.email}</a></span>
      </div>
      {r.status === "open" ? (
        <>
          <div className="curation-facts caption">
            <span>Check it&apos;s them: look for <code>{r.proofCode}</code></span>
            {r.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer">{hostOf(l.url)}</a>)}
          </div>
          <form className="curation-form" action={action}>
            <input type="hidden" name="request" value={r.id} />
            <TextArea id={`reply-${r.id}`} name="reply" label="Reply" optional rows={2} maxLength={2000} hideCount help="Shown on the page of their request." />
            {state?.error ? <Alert tone="danger" message={state.error} /> : null}
            <div className="curation-actions">
              {/* The button pressed sends its own name and value with the form. */}
              <button className="fv-btn fv-btn-tertiary" type="submit" name="decision" value="accept" disabled={pending}>{pending ? "Saving" : accept}</button>
              <button className="fv-btn fv-btn-link" type="submit" name="decision" value="decline" disabled={pending}>Decline</button>
            </div>
          </form>
        </>
      ) : (
        <>
          {r.answer ? <p className="body-sm request-quote">You replied: {r.answer}</p> : null}
          {state?.error ? <Alert tone="danger" message={state.error} /> : null}
          {r.status === "closed" || (claim && r.status === "done") ? null : (
            <form className="curation-actions" action={action}>
              <input type="hidden" name="request" value={r.id} />
              <button className="fv-btn fv-btn-link" type="submit" name="decision" value="undo" disabled={pending}>{pending ? "Undoing" : "Undo"}</button>
            </form>
          )}
        </>
      )}
    </article>
  );
}

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; }
}
