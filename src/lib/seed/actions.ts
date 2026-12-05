"use server";

import { revalidatePath, updateTag } from "next/cache";
import { storeImageFromUrl } from "@/lib/creator/images";
import { MAX_REVIEW } from "@/lib/creator/limits";
import { requireCreator } from "@/lib/creator/session";
import { PUBLIC_DATA } from "@/lib/data/dataset";
import { scrapeProduct } from "@/lib/scrape";

// Approving and rejecting in the curation queue. The database decides who may
// (seed_approve and friends answer "not allowed" to anyone but an admin), so
// these actions need no check of their own beyond being signed in.

export type CurationState = { error?: string; done?: string } | null;

const isId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
/** How many of a product page's pictures an approved product starts with. */
const PICTURES = 6;

/**
 * Approve one candidate into the chosen list, then give the new product its
 * pictures: the product's own page is read the way a creator's pasted link is,
 * and its first pictures and the brand's logo are copied into storage. If the
 * page cannot be read the product is still approved, just without a picture.
 */
export async function approveCandidate(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const candidate = form.get("candidate"), list = form.get("list");
  const url = String(form.get("url") ?? "");
  if (!isId(candidate) || !isId(list)) return { error: "Choose a list first." };

  // The review as edited on the screen. The database takes it only if every word is in the source.
  const review = String(form.get("review") ?? "").trim();
  if (review.length > MAX_REVIEW) return { error: `Trim the review to ${MAX_REVIEW} characters.` };

  const { data: product, error } = await me.db.rpc("seed_approve", { candidate, target_list: list, review: review || null });
  if (error || !isId(product)) return { error: explain(error?.message) ?? "We couldn't approve it. Try again." };

  let pictures = 0;
  if (/^https?:\/\//.test(url)) {
    const found = await scrapeProduct(url).catch(() => null);
    if (found?.ok) {
      const [stored, logo] = await Promise.all([
        Promise.all(found.product.images.slice(0, PICTURES).map((image) => storeImageFromUrl(me.db, me.uid, image))),
        found.product.logo ? storeImageFromUrl(me.db, me.uid, found.product.logo) : null,
      ]);
      const kept = stored.filter((address): address is string => Boolean(address));
      if (kept.length || logo) {
        const saved = await me.db.rpc("seed_set_pictures", { product, pictures: kept, logo });
        if (!saved.error) pictures = kept.length;
      }
    }
  }

  updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation");
  return { done: pictures ? `Approved, with ${pictures} ${pictures === 1 ? "picture" : "pictures"}.` : "Approved. No picture could be fetched from its page." };
}

/** The database's refusals, in the screen's words. */
function explain(message?: string) {
  if (!message) return undefined;
  if (/word for word/.test(message)) return "The review must be the source's own words, in order. Copy from the passage below.";
  if (/longer than/.test(message)) return `Trim the review to ${MAX_REVIEW} characters.`;
  return message;
}

/** Change the review of a product the pipeline has already published. */
export async function saveReview(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const product = form.get("product");
  const review = String(form.get("review") ?? "").trim();
  if (!isId(product)) return { error: "That product is no longer there." };
  if (!review) return { error: "A review needs some text." };
  if (review.length > MAX_REVIEW) return { error: `Trim the review to ${MAX_REVIEW} characters.` };
  const { error } = await me.db.rpc("seed_set_review", { product, review });
  if (error) return { error: explain(error.message) };
  updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation/published");
  return { done: "Saved." };
}

export async function rejectCandidate(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const candidate = form.get("candidate");
  if (!isId(candidate)) return { error: "That candidate is no longer in the queue." };
  const { error } = await me.db.rpc("seed_reject", { candidate, note: null });
  if (error) return { error: error.message };
  revalidatePath("/admin/curation");
  return { done: "Rejected." };
}
