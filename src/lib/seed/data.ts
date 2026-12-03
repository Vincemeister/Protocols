import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// The curation queue (seed pipeline): what the extraction proposed for a
// curated profile, waiting for a person to approve or reject it. Read through
// functions that answer only to an admin (supabase/migrations/20261203000200_seed_admin.sql).

export interface QueuedCandidate {
  id: string; profileId: string; username: string; creator: string;
  name: string; brand?: string; url?: string; category?: string; speaker: "creator" | "sponsor_read";
  quote: string; hint?: string; code?: string; codeTerms?: string; confidence?: number;
  source: { title: string; url?: string; date?: string };
}
export interface CurationList { id: string; profileId: string; name: string }

interface QueueRow {
  id: string; profile_id: string; username: string; display_name: string; product_name: string; brand: string | null; product_url: string | null;
  category: string | null; speaker: string; quote: string; quote_start_hint: string | null; code: string | null; code_terms: string | null;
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
      name: c.product_name, brand: c.brand ?? undefined, url: c.product_url ?? undefined, category: c.category ?? undefined,
      speaker: c.speaker === "sponsor_read" ? "sponsor_read" : "creator",
      quote: c.quote, hint: c.quote_start_hint ?? undefined, code: c.code ?? undefined, codeTerms: c.code_terms ?? undefined,
      confidence: c.confidence ?? undefined,
      source: {
        title: c.source_title, url: c.source_url ?? undefined,
        date: c.source_published_at ? new Date(c.source_published_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : undefined,
      },
    })),
    lists: ((lists.data ?? []) as { id: string; profile_id: string; name: string }[]).map((l) => ({ id: l.id, profileId: l.profile_id, name: l.name })),
  };
}

/** The list a candidate most likely belongs in: the one named like its category, else the profile's first. */
export function suggestedList(candidate: { profileId: string; category?: string }, lists: CurationList[]) {
  const own = lists.filter((l) => l.profileId === candidate.profileId);
  const named = candidate.category ? own.find((l) => l.name.toLowerCase() === candidate.category!.toLowerCase()) : undefined;
  return (named ?? own[0])?.id;
}
