import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shortDate } from "@/lib/format";
import { sortDeals, type DealRow, type DealsView } from "./attention";

// What the weekly check found, for the Deals tab. The database answers only an admin.

/** Undefined while the database has no deal check yet. */
export async function getDeals(db: SupabaseClient): Promise<DealsView | undefined> {
  const [deals, feeds] = await Promise.all([db.rpc("seed_deals"), db.rpc("seed_deal_feeds")]);
  if (deals.error || feeds.error) return;
  const read = (feeds.data ?? []) as { display_name: string; has_feed: boolean; tried_at: string | null; problem: string | null }[];
  const rows = (deals.data ?? []) as DealRow[];
  const last = [...read.map((f) => f.tried_at), ...rows.map((r) => r.checked_at)].filter((at): at is string => Boolean(at)).sort().at(-1);
  return {
    ...sortDeals(rows, new Date()), lastRun: last && shortDate(last),
    unreadFeeds: read.filter((f) => f.problem).map((f) => f.display_name),
  };
}
