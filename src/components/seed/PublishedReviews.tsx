"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useDragOrder } from "@/components/creator/useDragOrder";
import { Modal } from "@/components/me/Modal";
import { SourceLine } from "@/components/public/SourceLine";
import { Alert, Badge, Button, EmptyState, Icon, Photo, SearchField, Select, TextArea, TextField } from "@/components/ui";
import { MAX_REVIEW } from "@/lib/creator/limits";
import type { CurationState } from "@/lib/seed/actions";
import type { CurationList, PublishedReview } from "@/lib/seed/data";
import { sayMissing } from "@/lib/seed/picture-answer";
import { isBookList } from "@/lib/shop-mark";
import { Chip, ListFilter, matches, Passage } from "./parts";
import { untried, usePictureRun, type FetchOne, type PictureJob } from "./usePictureRun";
import "./curation.css";

type Act = (state: CurationState, form: FormData) => Promise<CurationState>;
type SetOrder = (product: string, order: string[]) => Promise<CurationState>;

/** Server Actions behind the screen; `fetchOne` stands in for the picture endpoint on /dev/screens. */
export interface PublishedActions {
  save: Act; fetchPictures: Act; fetchLogo: Act; setOrder: SetOrder;
  move: (product: string, list: string) => Promise<CurationState>;
  takeBack: (product: string) => Promise<CurationState>;
  finish: (products: string[]) => Promise<void>;
  fetchOne?: FetchOne;
}

/** What still needs a hand on a published product. */
type Need = "all" | "picture" | "logo" | "source";
/** A product's pictures are looked for again while it has fewer than this (PICTURES in src/lib/seed/pictures.ts). */
const FULL = 10;

function needs(r: PublishedReview, need: Need) {
  if (need === "picture") return !r.images.length;
  if (need === "logo") return wantsLogo(r);
  if (need === "source") return !r.matched;
  return true;
}

/**
 * C18, second tab, one creator: what the pipeline has published, list by
 * list, as compact rows. A row opens to change its review, list, pictures or
 * logo, or to take the product back to Waiting. A review is its whole passage
 * unless it was shortened here; then the passage shows underneath.
 */
export function PublishedReviews({ reviews, lists, actions }: { reviews: PublishedReview[]; lists: CurationList[]; actions: PublishedActions }) {
  const [open, setOpen] = useState<string>();
  const [need, setNeed] = useState<Need>("all");
  const [list, setList] = useState("");
  const [typed, setTyped] = useState("");
  const { run, add } = usePictureRun({ fetchOne: actions.fetchOne, finish: actions.finish });

  // A run that was cut short (the page was left while it went) goes on by
  // itself: products without a picture that nobody has asked for yet. Once per visit.
  const resumed = useRef(Boolean(actions.fetchOne)); // not with the made-up data of /dev/screens
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const bare = reviews.filter((r) => !r.images.length && r.url);
    const left = untried(bare.map((r) => r.productId));
    add(bare.filter((r) => left.has(r.productId)).map((r) => ({ product: r.productId, name: r.name, want: "first" })));
  }, [reviews, add]);

  if (!reviews.length) return <EmptyState icon="check" title="Nothing published yet" message="Approved candidates appear here, where they can still be changed." />;

  // A row that is open stays while it is being worked on, even when it no longer matches ("No picture", then it has one).
  const shown = reviews.filter((r) => r.productId === open || (needs(r, need) && (!list || r.listId === list) && matches(typed, r.name, r.brand, r.review)));
  const jobs = (some: PublishedReview[], want: PictureJob["want"]) => some.map((r) => ({ product: r.productId, name: r.name, want, had: r.images.length }));
  const bare = shown.filter((r) => !r.images.length && r.url);
  const few = shown.filter((r) => r.images.length && r.images.length < FULL && r.url);
  const count = (n: Need) => reviews.filter((r) => needs(r, n)).length;
  const options = ([["picture", "No picture"], ["logo", "No logo"], ["source", "No source matched"]] as const).filter(([n]) => n === need || count(n));

  return (
    <div className="curation">
      <div className="curation-bar">
        <div className="curation-filters">
          <ListFilter id="published-list" lists={lists} value={list} onChange={setList} countOf={(l) => reviews.filter((r) => r.listId === l).length} />
          <Select id="published-need" label="Show" value={need} onChange={(n) => setNeed(n as Need)} options={[{ value: "all", label: "Everything" }, ...options.map(([n, label]) => ({ value: n, label: `${label} (${count(n)})` }))]} />
        </div>
        <SearchField placeholder="Search what is published" onChange={setTyped} />
        {bare.length || few.length ? (
          <div className="curation-actions">
            {bare.length ? <Button size="sm" disabled={run?.running} label={`Fetch pictures for ${bare.length} without`} onClick={() => add(jobs(bare, "first"))} /> : null}
            {few.length ? <Button size="sm" disabled={run?.running} label={`Look for more pictures (${few.length})`} onClick={() => add(jobs(few, "more"))} /> : null}
          </div>
        ) : null}
      </div>
      {run ? (
        <div className="curation-progress">
          <Alert
            tone={run.running ? undefined : run.found ? "success" : "warning"}
            message={run.running
              ? `Fetching pictures: ${run.done} of ${run.total}. Keep this page open.`
              : `New pictures for ${run.found} of ${run.total}.${run.missing.length ? ` ${sayMissing(run.missing)}` : ""}`}
          />
        </div>
      ) : null}
      {shown.length ? lists.map((l) => {
        const rows = shown.filter((r) => r.listId === l.id);
        return rows.length ? (
          <section key={l.id} className="curation-group" aria-label={l.name}>
            <div className="curation-group-head"><h3 className="heading-6">{l.name} <span className="curation-note">{rows.length}</span></h3></div>
            {rows.map((r) => <Published key={r.productId} review={r} lists={lists} actions={actions} open={open === r.productId} toggle={() => setOpen(open === r.productId ? undefined : r.productId)} />)}
          </section>
        ) : null;
      }) : <EmptyState icon="search" title="Nothing matches" message="Try another list, or clear the search." />}
    </div>
  );
}

function Published({ review: r, lists, actions, open, toggle }: { review: PublishedReview; lists: CurationList[]; actions: PublishedActions; open: boolean; toggle: () => void }) {
  const lacks = [r.images.length ? "" : "No picture", wantsLogo(r) ? "No logo" : ""].filter(Boolean);
  return (
    <article className="curation-row">
      <button type="button" className="curation-open curation-open-thumb" aria-expanded={open} onClick={toggle}>
        <span className="curation-thumb">
          {r.images[0] ? <Photo src={r.images[0]} widths={[200]} /> : <Icon name="image" />}
        </span>
        <span className="curation-open-text">
          <span className="curation-name">{r.name}</span>
          <span className="caption curation-note">{[r.brand !== r.name ? r.brand : "", r.source.date, ...lacks].filter(Boolean).join(" · ")}</span>
        </span>
        <Icon name="chevron-down" />
      </button>
      {open ? <Editor review={r} lists={lists} actions={actions} /> : null}
    </article>
  );
}

function Editor({ review: r, lists, actions }: { review: PublishedReview; lists: CurationList[]; actions: PublishedActions }) {
  // useActionState runs a Server Action from a form and gives back its answer and whether it is still running.
  const [state, saveAction, saving] = useActionState(actions.save, null);
  return (
    <div className="curation-form">
      <div className="curation-facts caption">
        <Chip brand={r.brand} logo={r.logo} badge={r.badge} url={r.url} list={r.book ? "Books" : r.list} />
        {r.url ? <a href={r.url} target="_blank" rel="noopener">Product page</a> : null}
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
      <Move review={r} lists={lists} move={actions.move} />
      <Pictures review={r} fetch={actions.fetchPictures} setOrder={actions.setOrder} />
      {takesLogo(r) ? <Logo review={r} fetch={actions.fetchLogo} /> : null}
      <TakeBack review={r} takeBack={actions.takeBack} />
    </div>
  );
}

/** Another list for a published product. Choosing one moves it; there is nothing else to press. */
function Move({ review: r, lists, move }: { review: PublishedReview; lists: CurationList[]; move: PublishedActions["move"] }) {
  const [answer, setAnswer] = useState<CurationState>(null);
  const [moving, start] = useTransition();
  if (lists.length < 2) return null;
  return (
    <>
      <Select
        // A new key puts the choice back to where the product really is after a move that failed.
        key={`${r.listId}-${answer?.error ? "again" : ""}`} id={`move-${r.productId}`} label="List" value={r.listId} disabled={moving}
        help={moving ? "Moving…" : "Choosing another list moves it there. Its old address keeps working."}
        options={lists.map((l) => ({ value: l.id, label: l.name }))}
        onChange={(to) => { setAnswer(null); start(async () => setAnswer(await move(r.productId, to).catch(() => ({ error: "We couldn't move it. Try again." }) as CurationState))); }}
      />
      {answer?.error ? <Alert tone="danger" message={answer.error} /> : null}
    </>
  );
}

/** Off the page and back to Waiting, after a question: saves of it are lost. */
function TakeBack({ review: r, takeBack }: { review: PublishedReview; takeBack: PublishedActions["takeBack"] }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div className="curation-actions">
      <Button variant="link" size="sm" icon="undo" label="Take back to Waiting" onClick={() => { setError(undefined); setAsking(true); }} />
      {asking ? (
        <Modal
          alert title={`Take ${r.name} off the page?`} onClose={() => { if (!pending) setAsking(false); }}
          body={<><p>It waits for approval again, with its review as it is now. Its pictures are removed, and so is anyone&apos;s save of it.</p>{error ? <Alert tone="danger" message={error} /> : null}</>}
          actions={[
            { label: "Cancel", variant: "tertiary", disabled: pending, onClick: () => setAsking(false) },
            {
              label: pending ? "Taking back" : "Take back", variant: "danger", disabled: pending,
              onClick: () => start(async () => {
                const answer = await takeBack(r.productId).catch(() => ({ error: "We couldn't take it back. Try again." }) as CurationState);
                if (answer?.error) setError(answer.error); else setAsking(false);
              }),
            },
          ]}
        />
      ) : null}
    </div>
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
  const count = r.images.length ? `${r.images.length} ${r.images.length === 1 ? "picture" : "pictures"}` : "No picture yet";
  return (
    <details className="curation-pictures" open={!r.images.length}>
      <summary className="caption">{count}{r.images.length ? " · reorder or fetch again" : ""}</summary>
      {setOrder && r.images.length > 1 ? <PictureOrder product={r.productId} images={r.images} save={setOrder} /> : null}
      <form className="curation-form" action={fetchAction}>
        <input type="hidden" name="product" value={r.productId} />
        <input type="hidden" name="name" value={r.name} />
        <TextField
          id={`pictures-${r.productId}`} name="url" inputMode="url" autoCapitalize="none" spellCheck={false}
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
            <Photo src={src} widths={[480]} draggable={false} />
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
  return !!r.brand && !r.book && !isBookList(r.list);
}
/** Products still without a logo: the "No logo" filter, and the note on a row. */
function wantsLogo(r: PublishedReview) {
  return !r.logo && takesLogo(r);
}

/** Marketplaces show their own logo, never the brand's, so their address is no help here. */
const MARKETPLACE = /(^|\.)(amazon\.[a-z.]+|a\.co|amzn\.to|ebay\.[a-z.]+|etsy\.com|aliexpress\.com|tokopedia\.com|shopee\.[a-z.]+|lazada\.[a-z.]+|walmart\.com|target\.com|bestbuy\.com)$/i;
function brandPage(url?: string) {
  try { return url && !MARKETPLACE.test(new URL(url).hostname) ? url : ""; } catch { return ""; }
}

/** The logo of a published product's brand, from the brand's own site: every product of the brand gets it. */
function Logo({ review: r, fetch }: { review: PublishedReview; fetch: Act }) {
  const [state, fetchAction, fetching] = useActionState(fetch, null);
  if (state?.done) return <Alert tone="success" message={state.done} />;
  return (
    <details className="curation-pictures">
      <summary className="caption">{r.logo ? "Brand logo · replace it" : "No brand logo · add one"}</summary>
      <form className="curation-form" action={fetchAction}>
        <input type="hidden" name="product" value={r.productId} />
        <TextField
          id={`logo-${r.productId}`} name="url" inputMode="url" autoCapitalize="none" spellCheck={false}
          label={`${r.brand}'s own site`} value={brandPage(r.url)} placeholder="https://"
          help={`Every ${r.brand} product shows this logo. A marketplace page shows the shop's logo, not the brand's.`}
        />
        {state?.error ? <Alert tone="danger" message={state.error} /> : null}
        <div className="curation-actions">
          <button className="fv-btn fv-btn-tertiary" type="submit" disabled={fetching}>{fetching ? "Fetching" : "Fetch logo"}</button>
        </div>
      </form>
    </details>
  );
}
