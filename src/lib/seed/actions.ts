"use server";

import { revalidatePath } from "next/cache";
import { shareLogoFromPage } from "@/lib/brands/store";
import { MAX_REVIEW } from "@/lib/creator/limits";
import { ownFolder, ownImagePaths } from "@/lib/creator/pictures";
import { requireCreator } from "@/lib/creator/session";
import { ownersOfBrand, ownersOfProducts } from "@/lib/data/owners";
import { refreshCreators, refreshEverything } from "@/lib/data/refresh";
import { normaliseUrl } from "@/lib/scrape/extract";
import { PAGE_TROUBLE } from "@/lib/seed/picture-answer";
import { picturesFromPage, readProduct } from "@/lib/seed/pictures";

// Approving and rejecting in the curation queue. The database decides who may
// (seed_approve and friends answer "not allowed" to anyone but an admin), so
// these actions need no check of their own beyond being signed in.

export type CurationState = { error?: string; done?: string } | null;

const isId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value);
/** The curation screens read afresh. The public pages are refreshed beside it: one creator's after a save, all of them after a takedown (refresh.ts). */
const refreshScreens = () => revalidatePath("/admin/curation", "layout");

/** One candidate to approve: into which list, and the review if it was changed on the screen. */
export interface ApproveItem { candidate: string; list: string; review?: string }
/** What became of it: the product it made or joined, or why it was refused. */
export interface ApproveAnswer { candidate: string; product?: string; error?: string }

/**
 * Approve candidates, up to fifty at a time (the screen sends more in turns).
 * Each stands alone: one the database refuses does not hold up the rest.
 * Pictures are not fetched here, because reading a shop's page takes seconds
 * and a whole creator would take many minutes: the screen asks for them
 * afterwards, product by product (/api/curation/pictures).
 */
export async function approveCandidates(items: ApproveItem[]): Promise<ApproveAnswer[]> {
  const me = await requireCreator();
  const all = (Array.isArray(items) ? items : []).slice(0, 50).filter((i) => isId(i?.candidate));
  const refused: ApproveAnswer[] = [];
  const good = all.filter((i) => {
    const error = !isId(i.list) ? "Choose a list first." : (i.review?.length ?? 0) > MAX_REVIEW ? `Trim the review to ${MAX_REVIEW} characters.` : undefined;
    if (error) refused.push({ candidate: i.candidate, error });
    return !error;
  });
  if (!good.length) return refused;
  const { data, error } = await me.db.rpc("seed_approve_many", { items: good.map((i) => ({ candidate: i.candidate, list: i.list, review: i.review?.trim() || null })) });
  if (error) return [...refused, ...good.map((i) => ({ candidate: i.candidate, error: explain(error.message) ?? "We couldn't approve it. Try again." }))];
  const answers = (data ?? []) as { candidate: string; product: string | null; problem: string | null }[];
  refreshCreators(await ownersOfProducts(me.db, answers.flatMap((a) => a.product ?? [])));
  refreshScreens();
  return [...refused, ...answers
    .map((r) => ({ candidate: r.candidate, product: r.product ?? undefined, error: r.product ? undefined : explain(r.problem ?? undefined) ?? "We couldn't approve it. Try again." }))];
}

/** After a run of picture fetching: the pages that show these products, and the curation screens, read afresh. */
export async function finishPictures(products: string[]): Promise<void> {
  const me = await requireCreator();
  refreshCreators(await ownersOfProducts(me.db, (Array.isArray(products) ? products : []).filter(isId)));
  refreshScreens();
}

/**
 * Pictures for a product that is already on a curated profile: from its own
 * page, or from another page that shows it (a publisher's, a shop's) when its
 * own has none. The pictures it had are replaced only if new ones were found.
 */
export async function fetchPictures(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const product = form.get("product");
  const url = normaliseUrl(String(form.get("url") ?? "")); // "momentous.com" will do
  if (!isId(product)) return { error: "That product is no longer there." };
  if (!url) return { error: "Paste the address of a page that shows the product." };
  const name = String(form.get("name") ?? "").slice(0, 200) || undefined;
  const { found: pictures, why = "none" } = await picturesFromPage(me, product, url, { logo: false, name });
  if (!pictures) return { error: PAGE_TROUBLE[why] };
  refreshCreators(await ownersOfProducts(me.db, [product]));
  refreshScreens();
  return { done: `${pictures} ${pictures === 1 ? "picture" : "pictures"} from that page.` };
}

/**
 * A published product's pictures in a new order, as dragged on Published:
 * the first is the one cards, feeds and list covers show (for a shop whose
 * first picture is a lifestyle shot rather than the product). Only the order
 * changes: the same pictures must come back, and the logo is left as it is.
 * Called straight from the screen when a picture is let go.
 */
export async function setPictureOrder(product: string, order: string[]): Promise<CurationState> {
  const me = await requireCreator();
  if (!isId(product)) return { error: "That product is no longer there." };
  const pictures = (await readProduct(me.db, product))?.images ?? [];
  const same = order.length === pictures.length && order.every((p) => pictures.includes(p));
  if (!same) return { error: "The pictures changed meanwhile. Reload the page." };
  const { error } = await me.db.rpc("seed_set_pictures", { product, pictures: order, logo: null });
  if (error) return { error: "We couldn't save the order. Try again." };
  refreshCreators(await ownersOfProducts(me.db, [product]));
  return { done: "Order saved." };
}

/** The logo of a published product's brand, from a page the admin names. It is the brand's, so all of its products show it. */
export async function fetchLogo(_: CurationState, form: FormData): Promise<CurationState> {
  const me = await requireCreator();
  const product = form.get("product");
  const url = normaliseUrl(String(form.get("url") ?? "")); // "momentous.com" will do
  if (!isId(product)) return { error: "That product is no longer there." };
  if (!url) return { error: "Paste the address of the brand's own site." };
  const { data: brand } = await me.db.rpc("seed_brand_of", { product });
  if (!brand?.id) return { error: "This product has no brand to give a logo to." };
  if (!(await shareLogoFromPage(me.db, brand.id, url))) return { error: "No logo could be found on that page. Try the brand's home page." };
  refreshCreators(await ownersOfBrand(me.db, brand.id));
  refreshScreens();
  return { done: `Logo saved for every ${brand.name} product.` };
}

/** The database's refusals, in the screen's words. */
function explain(message?: string) {
  if (!message) return undefined;
  if (/word for word/.test(message)) return "The review must be the source's own words, in order. Copy from the passage below.";
  if (/asked for this product/.test(message)) return "The creator asked for this product to be taken down. See Requests.";
  if (/asked for this page/.test(message)) return "The creator asked for this page to be taken down. See Requests.";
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
  refreshCreators(await ownersOfProducts(me.db, [product]));
  refreshScreens();
  return { done: "Saved." };
}

/** One issue as the newsletter reader hands it over (src/lib/seed/newsletter.ts). */
export interface IssueUpload { name: string; externalId: string; published: string; sections: { heading: string; body: string; product: boolean }[] }
/** What became of one issue: stored (with how many sections, and how many products got their whole section), or why not. */
export interface IssueAnswer { externalId: string; stored: boolean; sections?: number; passages?: number; reviews?: number; reason?: string }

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
    const answer = (data ?? {}) as { stored?: boolean; sections?: number; passages?: number; reviews?: number; reason?: string };
    answers.push(error
      ? { externalId, stored: false, reason: /not allowed/.test(error.message) ? "not allowed" : "it could not be saved" }
      : { externalId, stored: answer.stored === true, sections: answer.sections, passages: answer.passages, reviews: answer.reviews, reason: answer.reason });
  }
  return answers;
}

/** After an upload: this creator's published reviews may have changed, so their pages and the curation screens read afresh. */
export async function finishImport(profile: string): Promise<void> {
  await requireCreator();
  refreshCreators(isId(profile) ? [profile] : null);
  refreshScreens();
}

/** Drop a candidate. It can be taken back with restoreCandidate. */
export async function rejectCandidate(candidate: string): Promise<CurationState> {
  const me = await requireCreator();
  if (!isId(candidate)) return { error: "That candidate is no longer in the queue." };
  const { error } = await me.db.rpc("seed_reject", { candidate, note: null });
  if (error) return { error: error.message };
  revalidatePath("/admin/curation", "layout");
  return { done: "Rejected." };
}

/** Undo a rejection: it waits again. */
export async function restoreCandidate(candidate: string): Promise<CurationState> {
  const me = await requireCreator();
  if (!isId(candidate)) return { error: "That candidate is no longer there." };
  const { error } = await me.db.rpc("seed_restore", { candidate });
  if (error) return { error: "We couldn't undo it. Try again." };
  revalidatePath("/admin/curation", "layout");
  return { done: "Waiting again." };
}

/** A published product into another of its creator's lists, at the end of it. Its old address leads to the new one. */
export async function moveProduct(product: string, list: string): Promise<CurationState> {
  const me = await requireCreator();
  if (!isId(product) || !isId(list)) return { error: "Choose a list first." };
  const { error } = await me.db.rpc("seed_move", { product, target_list: list });
  if (error) return { error: "We couldn't move it. Try again." };
  refreshCreators(await ownersOfProducts(me.db, [product]));
  refreshScreens();
  return { done: "Moved." };
}

/** A published product off its page and back to Waiting, with its stored pictures removed (approving it again fetches them afresh). */
export async function takeBack(product: string): Promise<CurationState> {
  const me = await requireCreator();
  if (!isId(product)) return { error: "That product is no longer there." };
  const { data, error } = await me.db.rpc("seed_take_back", { product });
  if (error) return { error: "We couldn't take it back. Try again." };
  // Files are stored once per product, in the folder of the admin who fetched them; another admin's cannot be removed here.
  const paths = ownImagePaths((data ?? []) as string[], ownFolder(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "", me.uid), me.uid);
  if (paths.length) await me.db.storage.from("images").remove(paths).catch(() => undefined);
  refreshEverything();
  refreshScreens();
  return { done: "Back in Waiting." };
}

/** Show a curated page to everyone, or hide it again. */
export async function setPagePublic(username: string, shown: boolean): Promise<CurationState> {
  const me = await requireCreator();
  const { error } = await me.db.rpc("seed_set_public", { who: String(username), shown: shown === true });
  if (error) return { error: /asked for/.test(error.message) ? explain(error.message) : "We couldn't change it. Try again." };
  refreshEverything();
  refreshScreens();
  return { done: shown ? "Shown." : "Hidden." };
}
