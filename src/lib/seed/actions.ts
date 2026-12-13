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
/** How many of a product page's pictures an approved product starts with: a store's gallery, not just its first shot. */
const PICTURES = 10;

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

  const pictures = await picturesFromPage(me, product, url);

  updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation");
  return { done: pictures ? `Approved, with ${pictures} ${pictures === 1 ? "picture" : "pictures"}.` : "Approved. No picture could be fetched from its page." };
}

type Admin = Awaited<ReturnType<typeof requireCreator>>;

/**
 * Read a product's page the way a creator's pasted link is read, copy its
 * first pictures and the brand's logo into storage, and give them to the
 * product (the logo only when asked: another site's logo is not the
 * product's brand). Answers how many pictures it now has from that page (0 when the
 * page could not be read or showed none; the product is then left as it was).
 */
async function picturesFromPage(me: Admin, product: string, url: string, withLogo = true, moreThan = 0): Promise<number> {
  if (!/^https?:\/\//.test(url)) return 0;
  const found = await scrapeProduct(url).catch(() => null);
  if (!found?.ok || Math.min(found.product.images.length, PICTURES) <= moreThan) return 0;
  const [stored, logo] = await Promise.all([
    Promise.all(found.product.images.slice(0, PICTURES).map((image) => storeImageFromUrl(me.db, me.uid, image))),
    withLogo && found.product.logo ? storeImageFromUrl(me.db, me.uid, found.product.logo) : null,
  ]);
  const kept = stored.filter((address): address is string => Boolean(address));
  if (!kept.length || kept.length <= moreThan) return 0;
  const saved = await me.db.rpc("seed_set_pictures", { product, pictures: kept, logo });
  return saved.error ? 0 : kept.length;
}

/**
 * Pictures for a product that is already on a curated profile: from its own
 * page, or from another page that shows it (a publisher's, a shop's) when its
 * own has none. The pictures it had are replaced only if new ones were found.
 */
export async function fetchPictures(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const product = form.get("product");
  const url = String(form.get("url") ?? "").trim();
  if (!isId(product)) return { error: "That product is no longer there." };
  if (!/^https?:\/\/\S+$/.test(url)) return { error: "Paste the address of a page that shows the product." };
  const pictures = await picturesFromPage(me, product, url, false);
  if (!pictures) return { error: "No pictures could be fetched from that page. Try another page that shows the product." };
  updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation/published");
  return { done: `${pictures} ${pictures === 1 ? "picture" : "pictures"} from that page.` };
}

/**
 * Every published product's pictures again, from its own page, read the way
 * pasted links are read now (the shop's gallery first, its sharing banner
 * only as a last resort, up to ten). A product's pictures are replaced only
 * when its page now gives more than it has, so nothing ends up with fewer.
 * Amazon pages mostly turn servers away, so a book or an Amazon product
 * usually stays as it is: "Fetch from another page" below it takes a shop's
 * or publisher's page instead.
 */
export async function refetchAllPictures(): Promise<CurationState> {
  const me = await requireCreator();
  const { data, error } = await me.db.rpc("seed_published");
  if (error) return { error: "We couldn't read the published products. Try again." };
  const ids = ((data ?? []) as { product_id: string }[]).map((r) => r.product_id);
  if (!ids.length) return { done: "Nothing to fetch." };
  const { data: rows } = await me.db.from("products").select("id, source_url, image_urls").in("id", ids);
  const all = (rows ?? []) as { id: string; source_url: string | null; image_urls: string[] | null }[];
  const todo = all.filter((r) => r.source_url && (r.image_urls?.length ?? 0) < PICTURES);
  let better = 0;
  // A few at a time: each reads a page and copies up to ten pictures.
  for (let i = 0; i < todo.length; i += 4) {
    const got = await Promise.all(todo.slice(i, i + 4).map((r) => picturesFromPage(me, r.id, r.source_url!, false, r.image_urls?.length ?? 0)));
    better += got.filter(Boolean).length;
  }
  if (better) updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation/published");
  const many = (n: number) => `${n} ${n === 1 ? "product" : "products"}`;
  const same = todo.length - better;
  return { done: `${better ? `${many(better)} got more pictures.` : "No product's page gave more pictures than it has."}${same ? ` ${many(same)} left as ${same === 1 ? "it was" : "they were"}; try another page below each one.` : ""}` };
}

/**
 * Store the brand's logo found on a page (its own site, or the product's page
 * when that is the brand's shop) and give it to a published product, keeping
 * its pictures. Answers whether a logo was stored.
 */
async function logoFromPage(me: Admin, product: string, url: string): Promise<boolean> {
  if (!/^https?:\/\/\S+$/.test(url)) return false;
  const found = await scrapeProduct(url).catch(() => null);
  if (!found?.ok || !found.product.logo) return false;
  const logo = await storeImageFromUrl(me.db, me.uid, found.product.logo);
  if (!logo) return false;
  // seed_set_pictures sets pictures and logo together: send the pictures it has now, unchanged.
  const { data } = await me.db.from("products").select("image_urls").eq("id", product).maybeSingle();
  const pictures = ((data?.image_urls ?? []) as string[]).slice(0, 20);
  const saved = await me.db.rpc("seed_set_pictures", { product, pictures, logo });
  return !saved.error;
}

/** One published product's brand logo, from a page the admin names. */
export async function fetchLogo(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const product = form.get("product");
  const url = String(form.get("url") ?? "").trim();
  if (!isId(product)) return { error: "That product is no longer there." };
  if (!/^https?:\/\/\S+$/.test(url)) return { error: "Paste the address of the brand's own site." };
  if (!(await logoFromPage(me, product, url))) return { error: "No logo could be found on that page. Try the brand's home page." };
  updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation/published");
  return { done: "Logo saved." };
}

/** Marketplaces: their pages show the shop's logo, never the brand's. */
const MARKETPLACE = /(^|\.)(amazon\.[a-z.]+|a\.co|amzn\.to|ebay\.[a-z.]+|etsy\.com|aliexpress\.com|tokopedia\.com|shopee\.[a-z.]+|lazada\.[a-z.]+|walmart\.com|target\.com|bestbuy\.com)$/i;

/**
 * Every published product without a logo, at once, from its own page where
 * that page is the brand's (not a marketplace's). Books are left out: their
 * "brand" is the author. The rest need the brand's site named one by one.
 */
export async function fillLogos(): Promise<CurationState> {
  const me = await requireCreator();
  const { data, error } = await me.db.rpc("seed_published");
  if (error) return { error: "We couldn't read the published products. Try again." };
  const ids = ((data ?? []) as { product_id: string; list_name: string }[]).filter((r) => !/^books?$/i.test(r.list_name.trim())).map((r) => r.product_id);
  if (!ids.length) return { done: "Nothing to fill." };
  const { data: rows } = await me.db.from("products").select("id, source_url, brand_logo_url").in("id", ids);
  const missing = ((rows ?? []) as { id: string; source_url: string | null; brand_logo_url: string | null }[]).filter((r) => !r.brand_logo_url);
  const own = missing.filter((r) => {
    try { return r.source_url && !MARKETPLACE.test(new URL(r.source_url).hostname); } catch { return false; }
  });
  let filled = 0;
  for (const r of own) if (await logoFromPage(me, r.id, r.source_url!)) filled += 1;
  if (filled) updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation/published");
  const left = missing.length - filled;
  const many = (n: number) => `${n} ${n === 1 ? "logo" : "logos"}`;
  return { done: `${filled ? `Filled ${many(filled)}.` : "No logo found on the shops' own pages."}${left ? ` ${left} still need the brand's site, below each product.` : ""}` };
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

/**
 * The per-profile setting: reviews show the whole passage. Called straight
 * from the switch (a Server Action is an ordinary async function to the client).
 */
export async function setWholePassage(profile: string, whole: boolean): Promise<CurationState> {
  const me = await requireCreator();
  if (!isId(profile)) return { error: "That profile is no longer there." };
  const { error } = await me.db.rpc("seed_set_whole_passage", { profile, whole });
  if (error) return { error: "We couldn't save that. Try again." };
  revalidatePath("/admin/curation");
  revalidatePath("/admin/curation/published");
  return { done: whole ? "New approvals publish the whole passage." : "New approvals publish the short quote." };
}

/**
 * Every published review at once: the whole passage it was taken from, or
 * back to the short quote. The database does the copying, from what it
 * already holds; a review with nothing to switch to is left alone.
 */
export async function applyPassages(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const whole = form.get("show") !== "short";
  const { data, error } = await me.db.rpc("seed_use_passages", { whole });
  if (error) return { error: "We couldn't change the reviews. Try again." };
  const { changed = 0, skipped = 0 } = ((data ?? []) as { changed: number; skipped: number }[])[0] ?? {};
  updateTag(PUBLIC_DATA);
  revalidatePath("/admin/curation/published");
  const what = whole ? "the whole passage" : "the short quote";
  const count = (n: number) => `${n} ${n === 1 ? "review" : "reviews"}`;
  if (!changed) return { done: skipped ? `Nothing changed. ${count(skipped)} had nothing to switch to.` : `Every review already shows ${what}.` };
  return { done: `${count(changed)} now ${changed === 1 ? "shows" : "show"} ${what}.${skipped ? ` ${count(skipped)} left as ${skipped === 1 ? "it was" : "they were"}.` : ""}` };
}

/** One issue as the newsletter reader hands it over (src/lib/seed/newsletter.ts). */
export interface IssueUpload { name: string; externalId: string; published: string; sections: { heading: string; body: string; product: boolean }[] }
/** What became of one issue: stored (with how many sections, and how many products got their whole section), or why not. */
export interface IssueAnswer { externalId: string; stored: boolean; sections?: number; passages?: number; reason?: string }

/** The most text one issue may carry; a newsletter is a few thousand characters. */
const MAX_ISSUE = 400_000;

/**
 * Store a few issues of an uploaded newsletter export. The browser reads the
 * file and sends its issues here a handful at a time, so no request is large
 * and the screen can count along. The database decides the rest: who may
 * (an admin), and that nothing already quoted from an issue is lost.
 */
export async function importIssues(profile: string, issues: IssueUpload[]): Promise<IssueAnswer[]> {
  const me = await requireCreator();
  if (!isId(profile) || !Array.isArray(issues) || issues.length > 25) return [];
  const answers: IssueAnswer[] = [];
  for (const issue of issues) {
    const externalId = String(issue?.externalId ?? "");
    const sections = Array.isArray(issue?.sections)
      ? issue.sections.filter((s) => typeof s?.heading === "string" && typeof s?.body === "string").map((s) => ({ heading: s.heading.slice(0, 300), body: s.body, product: s.product === true }))
      : [];
    const size = sections.reduce((sum, s) => sum + s.heading.length + s.body.length, 0);
    if (!/^[a-z0-9-]{3,80}$/.test(externalId) || !sections.length || sections.length > 200 || size > MAX_ISSUE || Number.isNaN(Date.parse(issue.published))) {
      answers.push({ externalId, stored: false, reason: "the issue could not be read" });
      continue;
    }
    const { data, error } = await me.db.rpc("seed_import_source", {
      profile, source_kind: "newsletter", source_title: String(issue.name ?? "").slice(0, 200), external: externalId, published: issue.published, sections,
    });
    const answer = (data ?? {}) as { stored?: boolean; sections?: number; passages?: number; reason?: string };
    answers.push(error
      ? { externalId, stored: false, reason: /not allowed/.test(error.message) ? "not allowed" : "it could not be saved" }
      : { externalId, stored: answer.stored === true, sections: answer.sections, passages: answer.passages, reason: answer.reason });
  }
  return answers;
}

/** After an upload: the curation screens read the new passages on their next visit. */
export async function finishImport(): Promise<void> {
  await requireCreator();
  revalidatePath("/admin/curation");
  revalidatePath("/admin/curation/published");
  revalidatePath("/admin/curation/sources");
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
