import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { withBrands } from "@/lib/brands/public";
import type { BrandBadge } from "@/components/ui/BrandChip";

// The curation queue (seed pipeline): what the extraction proposed for a
// curated profile, waiting for a person to approve or reject it. Read through
// functions that answer only to an admin (supabase/migrations/20261203000200_seed_admin.sql).

export interface QueuedCandidate {
  id: string; profileId: string; username: string; creator: string;
  name: string; brand?: string; url?: string; category?: string; speaker: "creator" | "sponsor_read";
  quote: string;
  /** The whole passage the quote comes from, for whoever approves; never shown publicly. */
  passage?: string;
  hint?: string; book?: boolean; code?: string; codeTerms?: string; confidence?: number;
  source: { title: string; url?: string; date?: string };
}
export interface CurationList { id: string; profileId: string; name: string }

interface QueueRow {
  id: string; profile_id: string; username: string; display_name: string; product_name: string; brand: string | null; product_url: string | null;
  category: string | null; item_kind?: string | null; speaker: string; quote: string; passage: string | null; quote_start_hint: string | null; code: string | null; code_terms: string | null;
  confidence: number | null; source_title: string; source_url: string | null; source_published_at: string | null;
}

/** Whether the signed-in person runs Favolist. False as well when the database has no curation queue yet. */
export async function isAdmin(db: SupabaseClient) {
  const { data, error } = await db.rpc("am_i_admin");
  return !error && data === true;
}

export async function getQueue(db: SupabaseClient): Promise<{ candidates: QueuedCandidate[]; lists: CurationList[] }> {
  const [queue, lists] = await Promise.all([db.rpc("seed_queue"), db.rpc("seed_lists")]);
  if (queue.error || lists.error) throw new Error(`Could not load the curation queue: ${(queue.error ?? lists.error)!.message}`);
  return {
    candidates: ((queue.data ?? []) as QueueRow[]).map((c) => ({
      id: c.id, profileId: c.profile_id, username: c.username, creator: c.display_name,
      name: c.product_name, brand: c.brand ?? undefined, url: c.product_url ?? undefined, category: c.category ?? undefined, book: c.item_kind === "book",
      speaker: c.speaker === "sponsor_read" ? "sponsor_read" : "creator",
      quote: c.quote, passage: c.passage ?? undefined, hint: c.quote_start_hint ?? undefined, code: c.code ?? undefined, codeTerms: c.code_terms ?? undefined,
      confidence: c.confidence ?? undefined,
      source: {
        title: c.source_title, url: c.source_url ?? undefined,
        date: c.source_published_at ? new Date(c.source_published_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : undefined,
      },
    })),
    lists: ((lists.data ?? []) as { id: string; profile_id: string; name: string }[]).map((l) => ({ id: l.id, profileId: l.profile_id, name: l.name })),
  };
}

export interface PublishedReview {
  productId: string; username: string; creator: string; list: string; name: string; brand?: string;
  review: string; passage?: string; source: { title: string; url?: string; date?: string };
  /** The product's own page, and how many pictures it shows. */
  url?: string; pictures: number;
  /** Those pictures, the cover first. */
  images: string[];
  /** Whether the brand chip has a logo. */
  logo: boolean;
  /** That logo, and how the brand's badge looks, so the chip here is the public page's. */
  logoUrl?: string; badge?: BrandBadge;
  /** A book, whatever its list is called: its "brand" is the author. */
  book?: boolean;
  /** Whether a stored section of its source holds the review. */
  matched: boolean;
}
interface PublishedRow {
  product_id: string; username: string; display_name: string; list_name: string; product_name: string; brand: string | null;
  review: string; passage: string | null; source_title: string | null; source_url: string | null; source_published_at: string | null; matched: boolean | null;
}
const day = (at: string | null) => (at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : undefined);

/** What the pipeline has published on curated profiles, each review with the passage it was taken from. */
export async function getPublished(db: SupabaseClient): Promise<PublishedReview[]> {
  const { data, error } = await db.rpc("seed_published");
  if (error) throw new Error(`Could not load the published reviews: ${error.message}`);
  const rows = (data ?? []) as PublishedRow[];
  // Each product's address and pictures, read like any visitor reads a published product.
  const { data: products } = rows.length
    ? await db.from("products").select("id, brand, source_url, image_urls, brand_logo_url").in("id", rows.map((r) => r.product_id))
    : { data: [] };
  type Own = { id: string; source_url: string | null; image_urls: string[] | null; brand?: string | null; brand_logo_url: string | null; brand_badge?: BrandBadge; brand_is_author?: boolean };
  const own = new Map((await withBrands(db, (products ?? []) as Own[])).map((p) => [p.id, p]));
  return rows.map((r) => ({
    productId: r.product_id, username: r.username, creator: r.display_name, list: r.list_name, name: r.product_name, brand: r.brand ?? undefined,
    review: r.review, passage: r.passage ?? undefined,
    source: { title: r.source_title ?? "", url: r.source_url ?? undefined, date: day(r.source_published_at) },
    url: own.get(r.product_id)?.source_url ?? undefined, pictures: own.get(r.product_id)?.image_urls?.length ?? 0,
    images: own.get(r.product_id)?.image_urls ?? [],
    logo: Boolean(own.get(r.product_id)?.brand_logo_url),
    logoUrl: own.get(r.product_id)?.brand_logo_url ?? undefined, badge: own.get(r.product_id)?.brand_badge, book: own.get(r.product_id)?.brand_is_author,
    matched: r.matched === true,
  }));
}

/** A profile the pipeline publishes to, and whether its reviews show the whole passage. */
export interface CuratedProfile { id: string; username: string; creator: string; wholePassage: boolean }

/**
 * The curated profiles with their settings. Empty when the database does not
 * have the setting yet (the code may go live before its migration), so the
 * screen simply shows no switch.
 */
export async function getCuratedProfiles(db: SupabaseClient): Promise<CuratedProfile[]> {
  const { data, error } = await db.rpc("seed_profiles");
  if (error) return [];
  return ((data ?? []) as { profile_id: string; username: string; display_name: string; whole_passage: boolean }[])
    .map((p) => ({ id: p.profile_id, username: p.username, creator: p.display_name, wholePassage: p.whole_passage }));
}

/** What is stored of a curated profile's sources: how many, how many of them with their whole sections, and from when to when. */
export interface StoredSources { profileId: string; username: string; sources: number; withSections: number; first?: string; last?: string }

/** Empty when the database has no sections yet (the code may go live before its migration). */
export async function getStoredSources(db: SupabaseClient): Promise<StoredSources[]> {
  const { data, error } = await db.rpc("seed_sources");
  if (error) return [];
  return ((data ?? []) as { profile_id: string; username: string; sources: number; with_sections: number; first_published: string | null; last_published: string | null }[])
    .map((r) => ({ profileId: r.profile_id, username: r.username, sources: r.sources, withSections: r.with_sections, first: day(r.first_published), last: day(r.last_published) }));
}

/** The list a candidate most likely belongs in: the one named like its category, else the profile's first. */
export function suggestedList(candidate: { profileId: string; category?: string }, lists: CurationList[]) {
  const own = lists.filter((l) => l.profileId === candidate.profileId);
  const named = candidate.category ? own.find((l) => l.name.toLowerCase() === candidate.category!.toLowerCase()) : undefined;
  return (named ?? own[0])?.id;
}
