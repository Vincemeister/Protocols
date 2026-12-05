"use client";

import { useActionState } from "react";
import { SourceLine } from "@/components/public/SourceLine";
import { Alert, Badge, BrandChip, EmptyState, Select, Tabs, TextArea } from "@/components/ui";
import { MAX_REVIEW } from "@/lib/creator/limits";
import type { CurationState } from "@/lib/seed/actions";
import type { CurationList, PublishedReview, QueuedCandidate } from "@/lib/seed/data";
import "./curation.css";

type Act = (state: CurationState, form: FormData) => Promise<CurationState>;

/**
 * C18 Curation queue: what the seed pipeline proposes for a curated profile,
 * one candidate at a time. Each is the creator's own words from a named
 * source; approving publishes it as that product's review, rejecting drops it.
 * Nothing reaches a profile any other way.
 *
 * The review is a field: it starts as the short quote the extraction chose,
 * and whoever approves decides how much of the passage below it to show. The
 * database refuses anything that is not the source's own words.
 *
 * Built from the system's components on the form-page template (no artboard;
 * the inventory lists it as v2). `approve` and `reject` are Server Actions;
 * `suggested` is the list each candidate most likely belongs in.
 */
export function CurationQueue({ candidates, lists, suggested, approve, reject }: {
  candidates: QueuedCandidate[]; lists: CurationList[]; suggested: Record<string, string | undefined>; approve: Act; reject: Act;
}) {
  if (!candidates.length) {
    return <EmptyState icon="check" title="Nothing waiting" message="New candidates appear here after the next newsletter or episode is read." />;
  }
  return (
    <div className="curation">
      {candidates.map((c) => (
        <Candidate key={c.id} candidate={c} lists={lists.filter((l) => l.profileId === c.profileId)} suggested={suggested[c.id]} approve={approve} reject={reject} />
      ))}
    </div>
  );
}

function Candidate({ candidate: c, lists, suggested, approve, reject }: { candidate: QueuedCandidate; lists: CurationList[]; suggested?: string; approve: Act; reject: Act }) {
  // useActionState runs a Server Action from a form and gives back its answer and whether it is still running.
  const [approved, approveAction, approving] = useActionState(approve, null);
  const [rejected, rejectAction, rejecting] = useActionState(reject, null);
  const state = approved ?? rejected;
  const busy = approving || rejecting;
  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <div className="fv-overline">@{c.username}{c.category ? ` · ${c.category}` : ""}</div>
          <h2 className="heading-6">{c.name}</h2>
        </div>
        {c.brand ? <BrandChip name={c.brand} /> : null}
      </div>
      <SourceLine source={{ ...c.source, hint: c.hint }} />
      <div className="curation-facts caption">
        {c.speaker === "sponsor_read" ? <Badge label="Sponsor read" /> : null}
        {c.code ? <span>Code <code>{c.code}</code>{c.codeTerms ? ` · ${c.codeTerms}` : ""}</span> : null}
        {c.confidence != null && c.confidence < 0.6 ? <Badge label="Low confidence" tone="warning" /> : null}
        {c.url ? <a href={c.url} target="_blank" rel="noopener">Product page</a> : <span>No product page: it will have no picture</span>}
      </div>
      {state?.error ? <Alert tone="danger" message={state.error} /> : null}
      {state?.done ? <Alert tone="success" message={state.done} /> : (
        <form className="curation-form">
          <input type="hidden" name="candidate" value={c.id} />
          <input type="hidden" name="url" value={c.url ?? ""} />
          <TextArea id={`review-${c.id}`} name="review" label="Review" value={c.quote} rows={5} maxLength={MAX_REVIEW} />
          <Passage text={c.passage} />
          <div className="curation-choose">
            <Select id={`list-${c.id}`} name="list" label="List" value={suggested} options={lists.map((l) => ({ value: l.id, label: l.name }))} />
            <div className="curation-actions">
              {/* formAction sends this form to a different action than the form's own: one form, two buttons. */}
              {/* Neutral buttons: a queue repeats them on every item, and the accent is for one action per screen. */}
              <button className="fv-btn fv-btn-tertiary" type="submit" formAction={approveAction} disabled={busy}>{approving ? "Approving" : "Approve"}</button>
              <button className="fv-btn fv-btn-link" type="submit" formAction={rejectAction} disabled={busy}>{rejecting ? "Rejecting" : "Reject"}</button>
            </div>
          </div>
        </form>
      )}
    </article>
  );
}


/** The passage a review is taken from, for copying more of it into the review. Never shown publicly. */
function Passage({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="curation-passage">
      <div className="fv-overline">The whole passage</div>
      {text.split(/\n\s*\n/).filter(Boolean).map((paragraph, i) => <p key={i} className="body-sm">{paragraph}</p>)}
    </div>
  );
}

/** The two halves of the curation screen: what is waiting, and what is already on a profile. */
export function CurationTabs({ selected, waiting, published }: { selected: "waiting" | "published"; waiting: number; published: number }) {
  return (
    <Tabs
      selected={selected}
      items={[
        { id: "waiting", label: "Waiting", count: waiting, href: "/admin/curation" },
        { id: "published", label: "Published", count: published, href: "/admin/curation/published" },
      ]}
    />
  );
}

/**
 * Reviews the pipeline has already published, each editable the same way:
 * the review as a field, the passage it comes from underneath.
 */
export function PublishedReviews({ reviews, save }: { reviews: PublishedReview[]; save: Act }) {
  if (!reviews.length) {
    return <EmptyState icon="check" title="Nothing published yet" message="Approved candidates appear here, where their reviews can still be changed." />;
  }
  return (
    <div className="curation">
      {reviews.map((r) => <Published key={r.productId} review={r} save={save} />)}
    </div>
  );
}

function Published({ review: r, save }: { review: PublishedReview; save: Act }) {
  const [state, saveAction, saving] = useActionState(save, null);
  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <div className="fv-overline">@{r.username} · {r.list}</div>
          <h2 className="heading-6">{r.name}</h2>
        </div>
        {r.brand ? <BrandChip name={r.brand} /> : null}
      </div>
      <SourceLine source={r.source} />
      {state?.error ? <Alert tone="danger" message={state.error} /> : null}
      {state?.done ? <Alert tone="success" message={state.done} /> : null}
      <form className="curation-form" action={saveAction}>
        <input type="hidden" name="product" value={r.productId} />
        <TextArea id={`review-${r.productId}`} name="review" label="Review" value={r.review} rows={5} maxLength={MAX_REVIEW} />
        <Passage text={r.passage} />
        <div className="curation-actions">
          <button className="fv-btn fv-btn-tertiary" type="submit" disabled={saving}>{saving ? "Saving" : "Save review"}</button>
        </div>
      </form>
    </article>
  );
}
