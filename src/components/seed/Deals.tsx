"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alert, Badge, EmptyState, TextField, type Tone } from "@/components/ui";
import type { DealAnswer } from "@/lib/deals/actions";
import type { CheckedDeal, DealProblem, DealsView } from "@/lib/deals/attention";
import "./curation.css";

type Act = (state: DealAnswer, form: FormData) => Promise<DealAnswer>;

const PROBLEM: Record<DealProblem, { label: string; tone?: Tone; says: string }> = {
  changed: { label: "New offer", tone: "warning", says: "The creator now gives other terms than the page shows." },
  hidden: { label: "Hidden", tone: "danger", says: "Its link was gone two weeks in a row, so the deal is off the page. It comes back by itself if the link opens again." },
  gone: { label: "Link gone", tone: "danger", says: "Its link didn't open this week. If it is still gone next week, the deal is hidden." },
  noOffer: { label: "Not on its page", says: "The link opens, but the offer couldn't be found on it. Some shops only show it at the checkout." },
};

/** C18, Deals: what the weekly check found that needs a person. */
export function Deals({ deals, answer }: { deals: DealsView; answer: Act }) {
  const { attention, unread, fine, waiting, lastRun, unreadFeeds } = deals;
  const counts = [
    fine ? `${fine} fine` : "", unread.length ? `${unread.length} couldn't be opened` : "", waiting ? `${waiting} not checked yet` : "",
  ].filter(Boolean).join(" · ");
  return (
    <div className="curation">
      <div className="curation-bar">
        <p className="body-sm curation-hint">
          {lastRun ? `Checked every Monday, last on ${lastRun}.` : "Checked every Monday. The first check hasn't run yet."}{counts ? ` ${counts}.` : ""}
        </p>
        {unreadFeeds.length ? <Alert tone="warning" message={`New episodes couldn't be read for ${unreadFeeds.join(", ")}.`} /> : null}
      </div>
      {attention.length ? attention.map((d) => <Deal key={d.id} deal={d} answer={answer} />)
        : lastRun ? <EmptyState icon="check" title="No deal needs a look" message="Changed offers and dead links appear here after each check." /> : null}
      {unread.length ? (
        <details className="curation-item curation-pictures">
          <summary className="body-sm">Couldn&apos;t be opened ({unread.length})</summary>
          <p className="caption curation-hint">These shops turn away automatic visits. Their deals stay up and age by the last mention.</p>
          {unread.map((d) => (
            <div key={d.id} className="curation-facts caption">
              <span><Link href={d.href}>{d.product}</Link> · {d.creator}</span>
              {d.link ? <a href={d.link} target="_blank" rel="noopener">Open the link</a> : null}
            </div>
          ))}
        </details>
      ) : null}
    </div>
  );
}

function Deal({ deal: d, answer }: { deal: CheckedDeal; answer: Act }) {
  const [state, action, pending] = useActionState(answer, null);
  const problem = PROBLEM[d.problem!];
  const down = state?.done === "taken down";
  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <div className="fv-overline">{d.creator}</div>
          <h2 className="heading-6"><Link className="quiet-link" href={d.href}>{d.product}</Link></h2>
        </div>
        <Badge label={problem.label} tone={problem.tone} />
      </div>
      <p className="body-sm">{problem.says}</p>
      <div className="curation-facts caption">
        <span>On the page: {d.terms}</span>
        <span>Last mentioned {d.seen}</span>
        {d.link ? <a href={d.link} target="_blank" rel="noopener">Open the link</a> : null}
      </div>
      {d.said ? (
        <p className="body-sm deal-said">
          “{d.said.line}” <span className="caption curation-note">{d.said.url ? <a href={d.said.url} target="_blank" rel="noopener">{d.said.date}</a> : d.said.date}</span>
        </p>
      ) : null}
      <form className="curation-form" action={action}>
        <input type="hidden" name="product" value={d.id} />
        {d.problem === "changed" && !down ? <TextField id={`terms-${d.id}`} name="terms" label="Offer" value={d.benefit} maxLength={200} hideCount help="Shown in front of the code or address, like “20% off your first order”." /> : null}
        {state?.error ? <Alert tone="danger" message={state.error} /> : null}
        <div className="curation-actions">
          {down ? (
            <>
              <span className="body-sm curation-note">Taken down.</span>
              <button className="fv-btn fv-btn-link" type="submit" name="decision" value="undo" disabled={pending}>Undo</button>
            </>
          ) : (
            <>
              {d.problem === "changed" ? <button className="fv-btn fv-btn-tertiary" type="submit" name="decision" value="save" disabled={pending}>{pending ? "Saving" : "Save offer"}</button> : null}
              <button className="fv-btn fv-btn-link" type="submit" name="decision" value="retire" disabled={pending}>Take deal down</button>
            </>
          )}
        </div>
      </form>
    </article>
  );
}
