import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import demoJson from "../../../supabase/seed/demo.json";
import type { BrandBadge } from "@/components/ui/BrandChip";
import { applyBrands } from "@/lib/brands/public";
import { hasSupabase } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/server";
import type { CatalogueRow } from "./catalogue";
import { readAll } from "./read-all";
import type { ItemLinks } from "./shared";

// Everything a signed-out visitor may see, as plain rows. Row-level security
// decides what that is (public profiles and lists, products with a published
// review), so this file never filters for privacy itself.
//
// Until 24 Dec 2026 the whole public dataset was read in one go. A server on
// Vercel starts with an empty memory, so with a thousand products that was
// megabytes of reviews read to show one page. Now a page reads one of three:
//
//   loadCreator(username)   one creator, whole: the profile, list and product pages;
//   loadCatalogue()         every product, without its review and pictures: who else
//                           recommends it, search, the directory, the order of the feed;
//   loadProducts(ids)       the few products of a mixed page, whole.

export interface ProfileRow {
  id: string; username: string; display_name: string; avatar_url: string | null; bio: string | null;
  about: string | null; links: { kind: string; url: string }[]; is_public: boolean; created_at: string;
  /** Seed pipeline: "curated" for a profile built from the creator's public output, with the sentence that says so. */
  curation_status?: string | null; curated_note?: string | null;
}
export interface ListRow {
  id: string; owner_id: string; slug: string; name: string; intro: string | null; cover_url: string | null;
  is_public: boolean; numbered: boolean; position: number; created_at: string; updated_at: string;
}
export interface ProductRow {
  id: string; list_id: string; owner_id: string; slug: string; name: string; brand: string | null; brand_logo_url?: string | null; image_urls?: string[] | null;
  image_url: string | null; source_url: string | null; source_domain: string | null; position: number; created_at: string;
  /** From the product's brand (withBrands): how its badge looks. `brand_logo_url` is then the brand's shared logo. */
  brand_badge?: BrandBadge;
  /** A book, whatever its list is called: `brand` is its author. */
  brand_is_author?: boolean;
}
export interface ReviewRow {
  product_id: string; body_text: string; tidied: boolean; published_at: string | null; updated_at: string;
  /** Seed pipeline: a quotation from a source, and which one. */
  is_verbatim?: boolean | null; source_title?: string | null; source_url?: string | null; source_published_at?: string | null; quote_start_hint?: string | null;
  /** The other sources that recommend the product, newest first (20261214000000_more_mentions.sql). */
  also_sources?: { title?: string | null; url?: string | null; published_at?: string | null }[] | null;
  /** The creator was paid to say it (20261224220000_shared_items.sql). */
  sponsored?: boolean | null;
}
export interface CodeRow {
  product_id: string; code: string | null; link: string | null; benefit_text: string | null; status: string;
  /** Seed pipeline: "sponsor" for a sponsor's code, and when the code was last seen in the creator's sources. */
  kind?: string | null; last_seen_at?: string | null;
  /** The last day the deal is valid, when its source says so; and "for a limited time" without a date (20261227200000_deal_windows.sql). */
  ends_on?: string | null; limited?: boolean | null;
  /** Hidden since: the weekly check found its link gone twice in a row (20261227210000_deal_checks.sql). */
  link_gone_at?: string | null;
}
/** One of a creator's routines, with its steps and the products beside them (20261227000000_protocols.sql). */
export interface ProtocolRow {
  id: string; owner_id: string; slug: string; name: string; intro: string | null; outro: string | null; position: number; published_at: string | null; updated_at: string;
  is_verbatim: boolean; source_title: string | null; source_url: string | null; source_published_at: string | null;
  protocol_steps: { id: string; position: number; title: string; body: string | null; protocol_step_products: { product_id: string; position: number }[] }[];
}
export interface Dataset {
  profiles: ProfileRow[]; lists: ListRow[]; products: ProductRow[]; reviews: ReviewRow[]; referral_codes: CodeRow[];
  follow_counts: { profile_id: string; followers: number; following: number }[];
  protocols: ProtocolRow[];
}

/** On everything below. After a write, server actions call refreshCreators() or refreshEverything() (refresh.ts), so what they changed shows at once. */
export const PUBLIC_DATA = "public-data";
/**
 * On whatever shows one creator's products or counts. A save or a
 * follow refreshes the pages with this creator on them and no others: with one
 * tag for everything, each would throw away every finished page of the site.
 */
export const creatorTag = (profileId: string) => `creator:${profileId}`;
/** On whatever shows many creators' follower counts (the directory, search). */
export const FOLLOW_COUNTS = "follow-counts";

/**
 * How long public data lives (the "catalogue" profile in next.config.ts): made
 * anew in the background when it is over an hour old. An edit in the app never
 * waits for that. A change made straight in the database does.
 */
export function publicData(...tags: string[]) {
  cacheTag(PUBLIC_DATA, ...tags);
  cacheLife("catalogue");
}

// Without Supabase (a fresh checkout, CI) the app shows the demo profiles.
const demo = demoJson as unknown as Dataset & { item_links: ItemLinks };

const PROFILE = "id, username, display_name, avatar_url, bio, about, links, is_public, created_at, curation_status, curated_note";
const LIST = "id, owner_id, slug, name, intro, cover_url, is_public, numbered, position, created_at, updated_at";
const PRODUCT = `id, list_id, owner_id, slug, name, brand, brand_logo_url, brand_id, show_brand_logo, image_url, image_urls, source_url, source_domain, position, created_at,
  brands(id, logo_url, badge),
  reviews(product_id, body_text, tidied, published_at, updated_at, is_verbatim, source_title, source_url, source_published_at, quote_start_hint, also_sources, sponsored),
  referral_codes(product_id, code, link, benefit_text, status, kind, last_seen_at, ends_on, limited, link_gone_at)`;

const PROTOCOL = `id, owner_id, slug, name, intro, outro, position, published_at, updated_at, is_verbatim, source_title, source_url, source_published_at,
  protocol_steps(id, position, title, body, protocol_step_products(product_id, position))`;

type One<T> = T | T[] | null;
type WholeProduct = ProductRow & {
  brand_id: string | null; show_brand_logo: boolean; brands: One<{ id: string; logo_url: string; badge: BrandBadge }>;
  reviews: One<ReviewRow>; referral_codes: One<CodeRow>;
};
/** PostgREST answers a joined table as one row or as many, by what it knows of the keys. */
const rows = <T,>(one: One<T>): T[] => (Array.isArray(one) ? one : one ? [one] : []);

type ProductRows = Pick<Dataset, "products" | "reviews" | "referral_codes">;

function unpack(whole: WholeProduct[]): ProductRows {
  const joined = new Set(["brands", "reviews", "referral_codes", "brand_id", "show_brand_logo"]);
  const plain = whole.map((p) => Object.fromEntries(Object.entries(p).filter(([column]) => !joined.has(column))) as unknown as ProductRow);
  return {
    products: applyBrands(plain, whole.flatMap((p) => rows(p.brands)), whole),
    reviews: whole.flatMap((p) => rows(p.reviews)),
    referral_codes: whole.flatMap((p) => rows(p.referral_codes)),
  };
}

function ofDemo(keep: (p: ProductRow) => boolean): ProductRows {
  const products = demo.products.filter(keep);
  const ids = new Set(products.map((p) => p.id));
  const mine = <T extends { product_id: string }>(all: T[]) => all.filter((r) => ids.has(r.product_id));
  const paid = new Set(demo.item_links.sponsored);
  return { products, reviews: mine(demo.reviews).map((r) => ({ ...r, sponsored: paid.has(r.product_id) })), referral_codes: mine(demo.referral_codes) };
}

/** The rows, or an error that stops the page: a page without its data must never be kept as if it were right. */
function must<T>(answer: { data: T | null; error: { message: string } | null }): T {
  if (answer.error || !answer.data) throw new Error(`Could not load the public data: ${answer.error?.message ?? "no answer"}`);
  return answer.data;
}

/** One creator with everything on their page, or null when there is no such public page. */
export async function loadCreator(username: string): Promise<Dataset | null> {
  // 'use cache' keeps the result on the server and shares it between requests
  // (Next 16 Cache Components); finished pages are built from it.
  "use cache";
  publicData();
  // Checked here because the name comes from the address: usernames are [a-z0-9._] and stored without regard to case.
  const name = decodeURIComponent(username).toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(name)) return null;

  if (!hasSupabase()) {
    const profile = demo.profiles.find((p) => p.username === name);
    if (!profile) return null;
    return { profiles: [profile], lists: demo.lists.filter((l) => l.owner_id === profile.id), protocols: demo.protocols.filter((p) => p.owner_id === profile.id), follow_counts: demo.follow_counts.filter((f) => f.profile_id === profile.id), ...ofDemo((p) => p.owner_id === profile.id) };
  }

  const db = createPublicClient();
  const [profile] = must(await db.from("profiles").select(PROFILE).eq("username", name).limit(1)) as unknown as ProfileRow[];
  if (!profile) return null;
  cacheTag(creatorTag(profile.id));
  const [lists, products, follows, protocols] = await Promise.all([
    readAll((from, to) => db.from("lists").select(LIST).eq("owner_id", profile.id).order("id").range(from, to)),
    readAll((from, to) => db.from("products").select(PRODUCT).eq("owner_id", profile.id).order("id").range(from, to)),
    db.from("profile_follow_counts").select("profile_id, followers, following").eq("profile_id", profile.id),
    db.from("protocols").select(PROTOCOL).eq("owner_id", profile.id).order("position"),
  ]);
  // PGRST205: the table is not there. The pages go without protocols until the migration has been applied, instead of failing with it.
  const noTable = protocols.error?.code === "PGRST205";
  return {
    profiles: [profile], lists: must(lists) as ListRow[], follow_counts: must(follows) as Dataset["follow_counts"],
    protocols: noTable ? [] : must(protocols) as unknown as ProtocolRow[],
    ...unpack(must(products) as unknown as WholeProduct[]),
  };
}

/** The address of every public protocol, for the sitemap. */
export async function loadProtocolAddresses(): Promise<Pick<ProtocolRow, "owner_id" | "slug" | "updated_at">[]> {
  "use cache";
  publicData();
  if (!hasSupabase()) return demo.protocols;
  const answer = await readAll((from, to) => createPublicClient().from("protocols").select("owner_id, slug, updated_at").not("published_at", "is", null).order("id").range(from, to));
  return answer.error && "code" in answer.error && answer.error.code === "PGRST205" ? [] : must(answer) as Pick<ProtocolRow, "owner_id" | "slug" | "updated_at">[];
}

/** Some products, whole: at most what one mixed page shows. */
export async function loadProducts(ids: string[]): Promise<ProductRows> {
  "use cache";
  publicData();
  const wanted = new Set(ids);
  if (!hasSupabase()) return ofDemo((p) => wanted.has(p.id));
  if (!ids.length) return { products: [], reviews: [], referral_codes: [] };
  const db = createPublicClient();
  // The ids travel in the address of the request, which has a limit of its own: a hundred at a time.
  const parts = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100));
  const answers = await Promise.all(parts.map((part) => db.from("products").select(PRODUCT).in("id", part)));
  const whole = answers.flatMap((a) => must(a) as unknown as WholeProduct[]);
  // A page's tags are limited too (128): a very long mixed page goes without the last creators' and catches up within the hour.
  cacheTag(...[...new Set(whole.map((p) => p.owner_id))].slice(0, 60).map(creatorTag));
  return unpack(whole);
}

/** Every public profile. */
export async function loadProfiles(): Promise<ProfileRow[]> {
  "use cache";
  publicData();
  if (!hasSupabase()) return demo.profiles;
  const db = createPublicClient();
  return must(await readAll((from, to) => db.from("profiles").select(PROFILE).order("id").range(from, to))) as unknown as ProfileRow[];
}

/** Followers and following of every public profile. */
export async function loadFollowCounts(): Promise<Dataset["follow_counts"]> {
  "use cache";
  publicData(FOLLOW_COUNTS);
  if (!hasSupabase()) return demo.follow_counts;
  const db = createPublicClient();
  return must(await readAll((from, to) => db.from("profile_follow_counts").select("profile_id, followers, following").order("profile_id").range(from, to))) as Dataset["follow_counts"];
}

export interface Catalogue { profiles: ProfileRow[]; lists: ListRow[]; products: CatalogueRow[] }

/** Every public product, light: no review text, no pictures but the first. About 400 bytes each. */
export async function loadCatalogue(): Promise<Catalogue> {
  "use cache";
  publicData();
  if (!hasSupabase()) {
    const reviewOf = new Map(demo.reviews.map((r) => [r.product_id, r]));
    const itemOf = new Map(demo.item_links.products.map((l) => [l.id, l]));
    const paid = new Set(demo.item_links.sponsored);
    return {
      profiles: demo.profiles, lists: demo.lists,
      products: demo.products.map((p) => ({ ...p, item_id: itemOf.get(p.id)?.item ?? null, is_book: itemOf.get(p.id)?.book ?? false, brand_id: itemOf.get(p.id)?.book ? null : p.brand, review: { ...reviewOf.get(p.id)!, body_text: undefined, sponsored: paid.has(p.id) } })),
    };
  }
  const db = createPublicClient();
  const [profiles, lists, products] = await Promise.all([
    loadProfiles(),
    readAll((from, to) => db.from("lists").select(LIST).order("id").range(from, to)),
    readAll((from, to) => db.from("products")
      .select("id, list_id, owner_id, slug, name, brand, image_url, position, item_id, is_book, brand_id, reviews(published_at, updated_at, is_verbatim, source_published_at, sponsored)")
      .order("id").range(from, to), 2),
  ]);
  return {
    profiles, lists: must(lists) as ListRow[],
    products: (must(products) as unknown as (Omit<CatalogueRow, "review"> & { reviews: One<CatalogueRow["review"]> })[])
      .flatMap(({ reviews, ...p }) => rows(reviews).slice(0, 1).map((review) => ({ ...p, review }))),
  };
}
