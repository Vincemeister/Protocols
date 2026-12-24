import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ago, dayMonth, exactDate, shortDate } from "@/lib/format";
import { datedAt, fromSource, wasEdited } from "./dated";
import type { BrandBadge } from "@/components/ui/BrandChip";
import { fullest } from "./full";
import { isBookList, shopMarkOf, type ShopMark } from "@/lib/shop-mark";
import { PUBLIC_DATA, loadDataset, type Dataset, type ListRow, type ProductRow, type ProfileRow } from "./dataset";

// What the public pages show, shaped for the screens. Each function is cached
// ('use cache'), so a page view costs no database round trip; relative dates
// ("updated last week") are worked out here, inside the cache, because a
// cached page may not read the clock itself.

export interface PublicProfile {
  id: string; username: string; name: string; avatar?: string; bio?: string; about?: string;
  links: { kind: string; url: string }[];
  followers: number; following: number;
  /** Set on a profile the seed pipeline built and its creator has not claimed: the sentence that says so. */
  curated?: string;
}
/** Where a quoted review comes from: "From 5-Bullet Friday, 17 Oct 2026 · bullet 3". */
export interface ReviewSource {
  title: string; url?: string; date?: string; hint?: string;
  /** Other issues or episodes that recommend the same product, newest first: "also 18 Sep 2020". */
  also?: { title?: string; url?: string; date: string }[];
}
export interface PublicCode {
  code: string; label: string;
  /** A sponsor's code, disclosed as such. */
  sponsor?: boolean;
  /** For codes found in a creator's sources: "Last seen 17 Oct", or "Not seen since 12 Sep" once it is stale. */
  seen?: string;
  /** Not mentioned for six weeks: still on the product page, muted, and off the Codes tab. */
  stale?: boolean;
}
export interface PublicList {
  id: string; slug: string; name: string; intro?: string; numbered: boolean;
  /** A cover set by hand (curated and demo lists only; creators no longer choose one). */
  cover?: string;
  /** The list's product pictures, in order: what its cover is made of. */
  pictures: string[];
  productCount: number; updated: string; updatedExact: string; href: string;
  /** The same moment as a plain date, for the sitemap and search engines. */
  updatedAt: string;
}
export interface PublicProduct {
  id: string; slug: string; name: string; brand?: string; brandLogo?: string; url?: string; domain?: string;
  /** How the brand's badge looks, set once per brand. */
  brandBadge?: BrandBadge;
  /** A book without a logo: the mark of the shop its link leads to (shop-mark.ts). */
  brandMark?: ShopMark;
  /** A book with neither a logo nor a shop's mark: its "brand" is the author, who is never shown in the chip. */
  brandHidden?: boolean;
  /** The cover picture (the first), for cards and list covers; and all of them, in order, for the product page. */
  image?: string; images: string[];
  review: string; source?: ReviewSource; code?: PublicCode; likes: number;
  added: string; addedExact: string; edited?: string;
  /** The same moment as a plain date, for the sitemap and search engines. */
  datedAt: string;
  /** The date is the source's (a curated review), not when it was added here. */
  addedFromSource?: boolean;
  list: { name: string; slug: string; href: string }; position: number; href: string;
  /** Who recommends it: needed wherever products of several creators are shown together (feed, saved, search). */
  creator: { id: string; username: string; name: string; avatar?: string };
}

export function index(ds: Dataset) {
  const reviewOf = new Map(ds.reviews.filter((r) => r.published_at).map((r) => [r.product_id, r]));
  // Expired and retired codes are not shown anywhere; a stale one is shown on its product only.
  const codeOf = new Map(ds.referral_codes.filter((c) => c.status === "active" || c.status === "stale").map((c) => [c.product_id, c]));
  const likesOf = new Map(ds.like_counts.map((l) => [l.product_id, l.likes]));
  const followsOf = new Map(ds.follow_counts.map((f) => [f.profile_id, f]));
  return { reviewOf, codeOf, likesOf, followsOf };
}

export function toProfile(p: ProfileRow, ix: ReturnType<typeof index>): PublicProfile {
  const f = ix.followsOf.get(p.id);
  return {
    id: p.id, username: p.username, name: p.display_name, avatar: p.avatar_url ?? undefined, bio: p.bio ?? undefined,
    about: p.about ?? undefined, links: p.links ?? [], followers: f?.followers ?? 0, following: f?.following ?? 0,
    curated: p.curation_status === "curated" ? p.curated_note ?? undefined : undefined,
  };
}

/** `products`: the list's public products in order; their pictures make its cover (see CoverMosaic). */
function toList(l: ListRow, owner: ProfileRow, productCount: number, now: Date, products: PublicProduct[] = []): PublicList {
  return {
    id: l.id, slug: l.slug, name: l.name, intro: l.intro ?? undefined, cover: l.cover_url ?? undefined, numbered: l.numbered,
    pictures: products.flatMap((p) => (p.image ? [p.image] : [])).slice(0, 9),
    productCount, updated: ago(l.updated_at, now), updatedExact: exactDate(l.updated_at), href: `/${owner.username}/${l.slug}`,
    updatedAt: l.updated_at,
  };
}

function toProduct(pr: ProductRow, list: ListRow, owner: ProfileRow, position: number, ix: ReturnType<typeof index>, now: Date): PublicProduct {
  const review = ix.reviewOf.get(pr.id)!;
  const code = ix.codeOf.get(pr.id);
  const listHref = `/${owner.username}/${list.slug}`;
  // For the badge a book is a book, also in a list called "Fiction".
  const shelf = pr.brand_is_author ? "Books" : list.name;
  // "edited <when>" only when a creator changed their own review after publishing it; a quoted review is dated by its source (dated.ts).
  const edited = wasEdited(review);
  return {
    id: pr.id, slug: pr.slug, name: pr.name, brand: pr.brand ?? undefined, brandLogo: pr.brand_logo_url ?? undefined, image: pr.image_url ?? undefined,
    brandBadge: pr.brand_badge,
    brandMark: pr.brand_logo_url ? undefined : shopMarkOf(pr.source_url, shelf),
    brandHidden: !pr.brand_logo_url && isBookList(shelf) && !shopMarkOf(pr.source_url, shelf),
    images: pr.image_urls?.length ? pr.image_urls : pr.image_url ? [pr.image_url] : [],
    url: code?.link ?? pr.source_url ?? undefined, domain: pr.source_domain ?? undefined, review: review.body_text,
    source: review.is_verbatim && review.source_title
      ? { title: review.source_title, url: review.source_url ?? undefined, date: review.source_published_at ? shortDate(review.source_published_at) : undefined, hint: review.quote_start_hint ?? undefined,
          also: (review.also_sources ?? []).filter((m) => m.published_at).map((m) => ({ title: m.title ?? undefined, url: m.url ?? undefined, date: shortDate(m.published_at!) })) }
      : undefined,
    code: code?.code
      ? {
          code: code.code, label: code.benefit_text ? `${code.benefit_text} with` : "Code",
          sponsor: code.kind === "sponsor" || undefined, stale: code.status === "stale" || undefined,
          // We never claim a found code works; we say when it was last seen.
          seen: code.last_seen_at ? `${code.status === "stale" ? "Not seen since" : "Last seen"} ${dayMonth(code.last_seen_at, now)}` : undefined,
        }
      : undefined,
    likes: ix.likesOf.get(pr.id) ?? 0,
    added: ago(datedAt(review), now), addedExact: exactDate(datedAt(review)), addedFromSource: fromSource(review) || undefined, datedAt: datedAt(review),
    edited: edited ? ago(review.updated_at, now) : undefined,
    list: { name: list.name, slug: list.slug, href: listHref }, position, href: `${listHref}/${pr.slug}`,
    creator: { id: owner.id, username: owner.username, name: owner.display_name, avatar: owner.avatar_url ?? undefined },
  };
}

/** The reviewed products of one list, in the creator's order. */
function productsOf(ds: Dataset, list: ListRow, owner: ProfileRow, ix: ReturnType<typeof index>, now: Date) {
  return ds.products
    .filter((p) => p.list_id === list.id && ix.reviewOf.has(p.id))
    .sort((a, b) => a.position - b.position)
    .map((p, i) => toProduct(p, list, owner, i + 1, ix, now));
}

const listsOf = (ds: Dataset, owner: ProfileRow) =>
  ds.lists.filter((l) => l.owner_id === owner.id && l.is_public).sort((a, b) => a.position - b.position);

const findProfile = (ds: Dataset, username: string) =>
  ds.profiles.find((p) => p.username.toLowerCase() === decodeURIComponent(username).toLowerCase());

/** A1: a creator's profile with their lists and every reviewed product, newest first. */
export async function getProfilePage(username: string) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const owner = findProfile(ds, username);
  if (!owner) return null;
  const ix = index(ds);
  const now = new Date();
  const lists = listsOf(ds, owner);
  const byList = lists.map((l) => ({ list: l, products: productsOf(ds, l, owner, ix, now) }));
  const products = byList.flatMap((x) => x.products.map((p) => ({ p, at: datedAt(ix.reviewOf.get(p.id)!) })))
    .sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.p);
  return {
    profile: toProfile(owner, ix),
    lists: byList.map((x) => toList(x.list, owner, x.products.length, now, x.products)),
    products,
    // The Codes tab is the Products tab filtered to items with a code; it exists only when there is one.
    codes: products.filter((p) => p.code && !p.code.stale),
  };
}

/** A2: one list as a reading experience. */
export async function getListPage(username: string, listSlug: string) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const owner = findProfile(ds, username);
  const list = owner && listsOf(ds, owner).find((l) => l.slug === listSlug);
  if (!owner || !list) return null;
  const ix = index(ds);
  const now = new Date();
  const products = productsOf(ds, list, owner, ix, now);
  return { profile: toProfile(owner, ix), list: toList(list, owner, products.length, now, products), products };
}

/** A3: one product with the full review. */
export async function getProductPage(username: string, listSlug: string, productSlug: string) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const page = await getListPage(username, listSlug);
  const product = page?.products.find((p) => p.slug === productSlug);
  if (!page || !product) return null;
  return { profile: page.profile, list: page.list, product, total: page.products.length };
}

/**
 * Where a product went that is no longer in the list its address names (a
 * curated product moved to a better list): shared links must keep working.
 * Only when exactly one public product of the profile has that last part.
 */
export async function getMovedProduct(username: string, productSlug: string) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const owner = ds.profiles.find((p) => p.username === username && p.is_public);
  if (!owner) return null;
  const reviewed = new Set(ds.reviews.map((r) => r.product_id));
  const lists = new Map(listsOf(ds, owner).map((l) => [l.id, l.slug]));
  const found = ds.products.filter((p) => p.owner_id === owner.id && p.slug === productSlug && lists.has(p.list_id) && reviewed.has(p.id));
  return found.length === 1 ? `/${owner.username}/${lists.get(found[0].list_id)}/${productSlug}` : null;
}

/** The suggestions rail: the fullest creators other than the one being viewed, and the fullest list of each. */
export async function getSuggestions(exceptUsername?: string) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const ix = index(ds);
  const now = new Date();
  const others = fullestCreators(ds, ix).filter((c) => c.owner.username !== exceptUsername);
  const lists = others.slice(0, 2).map(({ owner }) => {
    const [top] = listsOf(ds, owner)
      .map((l) => ({ l, products: productsOf(ds, l, owner, ix, now) }))
      .sort((a, b) => b.products.length - a.products.length);
    return { list: toList(top.l, owner, top.products.length, now, top.products), creator: toProfile(owner, ix) };
  });
  return { lists, people: others.slice(0, 3).map((c) => toProfile(c.owner, ix)) };
}

/** Creators with a full page (full.ts), the fullest first, by the products a visitor can see. */
function fullestCreators(ds: Dataset, ix: ReturnType<typeof index>) {
  const listed = new Set(ds.lists.filter((l) => l.is_public).map((l) => l.id));
  const count = new Map<string, number>();
  for (const p of ds.products) if (listed.has(p.list_id) && ix.reviewOf.has(p.id)) count.set(p.owner_id, (count.get(p.owner_id) ?? 0) + 1);
  return fullest(ds.profiles.filter((p) => p.is_public).map((owner) => ({ owner, products: count.get(owner.id) ?? 0 })));
}

/** The creators to put in front of someone: "Creators to follow", and the page the landing page shows as an example. */
export async function getFullCreators() {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const ix = index(ds);
  return fullestCreators(ds, ix).map((c) => toProfile(c.owner, ix));
}

/** Every public creator (the addresses to prebuild, the sitemap); to suggest creators, use getFullCreators. */
export async function getCreators() {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const ix = index(ds);
  return ds.profiles.filter((p) => p.is_public).map((p) => toProfile(p, ix));
}

// ---------------------------------------------------------------------------
// Phase 4: views that mix several creators. Arguments are plain sorted arrays
// so the same question is answered from the cache.
// ---------------------------------------------------------------------------

/** Every public product with its publication time, newest first. */
export function allProducts(ds: Dataset, ix: ReturnType<typeof index>, now: Date) {
  return ds.profiles.filter((o) => o.is_public).flatMap((owner) =>
    listsOf(ds, owner).flatMap((l) => productsOf(ds, l, owner, ix, now).map((p) => ({ p, at: datedAt(ix.reviewOf.get(p.id)!) }))),
  ).sort((a, b) => b.at.localeCompare(a.at));
}

/** C1: the newest products of the creators someone follows. `page` starts at 0. */
export async function getFeed(followedIds: string[], page = 0, size = 12) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const followed = new Set(followedIds);
  const all = allProducts(ds, index(ds), new Date()).filter((x) => followed.has(x.p.creator.id));
  return { products: all.slice(page * size, (page + 1) * size).map((x) => x.p), more: all.length > (page + 1) * size };
}

/** C9: the products and lists someone saved, as far as they are still public. */
export async function getSaved(productIds: string[], listIds: string[]) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const ix = index(ds);
  const now = new Date();
  const wanted = new Set(productIds);
  const products = allProducts(ds, ix, now).map((x) => x.p).filter((p) => wanted.has(p.id));
  const lists = ds.lists.filter((l) => listIds.includes(l.id) && l.is_public).flatMap((l) => {
    const owner = ds.profiles.find((o) => o.id === l.owner_id && o.is_public);
    if (!owner) return [];
    const items = productsOf(ds, l, owner, ix, now);
    return [{ list: toList(l, owner, items.length, now, items), creator: toProfile(owner, ix) }];
  });
  return { products, lists };
}

/** C12 and C11: public profiles by id, in the order asked. */
export async function getPeople(ids: string[]) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const ix = index(ds);
  const byId = new Map(ds.profiles.filter((p) => p.is_public).map((p) => [p.id, p]));
  return ids.flatMap((id) => (byId.has(id) ? [toProfile(byId.get(id)!, ix)] : []));
}

/** A5: creators, lists and products whose name contains the words typed. */
export async function searchPublic(query: string) {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return { creators: [], lists: [], products: [] };
  const hit = (...texts: (string | null | undefined)[]) => {
    const hay = texts.filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const ds = await loadDataset();
  const ix = index(ds);
  const now = new Date();
  const owners = ds.profiles.filter((p) => p.is_public);
  const creators = owners.filter((p) => hit(p.display_name, p.username, p.bio)).slice(0, 8).map((p) => toProfile(p, ix));
  const lists = owners.flatMap((owner) =>
    listsOf(ds, owner).flatMap((l) => {
      if (!hit(l.name, l.intro)) return [];
      const items = productsOf(ds, l, owner, ix, now);
      return items.length ? [{ list: toList(l, owner, items.length, now, items), creator: toProfile(owner, ix) }] : [];
    }),
  ).slice(0, 8);
  const products = allProducts(ds, ix, now).map((x) => x.p).filter((p) => hit(p.name, p.brand)).slice(0, 12);
  return { creators, lists, products };
}
