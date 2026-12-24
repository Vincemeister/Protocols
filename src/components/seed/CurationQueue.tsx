"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { chipOf } from "@/lib/shop-mark";
import { SourceLine } from "@/components/public/SourceLine";
import { Alert, Badge, BrandChip, EmptyState, Select, Tabs, TextArea, TextField } from "@/components/ui";
import { useDragOrder } from "@/components/creator/useDragOrder";
import { MAX_REVIEW } from "@/lib/creator/limits";
import type { CurationState } from "@/lib/seed/actions";
import type { CurationList, PublishedReview, QueuedCandidate } from "@/lib/seed/data";
import "./curation.css";

type Act = (state: CurationState, form: FormData) => Promise<CurationState>;
type SetOrder = (product: string, order: string[]) => Promise<CurationState>;
/**
 * C18 Curation queue: what the seed pipeline proposes for a curated profile,
 * one candidate at a time. Each is the creator's own words from a named
 * source; approving publishes it as that product's review, rejecting drops it.
 * Nothing reaches a profile any other way.
 *
 * The review is a field: it starts as the creator's whole passage about the
 * product (the short quote the extraction chose, where no stored section holds
 * it) and can be shortened before approving. The database refuses anything
 * that is not the source's own words.
 *
 * Built from the system's components on the form-page template (no artboard;
 * the inventory lists it as v2). `approve` and `reject` are Server Actions;
 * `suggested` is the list each candidate most likely belongs in.
 */
export function CurationQueue({ candidates, lists, suggested, approve, reject }: {
  candidates: QueuedCandidate[]; lists: CurationList[]; suggested: Record<string, string | undefined>; approve: Act; reject: Act;
}) {
  // Approve all: every candidate's own form is sent in turn, exactly as its Approve button would send it
  // (the review as it stands in the field, the list chosen), so each still gets its pictures.
  const forms = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState<{ done: number; total: number; failed: string[] } | null>(null);
  const [running, startRun] = useTransition();
  function approveAll() {
    const waiting = [...(forms.current?.querySelectorAll<HTMLFormElement>("form[data-name]") ?? [])].map((form) => ({ name: form.dataset.name ?? "", data: new FormData(form) }));
    if (!waiting.length) return;
    setRun({ done: 0, total: waiting.length, failed: [] });
    startRun(async () => {
      const failed: string[] = [];
      for (const [i, one] of waiting.entries()) {
        const answer = await approve(null, one.data).catch(() => ({ error: "We couldn't approve it. Try again." }) as CurationState);
        if (answer?.error) failed.push(`${one.name}: ${answer.error}`);
        setRun({ done: i + 1, total: waiting.length, failed: [...failed] });
      }
    });
  }

  return (
    <div className="curation">
      {candidates.length > 1 || run ? (
        <div className="curation-bar">
          {candidates.length > 1 ? (
            <div className="curation-actions">
              <button className="fv-btn fv-btn-tertiary" type="button" onClick={approveAll} disabled={running}>
                {running && run ? `Approving ${Math.min(run.done + 1, run.total)} of ${run.total}` : `Approve all ${candidates.length}`}
              </button>
            </div>
          ) : null}
          {run && !running ? (
            run.failed.length
              ? <Alert tone="warning" message={`Approved ${run.total - run.failed.length} of ${run.total}. Not approved: ${run.failed.join(" · ")}`} />
              : <Alert tone="success" message={`Approved ${run.total}.`} />
          ) : null}
        </div>
      ) : null}
      {candidates.length ? (
        <div ref={forms}>
          {candidates.map((c) => (
            <Candidate key={c.id} candidate={c} locked={running} lists={lists.filter((l) => l.profileId === c.profileId)} suggested={suggested[c.id]} approve={approve} reject={reject} />
          ))}
        </div>
      ) : (
        <EmptyState icon="check" title="Nothing waiting" message="New candidates appear here after the next newsletter or episode is read." />
      )}
    </div>
  );
}

function Candidate({ candidate: c, locked, lists, suggested, approve, reject }: { candidate: QueuedCandidate; locked: boolean; lists: CurationList[]; suggested?: string; approve: Act; reject: Act }) {
  // useActionState runs a Server Action from a form and gives back its answer and whether it is still running.
  const [approved, approveAction, approving] = useActionState(approve, null);
  const [rejected, rejectAction, rejecting] = useActionState(reject, null);
  const state = approved ?? rejected;
  const busy = approving || rejecting || locked;
  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <div className="fv-overline">@{c.username}{c.category ? ` · ${c.category}` : ""}</div>
          <h2 className="heading-6">{c.name}</h2>
        </div>
        <Chip brand={c.brand} url={c.url} list={c.category} />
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
        <form className="curation-form" data-name={c.name}>
          <input type="hidden" name="candidate" value={c.id} />
          <input type="hidden" name="url" value={c.url ?? ""} />
          {/* The field starts as the whole passage; it can still be shortened here. */}
          <TextArea id={`review-${c.id}`} name="review" label="Review" value={c.passage ?? c.quote} rows={c.passage ? 8 : 5} maxLength={MAX_REVIEW} />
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


/** The passage a shortened review is taken from, for copying more of it back in. Never shown publicly. */
function Passage({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="curation-passage">
      <div className="fv-overline">The whole passage</div>
      {text.split(/\n\s*\n/).filter(Boolean).map((paragraph, i) => <p key={i} className="body-sm">{paragraph}</p>)}
    </div>
  );
}

/** The parts of the curation screen: what is waiting, what is already on a profile, what has been read, and what creators ask for. */
export function CurationTabs({ selected, waiting, published, requests }: { selected: "waiting" | "published" | "sources" | "requests"; waiting: number; published: number; requests?: number }) {
  return (
    <div className="curation-tabs">
      <Tabs
        selected={selected}
        items={[
          { id: "waiting", label: "Waiting", count: waiting, href: "/admin/curation" },
          { id: "published", label: "Published", count: published, href: "/admin/curation/published" },
          { id: "sources", label: "Sources", href: "/admin/curation/sources" },
          { id: "requests", label: "Requests", count: requests || undefined, href: "/admin/curation/requests" },
        ]}
      />
    </div>
  );
}

/**
 * Reviews the pipeline has already published, each editable the same way.
 * A review is its whole passage unless it was shortened here; then the
 * passage shows underneath. One that no stored source holds says so.
 */
export function PublishedReviews({ reviews, save, fetchPictures, fetchLogo, fillLogos, refetchAll, setOrder }: { reviews: PublishedReview[]; save: Act; fetchPictures?: Act; fetchLogo?: Act; fillLogos?: Act; refetchAll?: Act; setOrder?: SetOrder }) {
  const [filled, fillAction, filling] = useActionState(fillLogos ?? (async () => null), null);
  const [refetched, refetchAction, refetching] = useActionState(refetchAll ?? (async () => null), null);
  const needLogo = reviews.filter(wantsLogo).length;
  if (!reviews.length) {
    return <EmptyState icon="check" title="Nothing published yet" message="Approved candidates appear here, where their reviews can still be changed." />;
  }
  return (
    <div className="curation">
      {(fillLogos && needLogo) || filled || refetchAll ? (
        <div className="curation-bar">
          {fillLogos && needLogo ? (
            <form className="curation-actions" action={fillAction}>
              <button className="fv-btn fv-btn-tertiary" type="submit" disabled={filling}>{filling ? "Looking for logos" : `Fill ${needLogo} missing ${needLogo === 1 ? "logo" : "logos"}`}</button>
            </form>
          ) : null}
          {filled?.error ? <Alert tone="danger" message={filled.error} /> : null}
          {filled?.done ? <Alert tone="success" message={filled.done} /> : null}
          {refetchAll ? (
            <form className="curation-actions" action={refetchAction}>
              <button className="fv-btn fv-btn-tertiary" type="submit" disabled={refetching}>{refetching ? "Fetching pictures" : "Fetch more pictures for all"}</button>
            </form>
          ) : null}
          {refetched?.error ? <Alert tone="danger" message={refetched.error} /> : null}
          {refetched?.done ? <Alert tone="success" message={refetched.done} /> : null}
        </div>
      ) : null}
      {reviews.map((r) => <Published key={r.productId} review={r} save={save} fetchPictures={fetchPictures} fetchLogo={fetchLogo} setOrder={setOrder} />)}
    </div>
  );
}

function Published({ review: r, save, fetchPictures, fetchLogo, setOrder }: { review: PublishedReview; save: Act; fetchPictures?: Act; fetchLogo?: Act; setOrder?: SetOrder }) {
  const [state, saveAction, saving] = useActionState(save, null);
  return (
    <article className="curation-item">
      <div className="curation-head">
        <div>
          <div className="fv-overline">@{r.username} · {r.list}</div>
          <h2 className="heading-6">{r.name}</h2>
        </div>
        <Chip brand={r.brand} logo={r.logo} url={r.url} list={r.list} />
      </div>
      <SourceLine source={r.source} />
      {r.matched ? null : <div className="curation-facts caption"><Badge label="No source matched" tone="warning" /><span>Kept as it is until its issue is stored on Sources.</span></div>}
      {state?.error ? <Alert tone="danger" message={state.error} /> : null}
      {state?.done ? <Alert tone="success" message={state.done} /> : null}
      <form className="curation-form" action={saveAction}>
        <input type="hidden" name="product" value={r.productId} />
        <TextArea id={`review-${r.productId}`} name="review" label="Review" value={r.review} rows={5} maxLength={MAX_REVIEW} />
        {r.passage && r.passage.trim() !== r.review.trim() ? <Passage text={r.passage} /> : null}
        <div className="curation-actions">
          <button className="fv-btn fv-btn-tertiary" type="submit" disabled={saving}>{saving ? "Saving" : "Save review"}</button>
        </div>
      </form>
      {fetchPictures ? <Pictures review={r} fetch={fetchPictures} setOrder={setOrder} /> : null}
      {fetchLogo && takesLogo(r) ? <Logo review={r} fetch={fetchLogo} /> : null}
    </article>
  );
}

/**
 * A published product's pictures: how many it has, and a way to fetch them
 * again, from its own page or from another page that shows it (a publisher's
 * page for a book whose newsletter gave no link). Opens by itself when the
 * product has none.
 */
function Pictures({ review: r, fetch, setOrder }: { review: PublishedReview; fetch: Act; setOrder?: SetOrder }) {
  const [state, fetchAction, fetching] = useActionState(fetch, null);
  const count = r.pictures ? `${r.pictures} ${r.pictures === 1 ? "picture" : "pictures"}` : "No picture yet";
  return (
    <details className="curation-pictures" open={!r.pictures}>
      <summary className="caption">{count}{r.pictures ? " · reorder or fetch again" : ""}</summary>
      {setOrder && r.images.length > 1 ? <PictureOrder product={r.productId} images={r.images} save={setOrder} /> : null}
      <form className="curation-form" action={fetchAction}>
        <input type="hidden" name="product" value={r.productId} />
        <TextField
          id={`pictures-${r.productId}`} name="url" type="url" inputMode="url" autoCapitalize="none" spellCheck={false}
          label="Page to fetch pictures from" value={r.url ?? ""} placeholder="https://"
          help="Its first ten pictures replace the ones the product has now."
        />
        {state?.error ? <Alert tone="danger" message={state.error} /> : null}
        {state?.done ? <Alert tone="success" message={state.done} /> : null}
        <div className="curation-actions">
          <button className="fv-btn fv-btn-tertiary" type="submit" disabled={fetching}>{fetching ? "Fetching" : "Fetch pictures"}</button>
        </div>
      </form>
    </details>
  );
}

/**
 * A published product's pictures as a strip of squares, reordered by holding
 * one and dragging it into place (useDragOrder). The order saves by itself
 * when a picture is let go, as a list's products do.
 */
function PictureOrder({ product, images, save }: { product: string; images: string[]; save: SetOrder }) {
  const [order, setOrder] = useState(images);
  const [saved, setSaved] = useState<CurationState>(null);
  const [saving, startSaving] = useTransition();
  const drop = (final: string[]) => {
    if (final.join() === images.join() && !saved) return;
    startSaving(async () => {
      const answer = await save(product, final);
      setSaved(answer);
      if (answer?.error) setOrder(images); // put back
    });
  };
  const dragging = useDragOrder({ keys: order, move: setOrder, drop, disabled: saving });
  return (
    <div className="curation-order">
      <div className="curation-covers" role="list" aria-label="Pictures, in order">
        {order.map((src, i) => (
          <div key={src} role="listitem" className="curation-cover" aria-label={i === 0 ? "The first picture" : `Picture ${i + 1}`} {...dragging.bind(src)}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a stored picture, shown small */}
            <img src={src} alt="" loading="lazy" draggable={false} />
            {i === 0 ? <span className="curation-cover-n caption">Cover</span> : null}
          </div>
        ))}
      </div>
      <p className="caption curation-hint">{saving ? "Saving the order…" : "Hold a picture and drag it into place. The first is the one cards and list covers show."}</p>
      {saved?.error ? <Alert tone="danger" message={saved.error} /> : null}
    </div>
  );
}

/** A book's "brand" is its author, who has no logo; every other product could have one. */
function takesLogo(r: PublishedReview) {
  return !!r.brand && !/^books?$/i.test(r.list.trim());
}
/** Products still without a logo, for "Fill N missing logos". */
function wantsLogo(r: PublishedReview) {
  return !r.logo && takesLogo(r);
}

/** Marketplaces show their own logo, never the brand's, so their address is no help here. */
const MARKETPLACE = /(^|\.)(amazon\.[a-z.]+|a\.co|amzn\.to|ebay\.[a-z.]+|etsy\.com|aliexpress\.com|tokopedia\.com|shopee\.[a-z.]+|lazada\.[a-z.]+|walmart\.com|target\.com|bestbuy\.com)$/i;
function brandPage(url?: string) {
  try { return url && !MARKETPLACE.test(new URL(url).hostname) ? url : ""; } catch { return ""; }
}

/** A published product's missing brand logo, from the brand's own site. */
function Logo({ review: r, fetch }: { review: PublishedReview; fetch: Act }) {
  const [state, fetchAction, fetching] = useActionState(fetch, null);
  if (state?.done) return <Alert tone="success" message={state.done} />;
  return (
    <details className="curation-pictures">
      <summary className="caption">{r.logo ? "Brand logo · replace it" : "No brand logo · add one"}</summary>
      <form className="curation-form" action={fetchAction}>
        <input type="hidden" name="product" value={r.productId} />
        <TextField
          id={`logo-${r.productId}`} name="url" type="url" inputMode="url" autoCapitalize="none" spellCheck={false}
          label={`${r.brand}'s own site`} value={brandPage(r.url)} placeholder="https://"
          help="The logo is read from this page. A marketplace page shows the shop's logo, not the brand's."
        />
        {state?.error ? <Alert tone="danger" message={state.error} /> : null}
        <div className="curation-actions">
          <button className="fv-btn fv-btn-tertiary" type="submit" disabled={fetching}>{fetching ? "Fetching" : "Fetch logo"}</button>
        </div>
      </form>
    </details>
  );
}

/** The chip as the public page will show it: a book shows its shop's mark or nothing, never the author. */
function Chip({ brand, logo, url, list }: { brand?: string; logo?: boolean; url?: string; list?: string }) {
  const chip = chipOf({ brand, logo: logo ? "stored" : null, url }, list);
  return chip.name || chip.mark ? <BrandChip name={chip.name ?? ""} mark={chip.mark} /> : null;
}
