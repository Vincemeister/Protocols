import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DealChange, StoredDeal } from "./deal-form";

// Reading and writing a product's deal as its owner. Row-level security says
// whose it is; what the weekly check found is not theirs to write
// (20261229120100_deal_checks_claimed.sql).

export const DEAL_COLUMNS = "code, link, benefit_text, last_seen_at, ends_on, limited";

/** Null when the product has none; undefined when that could not be asked: then nothing may be written over it. */
export async function readDeal(db: SupabaseClient, productId: string): Promise<StoredDeal | null | undefined> {
  const { data, error } = await db.from("referral_codes").select(DEAL_COLUMNS).eq("product_id", productId).maybeSingle<StoredDeal>();
  return error ? undefined : data;
}

/** False when it could not be saved. */
export async function writeDeal(db: SupabaseClient, productId: string, before: StoredDeal | null, change: DealChange): Promise<boolean> {
  if ("remove" in change) return !(await db.from("referral_codes").delete().eq("product_id", productId)).error;
  if (!("values" in change)) return true;
  if (!before) return !(await db.from("referral_codes").insert({ product_id: productId, ...change.values })).error;
  const { data, error } = await db.from("referral_codes").update(change.values).eq("product_id", productId).select("product_id");
  return !error && data.length === 1; // somebody else's row is not refused, only not found
}
