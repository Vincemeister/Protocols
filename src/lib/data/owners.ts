import type { SupabaseClient } from "@supabase/supabase-js";

// Whose pages show a product, for refreshing those and no others
// (refresh.ts). Read as the signed-in user, so a hidden creator's products
// answer nothing: there is no public page of theirs to refresh.

/** How many ids go into one question: they travel in its address, which has a limit. */
const AT_ONCE = 100;

async function inParts(ids: string[], ask: (part: string[]) => PromiseLike<{ data: unknown[] | null; error: unknown }>) {
  const parts = Array.from({ length: Math.ceil(ids.length / AT_ONCE) }, (_, i) => ids.slice(i * AT_ONCE, (i + 1) * AT_ONCE));
  const answers = await Promise.all(parts.map(ask));
  return answers.some((a) => a.error) ? null : answers.flatMap((a) => a.data ?? []);
}

/**
 * The creators of these products, and of every copy of them: curated copies of
 * one product share their pictures. Null when it could not be asked.
 */
export async function ownersOfProducts(db: SupabaseClient, products: string[]): Promise<string[] | null> {
  const own = (await inParts([...new Set(products)], (part) => db.from("products").select("owner_id, item_id").in("id", part))) as { owner_id: string; item_id: string | null }[] | null;
  if (!own) return null;
  const items = [...new Set(own.flatMap((p) => p.item_id ?? []))];
  const copies = (await inParts(items, (part) => db.from("products").select("owner_id").in("item_id", part))) as { owner_id: string }[] | null;
  return copies && [...new Set([...own, ...copies].map((p) => p.owner_id))];
}

/** The creators with a product of this brand, which all show its logo. Null when it could not be asked. */
export async function ownersOfBrand(db: SupabaseClient, brand: string): Promise<string[] | null> {
  const { data, error } = await db.from("products").select("owner_id").eq("brand_id", brand);
  return error ? null : [...new Set((data as { owner_id: string }[]).map((p) => p.owner_id))];
}
