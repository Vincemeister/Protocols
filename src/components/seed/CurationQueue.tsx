"use client";

import { useActionState } from "react";
import { SourceLine } from "@/components/public/SourceLine";
import { Alert, Badge, BrandChip, EmptyState, Select } from "@/components/ui";
import type { CurationState } from "@/lib/seed/actions";
import type { CurationList, QueuedCandidate } from "@/lib/seed/data";
import "./curation.css";

type Act = (state: CurationState, form: FormData) => Promise<CurationState>;

/**
 * C18 Curation queue: what the seed pipeline proposes for a curated profile,
 * one candidate at a time. Each is the creator's own words from a named
 * source; approving publishes it as that product's review, rejecting drops it.
 * Nothing reaches a profile any other way.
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
      <p className="body">{c.quote}</p>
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
          <Select id={`list-${c.id}`} name="list" label="List" value={suggested} options={lists.map((l) => ({ value: l.id, label: l.name }))} />
          <div className="curation-actions">
            {/* formAction sends this form to a different action than the form's own: one form, two buttons. */}
            {/* Neutral buttons: a queue repeats them on every item, and the accent is for one action per screen. */}
            <button className="fv-btn fv-btn-tertiary" type="submit" formAction={approveAction} disabled={busy}>{approving ? "Approving" : "Approve"}</button>
            <button className="fv-btn fv-btn-link" type="submit" formAction={rejectAction} disabled={busy}>{rejecting ? "Rejecting" : "Reject"}</button>
          </div>
        </form>
      )}
    </article>
  );
}

