import "server-only";
import { ago, dayMonth, exactDate, shortDate } from "@/lib/format";
import { dealOf, dealState, type Deal } from "./deal";
import { datedAt, fromSource, inListOrder, latest, listEditedAt, touchedAt, wasEdited } from "./dated";
import type { BrandBadge } from "@/components/ui/BrandChip";
import { fullest } from "./full";
import { isBookList, shopMarkOf, type ShopMark } from "@/lib/shop-mark";
import { entriesOf, linksOf, publicLists, type Entry } from "./catalogue";
import { loadCatalogue, loadCreator, loadFollowCounts, loadProducts, loadProfiles, publicData, type Catalogue, type Dataset, type ListRow, type ProductRow, type ProfileRow, type ProtocolRow } from "./dataset";
import { indexShared } from "./shared";

// What the public pages show, shaped for the screens. Each function is cached
// ('use cache'), so a page view costs no database round trip; relative dates
// ("updated last week") are worked out here, inside the cache, because a
// cached page may not read the clock itself. What each one loads, and how long
// it is kept, is in dataset.ts: a creator's pages load that creator, and what
// mixes creators works on the light catalogue and loads whole only the
// products it shows.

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
export interface PublicCode extends Deal {
  /** What stands before the code or the address: "10% off with", "Up to $200 off at". */
  label: string;
  /** A sponsor's code on a product that is not sponsored itself (that one says so beside its source). */
  sponsor?: boolean;
  /** For codes found in a creator's sources: "Last seen 17 Oct", "Not seen since 12 Sep" once it is stale, or "Ends 30 Nov". */
  seen?: string;
  /** Not mentioned for half a year: still on the product page, muted, and off the Codes tab. */
  stale?: boolean;
}
export interface PublicList {
  id: string; slug: string; name: string; intro?: string; numbered: boolean;
  /** A cover set by hand (curated and demo lists only; creators no longer choose one). */
  cover?: string;
  /** The list's product pictures, in order: what its cover is made of. */
  pictures: string[];
  productCount: number; href: string;
  /** The day it was last edited, as the list page writes it: "26 Dec 2026". */
  edited: string;
  /** The same moment as stored, for search engines (dated.ts, listEditedAt). */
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
  /** The creator was paid to recommend it: every place that shows the review says so. */
  sponsored?: boolean;
  review: string; source?: ReviewSource; code?: PublicCode;
  added: string; addedExact: string; edited?: string;
  /** The same moment as a plain date, for the sitemap and search engines. */
  datedAt: string;
  /** When it was published or its review last changed here (dated.ts). */
  touchedAt: string;
  /** The date is the source's (a curated review), not when it was added here. */
  addedFromSource?: boolean;
  list: { name: string; slug: string; href: string }; position: number; href: string;
  /** Who recommends it: needed wherever products of several creators are shown together (feed, saved, search). */
  creator: { id: string; username: string; name: string; avatar?: string };
}

/** What a step or a row of protocols shows of a product: enough for its picture, its name and the way to it. */
export type StepProduct = Pick<PublicProduct, "id" | "name" | "href" | "image" | "sponsored">;
export interface PublicProtocol {
  id: string; slug: string; name: string; intro?: string; outro?: string; href: string;
  /** The day it was last edited, "26 Dec 2026", and the same moment as stored. */
  edited: string; updatedAt: string;
  /** Set when the words are quoted: everything on the page but its name is then word for word from there. */
  source?: ReviewSource;
  steps: { id: string; title: string; body?: string; products: StepProduct[] }[];
  /** Each product once, in the order of the steps. */
  products: StepProduct[];
}

export function index(ds: Pick<Dataset, "reviews" | "referral_codes">, now: Date) {
  const reviewOf = new Map(ds.reviews.filter((r) => r.published_at).map((r) => [r.product_id, r]));
  // A deal that is over or retired is not shown anywhere; a stale one is shown on its product only.
  const codeOf = new Map(ds.referral_codes.flatMap((c) => {
    const state = dealState(c, now);
    return state ? [[c.product_id, { ...c, status: state }] as const] : [];
  }));
  return { reviewOf, codeOf };
}

export function toProfile(p: ProfileRow, counts: Dataset["follow_counts"]): PublicProfile {
  const f = counts.find((c) => c.profile_id === p.id);
  return {
    id: p.id, username: p.username, name: p.display_name, avatar: p.avatar_url ?? undefined, bio: p.bio ?? undefined,
    about: p.about ?? undefined, links: p.links ?? [], followers: f?.followers ?? 0, following: f?.following ?? 0,
    curated: p.curation_status === "curated" ? p.curated_note ?? undefined : undefined,
  };
}

/** `products`: the list's public products in order; their pictures make its cover (see CoverMosaic). */
export function toList(l: ListRow, owner: ProfileRow, products: { image?: string; touchedAt: string }[]): PublicList {
  const updatedAt = listEditedAt(l, products);
  return {
    id: l.id, slug: l.slug, name: l.name, intro: l.intro ?? undefined, cover: l.cover_url ?? undefined, numbered: l.numbered,
    pictures: products.flatMap((p) => (p.image ? [p.image] : [])).slice(0, 9),
    productCount: products.length, edited: shortDate(updatedAt), href: `/${owner.username}/${l.slug}`,
    updatedAt,
  };
}

function toProduct(pr: ProductRow, list: Pick<ListRow, "name" | "slug">, owner: PublicProduct["creator"], position: number, ix: ReturnType<typeof index>, now: Date): PublicProduct {
  const review = ix.reviewOf.get(pr.id)!;
  const code = ix.codeOf.get(pr.id);
  const deal = code && dealOf(code);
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
    sponsored: review.sponsored || undefined,
    source: review.is_verbatim && review.source_title
      ? { title: review.source_title, url: review.source_url ?? undefined, date: review.source_published_at ? shortDate(review.source_published_at) : undefined, hint: review.quote_start_hint ?? undefined,
          also: (review.also_sources ?? []).filter((m) => m.published_at).map((m) => ({ title: m.title ?? undefined, url: m.url ?? undefined, date: shortDate(m.published_at!) })) }
      : undefined,
    code: code && deal
      ? {
          ...deal, label: code.benefit_text ? `${code.benefit_text} ${deal.code ? "with" : "at"}` : "Code",
          sponsor: (code.kind === "sponsor" && !review.sponsored) || undefined, stale: code.status === "stale" || undefined,
          // We never claim a found code works; we say until when it was offered, or when it was last seen.
          seen: code.ends_on ? `Ends ${dayMonth(code.ends_on, now)}`
            : code.last_seen_at ? `${code.status === "stale" ? "Not seen since" : code.limited ? "Limited time, last seen" : "Last seen"} ${dayMonth(code.last_seen_at, now)}` : undefined,
        }
      : undefined,
    added: ago(datedAt(review), now), addedExact: exactDate(datedAt(review)), addedFromSource: fromSource(review) || undefined, datedAt: datedAt(review), touchedAt: touchedAt(review),
    edited: edited ? ago(review.updated_at, now) : undefined,
    list: { name: list.name, slug: list.slug, href: listHref }, position, href: `${listHref}/${pr.slug}`,
    creator: { id: owner.id, username: owner.username, name: owner.name, avatar: owner.avatar },
  };
}

/** The reviewed products of one list, in the order they are shown (dated.ts). */
function productsOf(ds: Dataset, list: ListRow, owner: ProfileRow, ix: ReturnType<typeof index>, now: Date) {
  const reviewed = ds.products.filter((p) => p.list_id === list.id && ix.reviewOf.has(p.id));
  return inListOrder(reviewed, owner, (p) => ix.reviewOf.get(p.id)!)
    .map((p, i) => toProduct(p, list, { id: owner.id, username: owner.username, name: owner.display_name, avatar: owner.avatar_url ?? undefined }, i + 1, ix, now));
}

/** A creator's protocols in their order. A product that is not public (no review, taken down) is left out of its step. */
function protocolsOf(ds: Dataset, owner: ProfileRow, products: PublicProduct[]): PublicProtocol[] {
  const shown = new Map(products.map((p): [string, StepProduct] => [p.id, { id: p.id, name: p.name, href: p.href, image: p.image, sponsored: p.sponsored }]));
  const inOrder = <T extends { position: number }>(all: T[]) => [...all].sort((a, b) => a.position - b.position);
  return inOrder<ProtocolRow>(ds.protocols.filter((p) => p.published_at)).map((p) => {
    const steps = inOrder(p.protocol_steps).map((s) => ({
      id: s.id, title: s.title, body: s.body ?? undefined, products: inOrder(s.protocol_step_products).flatMap((x) => shown.get(x.product_id) ?? []),
    }));
    const updatedAt = latest(p.published_at!, p.updated_at);
    return {
      id: p.id, slug: p.slug, name: p.name, intro: p.intro ?? undefined, outro: p.outro ?? undefined, href: `/${owner.username}/protocols/${p.slug}`, edited: shortDate(updatedAt), updatedAt,
      source: p.is_verbatim && p.source_title
        ? { title: p.source_title, url: p.source_url ?? undefined, date: p.source_published_at ? shortDate(p.source_published_at) : undefined } : undefined,
      steps, products: [...new Map(steps.flatMap((s) => s.products).map((x) => [x.id, x])).values()],
    };
  }).filter((p) => p.steps.length);
}

/** Every reviewed product of a creator's public lists. */
const allProducts = (ds: Dataset, owner: ProfileRow, now: Date) => {
  const ix = index(ds, now);
  return publicLists(ds.lists, owner.id).flatMap((l) => productsOf(ds, l, owner, ix, now));
};

/** A1: a creator's profile with their lists and every reviewed product, newest first. */
export async function getProfilePage(username: string) {
  "use cache";
  publicData();
  if (username === SAMPLE) return null;
  const ds = await loadCreator(username);
  if (!ds) return null;
  const [owner] = ds.profiles;
  const now = new Date();
  const ix = index(ds, now);
  const byList = publicLists(ds.lists, owner.id).map((l) => ({ list: l, products: productsOf(ds, l, owner, ix, now) }));
  const products = byList.flatMap((x) => x.products).sort((a, b) => b.datedAt.localeCompare(a.datedAt));
  return {
    profile: toProfile(owner, ds.follow_counts),
    lists: byList.map((x) => toList(x.list, owner, x.products)),
    products,
    // The Codes tab is the Products tab filtered to items with a current deal, a code or a link; it exists only when there is one.
    codes: products.filter((p) => p.code && !p.code.stale),
    // The Sponsors tab: what the creator was paid to recommend, whether or not its deal still runs.
    sponsored: products.filter((p) => p.sponsored),
    protocols: protocolsOf(ds, owner, products),
  };
}

/** One protocol, step by step, and the creator's others. */
export async function getProtocolPage(username: string, slug: string) {
  "use cache";
  publicData();
  if (slug === SAMPLE) return null;
  const ds = await loadCreator(username);
  if (!ds) return null;
  const [owner] = ds.profiles;
  const all = protocolsOf(ds, owner, allProducts(ds, owner, new Date()));
  const protocol = all.find((p) => p.slug === slug);
  return protocol ? { profile: toProfile(owner, ds.follow_counts), protocol, others: all.filter((p) => p !== protocol) } : null;
}

async function listPage(username: string, listSlug: string) {
  const ds = await loadCreator(username);
  const owner = ds?.profiles[0];
  const list = owner && publicLists(ds.lists, owner.id).find((l) => l.slug === listSlug);
  if (!list) return null;
  const now = new Date();
  const products = productsOf(ds, list, owner, index(ds, now), now);
  const ix = index(ds, now);
  // The creator's other lists with something in them, for the end of the page.
  const others = publicLists(ds.lists, owner.id).filter((l) => l.id !== list.id)
    .map((l) => toList(l, owner, productsOf(ds, l, owner, ix, now))).filter((l) => l.productCount);
  return { profile: toProfile(owner, ds.follow_counts), list: toList(list, owner, products), products, others };
}

/** A2: one list as a reading experience. */
export async function getListPage(username: string, listSlug: string) {
  "use cache";
  publicData();
  if (listSlug === SAMPLE) return null;
  return listPage(username, listSlug);
}

/** How many other products of the list a product page shows at its end. */
const MORE = 8;

/** A3: one product with the full review. */
export async function getProductPage(username: string, listSlug: string, productSlug: string) {
  "use cache";
  publicData();
  if (productSlug === SAMPLE) return null;
  const page = await listPage(username, listSlug);
  const at = page?.products.findIndex((p) => p.slug === productSlug) ?? -1;
  if (!page || at < 0) return null;
  // What comes after it in the list, and from the top again at the end, so every product leads on to the next.
  const more = [...page.products.slice(at + 1), ...page.products.slice(0, at)].slice(0, MORE);
  const ds = (await loadCreator(username))!;
  const usedIn = protocolsOf(ds, ds.profiles[0], page.products).filter((p) => p.products.some((x) => x.id === page.products[at].id));
  return { profile: page.profile, list: page.list, product: page.products[at], usedIn: usedIn.map(({ name, href }) => ({ name, href })), more: more.map(({ id, name, href, image }) => ({ id, name, href, image })) };
}

/**
 * Where a product went that is no longer in the list its address names (a
 * curated product moved to a better list): shared links must keep working.
 * Only when exactly one public product of the profile has that last part.
 */
export async function getMovedProduct(username: string, productSlug: string) {
  "use cache";
  publicData();
  if (productSlug === SAMPLE) return null;
  const ds = await loadCreator(username);
  if (!ds) return null;
  const [owner] = ds.profiles;
  const { reviewOf } = index(ds, new Date());
  const lists = new Map(publicLists(ds.lists, owner.id).map((l) => [l.id, l.slug]));
  const found = ds.products.filter((p) => p.slug === productSlug && lists.has(p.list_id) && reviewOf.has(p.id));
  return found.length === 1 ? `/${owner.username}/${lists.get(found[0].list_id)}/${productSlug}` : null;
}

/**
 * An address nothing can ever have, built first in every group of pages (generateStaticParams).
 *
 * When a finished page is thrown away because something on it changed, Next answers the next visitor from a
 * shell made at build time, and puts the data of the first page it built in that group into the shell. With a
 * real page there, that visitor saw the page as it was at build time, a product taken down since included.
 * This one is a not-found page that reads nothing, so there is nothing old to show.
 */
export const SAMPLE = "-";

/** The list pages to build ahead: every list, each creator's group opening with the sample. Product pages are built on their first visit and kept. */
export async function getListAddresses(): Promise<{ username: string; list: string }[]> {
  "use cache";
  publicData();
  const { profiles, lists } = await catalogue();
  return [
    { username: SAMPLE, list: SAMPLE },
    ...profiles.filter((p) => p.is_public).flatMap((owner) => [SAMPLE, ...publicLists(lists, owner.id).map((l) => l.slug)].map((list) => ({ username: owner.username, list }))),
  ];
}

// ---------------------------------------------------------------------------
// Across creators
// ---------------------------------------------------------------------------

/** The light catalogue with its entries, newest first, and which of them are one thing. For use inside cached functions. */
export async function catalogue() {
  const all = await loadCatalogue();
  const entries = entriesOf(all);
  return { ...all, entries, shared: indexShared(entries, linksOf(entries)) };
}

/** Those entries as whole products, in the order given. */
export async function wholeProducts(entries: Entry[]): Promise<PublicProduct[]> {
  if (!entries.length) return [];
  const rows = await loadProducts(entries.map((e) => e.id).sort());
  const now = new Date();
  const ix = index(rows, now);
  const rowOf = new Map(rows.products.map((p) => [p.id, p]));
  return entries.flatMap((e) => {
    const row = rowOf.get(e.id);
    // Taken down between the two reads: it is left out.
    return row && ix.reviewOf.has(e.id) ? [toProduct(row, e.list, e.creator, e.position, ix, now)] : [];
  });
}

type ListEntry = { list: PublicList; creator: PublicProfile };

/** Lists with something in them, as cards. */
function listCards(all: Catalogue, entries: Entry[], lists: ListRow[], counts: Dataset["follow_counts"]): ListEntry[] {
  return lists.flatMap((l) => {
    const owner = all.profiles.find((o) => o.id === l.owner_id && o.is_public);
    const items = entries.filter((e) => e.list.id === l.id).sort((a, b) => a.position - b.position);
    return owner && items.length ? [{ list: toList(l, owner, items), creator: toProfile(owner, counts) }] : [];
  });
}

/** Creators with a full page (full.ts), the fullest first, by the products a visitor can see. */
function fullestCreators({ profiles, entries }: { profiles: ProfileRow[]; entries: Entry[] }) {
  const byCreator = Map.groupBy(entries, (e) => e.creator.id);
  return fullest(profiles.filter((p) => p.is_public).map((owner) => ({ owner, products: byCreator.get(owner.id)?.length ?? 0 })));
}

/** One answer for every page: a creator's own page drops them from it (getSuggestions). Without follower counts, which it does not show, so a follow leaves the site's finished pages alone. */
async function suggestionPool() {
  "use cache";
  publicData();
  const all = await catalogue();
  const owners = fullestCreators(all).map((c) => c.owner);
  // Of each creator, the list with the most in it.
  const inList = Map.groupBy(all.entries, (e) => e.list.id);
  const size = (l: ListRow) => inList.get(l.id)?.length ?? 0;
  const tops = owners.slice(0, 3).flatMap((o) => publicLists(all.lists, o.id).sort((a, b) => size(b) - size(a)).slice(0, 1));
  return {
    lists: listCards(all, all.entries, tops, [])
      .map(({ list, creator }) => ({ list, creator: { username: creator.username, name: creator.name, avatar: creator.avatar } })),
    people: owners.slice(0, 4).map((p) => ({ id: p.id, username: p.username, name: p.display_name, avatar: p.avatar_url ?? undefined })),
  };
}

/**
 * Lists to start with, for someone who knows nobody here: of each full
 * creator the fullest list whose name has not been taken yet, because the
 * fullest one is nearly always called "Books".
 */
export async function getStartingLists(count: number) {
  "use cache";
  publicData();
  const all = await catalogue();
  const inList = Map.groupBy(all.entries, (e) => e.list.id);
  const size = (l: ListRow) => inList.get(l.id)?.length ?? 0;
  const names = new Set<string>();
  const picked = fullestCreators(all).flatMap(({ owner }) => {
    const list = publicLists(all.lists, owner.id).sort((a, b) => size(b) - size(a)).find((l) => size(l) >= 4 && !names.has(l.name.toLowerCase()));
    if (!list) return [];
    names.add(list.name.toLowerCase());
    return [list];
  }).slice(0, count);
  return listCards(all, all.entries, picked, []);
}

/** The full creators as they stand in a row of faces, the fullest first. Without follower counts, so a follow leaves the pages that show it alone. */
export async function getFaces() {
  "use cache";
  publicData();
  return fullestCreators(await catalogue()).map(({ owner, products }) => ({ username: owner.username, name: owner.display_name, avatar: owner.avatar_url ?? undefined, products }));
}

/** Everyone else, starting with whoever comes after this creator: each page leads on to another one, and nobody is only ever last. */
export async function getNextFaces(username: string, count: number) {
  const all = await getFaces();
  const at = all.findIndex((c) => c.username === username);
  return [...all.slice(at + 1), ...all.slice(0, Math.max(0, at))].slice(0, count);
}

/** The suggestions rail: full creators other than the one being viewed, and the fullest list of each. */
export async function getSuggestions(exceptUsername?: string) {
  const { lists, people } = await suggestionPool();
  return {
    lists: lists.filter((l) => l.creator.username !== exceptUsername).slice(0, 2),
    people: people.filter((p) => p.username !== exceptUsername).slice(0, 3),
  };
}

/** The creators to put in front of someone: "Creators to follow", and the page the landing page shows as an example. */
export async function getFullCreators() {
  "use cache";
  publicData();
  const [all, counts] = await Promise.all([catalogue(), loadFollowCounts()]);
  return fullestCreators(all).map((c) => toProfile(c.owner, counts));
}

/** Every public creator (the addresses to prebuild); to suggest creators, use getFullCreators. */
export async function getCreators() {
  "use cache";
  publicData();
  const [profiles, counts] = await Promise.all([loadProfiles(), loadFollowCounts()]);
  return profiles.filter((p) => p.is_public).map((p) => toProfile(p, counts));
}

// Arguments below are plain sorted arrays so the same question is answered from the cache.

/** C1: the newest products of the creators someone follows. `page` starts at 0. */
export async function getFeed(followedIds: string[], page = 0, size = 12) {
  "use cache";
  publicData();
  if (!followedIds.length) return { products: [], more: false };
  const followed = new Set(followedIds);
  const all = (await catalogue()).entries.filter((e) => followed.has(e.creator.id));
  return { products: await wholeProducts(all.slice(page * size, (page + 1) * size)), more: all.length > (page + 1) * size };
}

/** C9: the products and lists someone saved, as far as they are still public. */
export async function getSaved(productIds: string[], listIds: string[]) {
  "use cache";
  publicData();
  if (!productIds.length && !listIds.length) return { products: [], lists: [] };
  const all = await catalogue();
  const wanted = new Set(productIds);
  return {
    products: await wholeProducts(all.entries.filter((e) => wanted.has(e.id))),
    lists: listCards(all, all.entries, all.lists.filter((l) => listIds.includes(l.id) && l.is_public), []),
  };
}

/** C12 and C11: public profiles by id, in the order asked. */
export async function getPeople(ids: string[]) {
  "use cache";
  publicData();
  const byId = new Map((await getCreators()).map((p) => [p.id, p]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** How many of each kind a search shows at first, and at most. */
const FIRST_HITS = { lists: 8, products: 12 }, ALL_HITS = { lists: 60, products: 200 };

/** A5: creators, lists and products whose name contains the words typed. The totals say how many there are beyond those shown; `all` shows them. */
export async function searchPublic(query: string, everything = false) {
  "use cache";
  publicData();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6);
  if (!words.length) return { creators: [], lists: [], products: [], totals: { lists: 0, products: 0 } };
  const hit = (...texts: (string | null | undefined)[]) => {
    const hay = texts.filter(Boolean).join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const [all, counts] = await Promise.all([catalogue(), loadFollowCounts()]);
  const owners = all.profiles.filter((p) => p.is_public);
  const lists = owners.flatMap((o) => publicLists(all.lists, o.id)).filter((l) => hit(l.name, l.intro));
  const cards = listCards(all, all.entries, lists, counts);
  const found = all.entries.filter((e) => hit(e.name, e.brand));
  const show = everything ? ALL_HITS : FIRST_HITS;
  return {
    creators: owners.filter((p) => hit(p.display_name, p.username, p.bio)).slice(0, 8).map((p) => toProfile(p, counts)),
    lists: cards.slice(0, show.lists),
    products: await wholeProducts(found.slice(0, show.products)),
    totals: { lists: Math.min(cards.length, ALL_HITS.lists), products: Math.min(found.length, ALL_HITS.products) },
  };
}
