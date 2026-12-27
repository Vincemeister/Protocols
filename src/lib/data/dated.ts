// When a product counts as recommended (Vini, 13 Dec 2026: "can we set the date
// of the listing to the date of the source?").
//
// A creator's own review is dated by when they published it here. A curated
// review quotes something the creator said elsewhere, so its date is its
// source's: the newsletter issue or episode it comes from. That date orders
// the profile's products, the feed and a curated page's lists, and is the one
// shown on the product page. Pure, so it can be tested without the data loader.

export interface DatedReview {
  published_at: string | null; updated_at: string;
  is_verbatim?: boolean | null; source_published_at?: string | null;
}

/** True when the review's date is its source's, not its publication here. */
export const fromSource = (r: DatedReview) => Boolean(r.is_verbatim && r.source_published_at);

/** The date a review counts from. Only call for a published review. */
export const datedAt = (r: DatedReview) => (fromSource(r) ? r.source_published_at! : r.published_at!);

/**
 * Whether to say "edited": the creator changed their own review more than a
 * day after publishing it. Never for a quoted review, whose words are its
 * source's whenever our copy of them was last stored.
 */
export const wasEdited = (r: DatedReview) =>
  !fromSource(r) && new Date(r.updated_at).getTime() - new Date(r.published_at!).getTime() > 86_400_000;

/** The latest of some moments. Compared as moments: the database does not write them all with the same digits. */
export const latest = (first: string, ...rest: string[]) => rest.reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a), first);

/** When a published review last changed here, whatever its source's date. */
export const touchedAt = (r: DatedReview) => latest(r.published_at!, r.updated_at);

/**
 * When a list was last edited (Vince, 27 Dec 2026): its own words saved, a
 * product published in it, or a review in it changed. The list's own
 * `updated_at` alone knows only the first. Pictures fetched again do not count.
 */
export const listEditedAt = (list: { updated_at: string }, products: { touchedAt: string }[]) =>
  latest(list.updated_at, ...products.map((p) => p.touchedAt));

/**
 * The products of one list in the order they are shown. On a curated page
 * nobody arranged them: they were stored in the order they were approved in,
 * so the latest recommendation comes first (Vince, 26 Dec 2026). Everywhere
 * else the order is the creator's own (C8, reorder).
 */
export function inListOrder<P extends { position: number }>(products: P[], owner: { curation_status?: string | null }, reviewOf: (p: P) => DatedReview): P[] {
  const byPosition = (a: P, b: P) => a.position - b.position;
  if (owner.curation_status !== "curated") return [...products].sort(byPosition);
  // An unpublished review without a source date has no date at all: it goes last.
  const at = (p: P) => datedAt(reviewOf(p)) ?? "";
  return [...products].sort((a, b) => at(b).localeCompare(at(a)) || byPosition(a, b));
}
