import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { MIN_LOGO, storeImageFromUrl } from "@/lib/creator/images";
import { scrapeProduct } from "@/lib/scrape";

// Shared brand logos (supabase/migrations/20261224100000_brands.sql). The
// database lets only an admin write them; these are called from the curation
// actions.

/** The storage folder shared logos live in; nobody's own, so no account deletion empties it. */
const FOLDER = "brands";

/** Copy a found logo into the shared folder and give it to the brand. Answers whether it was saved. */
export async function shareLogo(db: SupabaseClient, brand: string, found: string): Promise<boolean> {
  const { data: before } = await db.from("brands").select("logo_url").eq("id", brand).maybeSingle<{ logo_url: string | null }>();
  const logo = await storeImageFromUrl(db, FOLDER, found, MIN_LOGO);
  if (!logo) return false;
  const { data, error } = await db.from("brands").update({ logo_url: logo }).eq("id", brand).select("id");
  const saved = !error && Boolean(data?.length);
  // Whichever file is not shown any more goes.
  await forgetLogo(db, saved ? before?.logo_url : logo);
  return saved;
}

/** Remove a logo file nobody shows any more; only ever one from the shared folder. */
export async function forgetLogo(db: SupabaseClient, address: string | null | undefined) {
  const file = address?.match(/\/images\/(brands\/[\w-]+\.[a-z]+)$/)?.[1];
  if (file) await db.storage.from("images").remove([file]).catch(() => undefined);
}

/** Read a page and share the logo it shows. */
export async function shareLogoFromPage(db: SupabaseClient, brand: string, url: string): Promise<boolean> {
  const found = await scrapeProduct(url).catch(() => null);
  return Boolean(found?.ok && found.product.logo && (await shareLogo(db, brand, found.product.logo)));
}
