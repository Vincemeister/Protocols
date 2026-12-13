// When a product counts as recommended (Vini, 13 Dec 2026: "can we set the date
// of the listing to the date of the source?").
//
// A creator's own review is dated by when they published it here. A curated
// review quotes something the creator said elsewhere, so its date is its
// source's: the newsletter issue or episode it comes from. That date orders
// the profile's products and the feed, and is the one shown on the product
// page. Pure, so it can be tested without the data loader.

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
