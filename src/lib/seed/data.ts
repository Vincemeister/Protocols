import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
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
  /** A book, whatever its list is called: its "brand" is the author. */
  book?: boolean;
  hint?: string; code?: string; codeUrl?: string; codeTerms?: string; confidence?: number;
  /** Why a person should look first, in the extraction's words. Approving in bulk leaves it waiting. */
  doubt?: string;
  /** What the creator has to do with the maker: "Invested in the company". */
  tie?: string;
  /** Candidates with the same key are mentions of one product, and become one when approved. */
  sameAs: string;
  /** That product is already on the profile: approving adds this source to it. */
  onProfile?: boolean;
  source: { title: string; url?: string; date?: string };
}
export interface CurationList { id: string; profileId: string; name: string }

/** A curated profile with what waits for it and what is on it (seed_overview). */
export interface CreatorSummary {
  id: string; username: string; name: string; avatar?: string; isPublic: boolean;
  /** Candidates waiting, and how many products they are once mentions of the same one join. */
  waiting: number; products: number; sponsors: number; ties: number; toCheck: number;
  published: number; withoutPictures: number;
}

interface QueueRow {
  id: string; profile_id: string; username: string; display_name: string; product_name: string; brand: string | null; product_url: string | null;
  category: string | null; book: boolean; speaker: string; quote: string; passage: string | null; quote_start_hint: string | null; code: string | null; code_url: string | null; code_terms: string | null;
  confidence: number | null; doubt: string | null; tie: string | null; same_as: string; on_profile: boolean;
  source_title: string; source_url: string | null; source_published_at: string | null;
}

const day = (at: string | null) => (at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : undefined);

/** Whether the signed-in person runs Favolist. False as well when the database has no curation queue yet. */
export async function isAdmin(db: SupabaseClient) {
  const { data, error } = await db.rpc("am_i_admin");
  return !error && data === true;
}

/** Every curated profile with its counts, by name. */
export async function getOverview(db: SupabaseClient): Promise<CreatorSummary[]> {
  const { data, error } = await db.rpc("seed_overview");
  if (error) throw new Error(`Could not load the curated profiles: ${error.message}`);
  return ((data ?? []) as { profile_id: string; username: string; display_name: string; avatar_url: string | null; is_public: boolean; waiting: number; products: number; sponsors: number; ties: number; to_check: number; published: number; without_pictures: number }[])
    .map((r) => ({
      id: r.profile_id, username: r.username, name: r.display_name, avatar: r.avatar_url ?? undefined, isPublic: r.is_public,
      waiting: r.waiting, products: r.products, sponsors: r.sponsors, ties: r.ties, toCheck: r.to_check, published: r.published, withoutPictures: r.without_pictures,
    }));
}

/** One profile's lists, in its own order. */
export async function getLists(db: SupabaseClient, profileId: string): Promise<CurationList[]> {
  const { data, error } = await db.rpc("seed_lists").eq("profile_id", profileId);
  if (error) throw new Error(`Could not load the lists: ${error.message}`);
  return ((data ?? []) as { id: string; profile_id: string; name: string }[]).map((l) => ({ id: l.id, profileId: l.profile_id, name: l.name }));
}

/** What waits for one creator. */
export async function getWaiting(db: SupabaseClient, username: string): Promise<QueuedCandidate[]> {
  const { data, error } = await db.rpc("seed_waiting", { who: username });
  if (error) throw new Error(`Could not load the curation queue: ${error.message}`);
  return ((data ?? []) as QueueRow[]).map((c) => ({
    id: c.id, profileId: c.profile_id, username: c.username, creator: c.display_name,
    name: c.product_name, brand: c.brand ?? undefined, url: c.product_url ?? undefined, category: c.category ?? undefined, book: c.book,
    speaker: c.speaker === "sponsor_read" ? "sponsor_read" : "creator",
    quote: c.quote, passage: c.passage ?? undefined, hint: c.quote_start_hint ?? undefined,
    code: c.code ?? undefined, codeUrl: c.code_url ?? undefined, codeTerms: c.code_terms ?? undefined,
    confidence: c.confidence ?? undefined, doubt: c.doubt ?? undefined, tie: c.tie ?? undefined, sameAs: c.same_as, onProfile: c.on_profile,
    source: { title: c.source_title, url: c.source_url ?? undefined, date: day(c.source_published_at) },
  }));
}

export interface PublishedReview {
  productId: string; username: string; creator: string; listId: string; list: string; name: string; brand?: string;
  review: string; passage?: string; source: { title: string; url?: string; date?: string };
  /** The product's own page. */
  url?: string;
  /** Its pictures, the cover first. */
  images: string[];
  /** The logo its brand chip shows, and how the badge looks: the public page's. */
  logo?: string; badge?: BrandBadge;
  /** A book, whatever its list is called: its "brand" is the author. */
  book: boolean;
  /** Whether a stored section of its source holds the review. */
  matched: boolean;
}
interface PublishedRow {
  product_id: string; username: string; display_name: string; list_id: string; list_name: string; product_name: string; brand: string | null;
  product_url: string | null; image_urls: string[] | null; logo_url: string | null; badge: BrandBadge | null; book: boolean;
  review: string; passage: string | null; source_title: string | null; source_url: string | null; source_published_at: string | null; matched: boolean | null;
}

/** What the pipeline has published for one creator, each review with the passage it was taken from. Works on a hidden profile too. */
export async function getPublishedOf(db: SupabaseClient, username: string): Promise<PublishedReview[]> {
  const { data, error } = await db.rpc("seed_published_of", { who: username });
  if (error) throw new Error(`Could not load the published reviews: ${error.message}`);
  return ((data ?? []) as PublishedRow[]).map((r) => ({
    productId: r.product_id, username: r.username, creator: r.display_name, listId: r.list_id, list: r.list_name, name: r.product_name, brand: r.brand ?? undefined,
    review: r.review, passage: r.passage ?? undefined,
    source: { title: r.source_title ?? "", url: r.source_url ?? undefined, date: day(r.source_published_at) },
    url: r.product_url ?? undefined, images: r.image_urls ?? [], logo: r.logo_url ?? undefined, badge: r.badge ?? undefined, book: r.book, matched: r.matched === true,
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
