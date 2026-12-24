"use client";

import { useMemo, useState, useTransition } from "react";
import { Modal } from "@/components/me/Modal";
import { SourceLine } from "@/components/public/SourceLine";
import { Alert, Badge, Button, EmptyState, Icon, SearchField, Select, TextArea } from "@/components/ui";
import { MAX_REVIEW } from "@/lib/creator/limits";
import type { ApproveAnswer, ApproveItem, CurationState } from "@/lib/seed/actions";
import type { CurationList, QueuedCandidate } from "@/lib/seed/data";
import { inBulk, isKind, productsIn, suggestedList, toCheck, type Kind } from "@/lib/seed/queue";
import { withoutEmphasis, withoutLeadingName, withoutLinks } from "@/lib/review-text";
import { Chip, ListFilter, matches, Passage } from "./parts";
import { usePictureRun, type FetchOne } from "./usePictureRun";
import "./curation.css";

/** Server Actions behind the screen; `fetchOne` stands in for the picture endpoint on /dev/screens. */
export interface QueueActions {
  approve: (items: ApproveItem[]) => Promise<ApproveAnswer[]>;
  reject: (candidate: string) => Promise<CurationState>;
  restore: (candidate: string) => Promise<CurationState>;
  finish: (products: string[]) => Promise<void>;
  fetchOne?: FetchOne;
}

/** What has been done to a candidate since the screen opened. "gone": approved among many, no longer shown. */
type Outcome = "approved" | "rejected" | "gone";
interface Edit { review?: string; list?: string }

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** Sent this many at a time, so a creator's hundred is a few quick calls with a count in between. */
const BATCH = 20;
const FAILED = "We couldn't reach the server. Try again.";

/**
 * C18 Curation queue, one creator: what the seed pipeline proposes, list by
 * list, each a compact row to read and approve or reject, or to open and
 * change first. A whole list or everything in view is approved at once.
 *
 * Bulk approval leaves out what needs a look: a doubt the extraction noted, a
 * low confidence, or no list to go into. Sponsor reads and products the
 * creator has a stake in are marked, not held back.
 *
 * The screen keeps its own copy of the queue: a row that is dealt with stays
 * where it is, so nothing jumps under the finger. Approving is quick;
 * pictures follow by themselves (usePictureRun). Nothing reaches a profile
 * any other way, and the database refuses a review that is not the source's
 * own words.
 *
 * Built from the system's components (no artboard; the inventory lists it as v2).
 */
export function CurationQueue({ candidates: given, lists, actions }: { candidates: QueuedCandidate[]; lists: CurationList[]; actions: QueueActions }) {
  const [candidates] = useState(given);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<string>();
  const [kind, setKind] = useState<Kind>("all");
  const [list, setList] = useState("");
  const [typed, setTyped] = useState("");
  const [asking, setAsking] = useState<{ title: string; items: QueuedCandidate[]; left: number }>();
  const [bulk, setBulk] = useState<{ done: number; total: number; refused: number; running: boolean }>();
  const [, start] = useTransition();
  const { run, add } = usePictureRun({ fetchOne: actions.fetchOne, finish: actions.finish });

  const home = useMemo(() => new Map(candidates.map((c) => [c.id, suggestedList(c, lists) ?? ""])), [candidates, lists]);
  const mentions = useMemo(() => {
    const count = new Map<string, number>();
    for (const c of candidates) if (c.speaker === "creator") count.set(c.sameAs, (count.get(c.sameAs) ?? 0) + 1);
    return count;
  }, [candidates]);

  const waits = (c: QueuedCandidate) => !outcomes[c.id];
  const left = candidates.filter(waits);
  // Rows on screen: what matches the filters, with what was just dealt with still in its place.
  const shown = candidates.filter((c) => outcomes[c.id] !== "gone" && isKind(c, kind, lists) && (!list || home.get(c.id) === list) && matches(typed, c.name, c.brand, c.passage ?? c.quote));
  const shownLeft = shown.filter(waits);
  const all = inBulk(shownLeft, kind, lists);
  const narrowed = kind !== "all" || Boolean(list) || Boolean(typed.trim());

  const itemOf = (c: QueuedCandidate): ApproveItem => {
    const edit = edits[c.id] ?? {};
    const review = edit.review?.trim();
    return { candidate: c.id, list: edit.list ?? home.get(c.id) ?? "", review: review && review !== (c.passage ?? c.quote).trim() ? review : undefined };
  };

  /** Approve some candidates and take in the answers. Returns how many were refused. */
  async function approve(some: QueuedCandidate[], outcome: Outcome) {
    const answers = await actions.approve(some.map(itemOf)).catch(() => some.map((c) => ({ candidate: c.id, error: FAILED }) as ApproveAnswer));
    const byId = new Map(answers.map((a) => [a.candidate, a]));
    const good = some.filter((c) => byId.get(c.id)?.product);
    const bad = some.filter((c) => !byId.get(c.id)?.product);
    setOutcomes((o) => ({ ...o, ...Object.fromEntries(good.map((c) => [c.id, outcome])) }));
    setErrors((e) => ({ ...e, ...Object.fromEntries(good.map((c) => [c.id, ""])), ...Object.fromEntries(bad.map((c) => [c.id, byId.get(c.id)?.error ?? FAILED])) }));
    add(good.map((c) => ({ product: byId.get(c.id)!.product!, name: c.name, want: "first" as const })));
    return bad.length;
  }

  /** One row's button: mark it busy, do it, let go. */
  function one(c: QueuedCandidate, work: () => Promise<void>) {
    setBusy((b) => new Set(b).add(c.id));
    start(async () => {
      await work();
      setBusy((b) => { const next = new Set(b); next.delete(c.id); return next; });
    });
  }
  const approveOne = (c: QueuedCandidate) => one(c, async () => { if (!(await approve([c], "approved"))) setOpen((o) => (o === c.id ? undefined : o)); });
  const rejectOne = (c: QueuedCandidate) => one(c, async () => {
    const answer = await actions.reject(c.id).catch(() => ({ error: FAILED }) as CurationState);
    setErrors((e) => ({ ...e, [c.id]: answer?.error ?? "" }));
    if (!answer?.error) { setOutcomes((o) => ({ ...o, [c.id]: "rejected" })); setOpen((o) => (o === c.id ? undefined : o)); }
  });
  const restoreOne = (c: QueuedCandidate) => one(c, async () => {
    const answer = await actions.restore(c.id).catch(() => ({ error: FAILED }) as CurationState);
    setErrors((e) => ({ ...e, [c.id]: answer?.error ?? "" }));
    if (!answer?.error) setOutcomes((o) => { const next = { ...o }; delete next[c.id]; return next; });
  });

  function approveMany(items: QueuedCandidate[]) {
    setAsking(undefined);
    setBulk({ done: 0, total: items.length, refused: 0, running: true });
    start(async () => {
      let refused = 0;
      for (let i = 0; i < items.length; i += BATCH) {
        refused += await approve(items.slice(i, i + BATCH), "gone");
        setBulk({ done: Math.min(i + BATCH, items.length), total: items.length, refused, running: true });
      }
      setBulk({ done: items.length, total: items.length, refused, running: false });
    });
  }

  const count = (k: Kind) => left.filter((c) => isKind(c, k, lists)).length;
  const kinds = ([["check", "To check"], ["sponsor", "Sponsor reads"], ["tie", "Creator has a stake"]] as const).filter(([k]) => k === kind || count(k));
  const working = Boolean(bulk?.running);

  return (
    <div className="curation">
      {candidates.length ? (
        <div className="curation-bar">
          <div className="curation-filters">
            <ListFilter id="waiting-list" lists={lists} value={list} onChange={setList} countOf={(l) => left.filter((c) => home.get(c.id) === l).length} />
            <Select id="waiting-kind" label="Show" value={kind} onChange={(k) => setKind(k as Kind)} options={[{ value: "all", label: "Everything" }, ...kinds.map(([k, label]) => ({ value: k, label: `${label} (${count(k)})` }))]} />
          </div>
          <SearchField placeholder="Search what is waiting" onChange={setTyped} />
          {all.length || working ? (
            <div className="curation-all">
              <Button
                variant="primary" disabled={working}
                label={working ? `Approving ${bulk!.done} of ${bulk!.total}` : `Approve ${narrowed ? "these" : "all"} ${all.length}`}
                onClick={() => setAsking({ title: `Approve ${many(productsIn(all), "product")}?`, items: all, left: shownLeft.length - all.length })}
              />
              {shownLeft.length > all.length ? <span className="caption curation-note">{shownLeft.length - all.length} to check stay behind</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <Progress bulk={bulk} run={run} />

      {candidates.length && !lists.length ? (
        <EmptyState icon="list" title="No lists yet" message="This profile needs a list before anything can be approved into it." />
      ) : !left.length && !shown.length ? (
        <EmptyState icon="check" title="Nothing waiting" message={candidates.length ? "Everything here has been dealt with." : "New candidates appear here after the next newsletter or episode is read."} />
      ) : !shown.length ? (
        <EmptyState icon="search" title="Nothing matches" message="Try another list, or clear the search." />
      ) : (
        lists.map((l) => {
          const rows = shown.filter((c) => home.get(c.id) === l.id);
          if (!rows.length) return null;
          const waiting = rows.filter(waits);
          const some = inBulk(waiting, kind, lists);
          return (
            <section key={l.id} className="curation-group" aria-label={l.name}>
              <div className="curation-group-head">
                <h3 className="heading-6">{l.name} <span className="curation-note">{waiting.length || ""}</span></h3>
                {some.length > 1 ? (
                  <Button
                    size="sm" label={`Approve ${some.length}`} ariaLabel={`Approve ${some.length} in ${l.name}`} disabled={working}
                    onClick={() => setAsking({ title: `Approve ${many(productsIn(some), "product")} into ${l.name}?`, items: some, left: waiting.length - some.length })}
                  />
                ) : null}
              </div>
              {rows.map((c) => (
                <Row
                  key={c.id} candidate={c} lists={lists} check={toCheck(c, lists)} mentions={mentions.get(c.sameAs) ?? 1}
                  outcome={outcomes[c.id]} error={errors[c.id]} busy={busy.has(c.id) || working} open={open === c.id}
                  edit={{ review: edits[c.id]?.review ?? c.passage ?? c.quote, list: edits[c.id]?.list ?? home.get(c.id) }}
                  toggle={() => setOpen(open === c.id ? undefined : c.id)}
                  change={(edit) => setEdits((e) => ({ ...e, [c.id]: { ...e[c.id], ...edit } }))}
                  approve={() => approveOne(c)} reject={() => rejectOne(c)} restore={() => restoreOne(c)}
                />
              ))}
            </section>
          );
        })
      )}

      {asking ? (
        <Modal
          title={asking.title} onClose={() => setAsking(undefined)}
          body={<BulkSummary items={asking.items} left={asking.left} />}
          actions={[
            { label: "Cancel", variant: "tertiary", onClick: () => setAsking(undefined) },
            { label: "Approve", variant: "primary", onClick: () => approveMany(asking.items) },
          ]}
        />
      ) : null}
    </div>
  );
}

/** What is about to be approved, in the words that matter: how many, what is among them, what stays. */
function BulkSummary({ items, left }: { items: QueuedCandidate[]; left: number }) {
  const sponsors = items.filter((c) => c.speaker === "sponsor_read").length;
  const ties = items.filter((c) => c.tie).length;
  const products = productsIn(items);
  const among = [sponsors ? many(sponsors, "sponsor read") : "", ties ? `${ties} the creator has a stake in` : ""].filter(Boolean).join(" and ");
  return (
    <p>
      They go onto {items[0].creator}&apos;s page, each into its list, and their pictures are fetched afterwards.
      {products < items.length ? ` ${items.length} mentions make ${many(products, "product")}: a product recommended twice cites both.` : ""}
      {among ? ` Among them: ${among}.` : ""}
      {left ? ` ${left} to check ${left === 1 ? "stays" : "stay"} here.` : ""}
      {" "}A product can be taken back from Published.
    </p>
  );
}

/** How the approving and the pictures are getting on. Stays in view while it runs. */
function Progress({ bulk, run }: { bulk?: { done: number; total: number; refused: number; running: boolean }; run: ReturnType<typeof usePictureRun>["run"] }) {
  if (!bulk && !run) return null;
  const parts: string[] = [];
  if (bulk) parts.push(bulk.running ? `Approving ${bulk.done} of ${bulk.total}.` : `Approved ${bulk.total - bulk.refused}${bulk.refused ? `. ${bulk.refused} could not be approved: the reason is on each` : ""}.`);
  if (run?.running) parts.push(`Fetching pictures: ${run.done} of ${run.total}. Keep this page open, or fetch the rest later from Published.`);
  else if (run) parts.push(run.missing.length ? `Pictures for ${run.found} of ${run.total}. Without: ${run.missing.slice(0, 5).join(", ")}${run.missing.length > 5 ? ` and ${run.missing.length - 5} more, listed on Published` : ""}.` : run.total === 1 ? "Its pictures are in." : `Pictures for all ${run.total}.`);
  const going = Boolean(bulk?.running || run?.running);
  return <div className="curation-progress"><Alert tone={going ? undefined : bulk?.refused || run?.missing.length ? "warning" : "success"} message={parts.join(" ")} /></div>;
}

function Row({ candidate: c, lists, check, mentions, outcome, error, busy, open, edit, toggle, change, approve, reject, restore }: {
  candidate: QueuedCandidate; lists: CurationList[]; check?: string; mentions: number; outcome?: Outcome; error?: string; busy: boolean; open: boolean; edit: { review: string; list?: string };
  toggle: () => void; change: (edit: Edit) => void; approve: () => void; reject: () => void; restore: () => void;
}) {
  if (outcome) {
    return (
      <div className="curation-settled body-sm" role="status">
        <Icon name={outcome === "rejected" ? "x" : "check"} size="sm" />
        <span className="curation-settled-text">{outcome === "rejected" ? "Rejected" : "Approved"} · {c.name}</span>
        {outcome === "rejected" ? <Button variant="link" size="sm" label="Undo" disabled={busy} onClick={restore} /> : null}
      </div>
    );
  }
  const passage = c.passage ?? c.quote;
  const deal = [c.codeTerms, c.code ? `code ${c.code}` : c.codeUrl ? "through a link" : ""].filter(Boolean).join(", ");
  return (
    <article className="curation-row" aria-busy={busy}>
      <div className="curation-row-top">
        <button type="button" className="curation-open" aria-expanded={open} onClick={toggle}>
          <span className="curation-name">{c.name}</span>
          <span className="caption curation-note">{[c.brand !== c.name ? c.brand : "", c.source.title, c.source.date].filter(Boolean).join(" · ")}</span>
          {open ? null : <span className="curation-says">{withoutEmphasis(withoutLinks(withoutLeadingName(passage, c.name, c.brand)))}</span>}
        </button>
        <div className="curation-quick">
          <button type="button" className="fv-icon-btn" aria-label={`Approve ${c.name}`} disabled={busy} onClick={approve}><Icon name="check" /></button>
          <button type="button" className="fv-icon-btn" aria-label={`Reject ${c.name}`} disabled={busy} onClick={reject}><Icon name="x" /></button>
        </div>
      </div>
      {check || c.tie || c.speaker === "sponsor_read" || mentions > 1 || c.onProfile ? (
        <div className="curation-facts caption">
          {check ? <span><Badge label="Check" tone="warning" /> {check}</span> : null}
          {c.tie ? <span><Badge label="Stake" tone="accent" /> {c.tie}</span> : null}
          {c.speaker === "sponsor_read" ? <span><Badge label="Sponsor" />{deal ? ` ${deal}` : ""}</span> : null}
          {c.onProfile ? <span>Already on the page: adds this source to it</span> : mentions > 1 ? <span>One of {mentions} mentions, one product</span> : null}
        </div>
      ) : null}
      {error ? <Alert tone="danger" message={error} /> : null}
      {open ? (
        <div className="curation-form">
          <div className="curation-facts caption">
            <Chip brand={c.brand} url={c.url} list={c.book ? "Books" : c.category} />
            {c.url ? <a href={c.url} target="_blank" rel="noopener">Product page</a> : <span>No product page: it will have no picture</span>}
            {c.speaker === "creator" && deal ? <span>Deal: {deal}</span> : null}
          </div>
          <SourceLine source={{ ...c.source, hint: c.hint }} />
          {/* The field starts as the whole passage; it can be shortened here. */}
          <TextArea id={`review-${c.id}`} label="Review" value={edit.review} rows={c.passage ? 8 : 5} maxLength={MAX_REVIEW} onChange={(review) => change({ review })} />
          {c.passage && edit.review.trim() !== c.passage.trim() ? <Passage text={c.passage} /> : null}
          <div className="curation-choose">
            <Select id={`list-${c.id}`} label="List" value={edit.list} onChange={(list) => change({ list })} options={lists.map((l) => ({ value: l.id, label: l.name }))} />
            <div className="curation-actions">
              <Button label={busy ? "Working" : "Approve"} disabled={busy} onClick={approve} />
              <Button variant="link" label="Reject" disabled={busy} onClick={reject} />
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}
