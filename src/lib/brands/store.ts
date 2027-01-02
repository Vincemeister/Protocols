import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { storeLogo } from "@/lib/creator/images";
import { scrapeProduct } from "@/lib/scrape";
import { isAppOfBrand } from "@/lib/scrape/apps";
import type { ProductDetails } from "@/lib/scrape/extract";
import { isAppStore, isBrandSite } from "./site";

// Shared brand logos (supabase/migrations/20261224100000_brands.sql). The
// database lets only an admin write them; these are called from the curation
// actions.

/** The storage folder shared logos live in; nobody's own, so no account deletion empties it. */
const FOLDER = "brands";

/** Copy a found logo (the first of these addresses that gives one) into the shared folder and give it to the brand. Answers whether it was saved. */
export async function shareLogo(db: SupabaseClient, brand: string, found: string[]): Promise<boolean> {
  const { data: before } = await db.from("brands").select("logo_url").eq("id", brand).maybeSingle<{ logo_url: string | null }>();
  const logo = await storeLogo(db, FOLDER, found);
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

/** Where a page has its logo; one found elsewhere (an app's) has no list. */
export const logosOf = (found: ProductDetails) => found.logos ?? (found.logo ? [found.logo] : []);

/**
 * The logo a page gives for a brand, and whether it is the brand's own rather
 * than a retailer's. An app's page in a store has no logo but an icon: that is
 * the brand's when app and brand are one (Calm), and otherwise the maker's own
 * site is asked, when it is the brand's.
 */
export async function logoFor(brand: string, page: string, found: ProductDetails): Promise<{ urls: string[]; own: boolean } | null> {
  const icon = found.icon && isAppOfBrand(brand, found.name) ? { urls: [found.icon], own: true } : null;
  const logos = logosOf(found);
  if (!isAppStore(page)) return logos.length ? { urls: logos, own: isBrandSite(brand, page) } : icon;
  if (icon) return icon;
  if (!isBrandSite(brand, found.maker)) return null;
  const home = await scrapeProduct(found.maker!).catch(() => null);
  const onSite = home?.ok ? logosOf(home.product) : [];
  return onSite.length ? { urls: onSite, own: true } : null;
}

/** Read a page and share the logo it shows. */
export async function shareLogoFromPage(db: SupabaseClient, brand: string, url: string): Promise<boolean> {
  const found = await scrapeProduct(url).catch(() => null);
  if (!found?.ok) return false;
  const { data } = await db.from("brands").select("name").eq("id", brand).maybeSingle<{ name: string }>();
  const logo = data ? await logoFor(data.name, url, found.product) : null;
  return Boolean(logo && (await shareLogo(db, brand, logo.urls)));
}
