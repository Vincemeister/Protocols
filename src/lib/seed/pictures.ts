import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { logoFor, logosOf, shareLogo } from "@/lib/brands/store";
import { storeGallery, storeLogo } from "@/lib/creator/images";
import { scrapeProduct } from "@/lib/scrape";
import type { ProductDetails } from "@/lib/scrape/extract";
import type { NoPictures, PictureAnswer } from "./picture-answer";

// A curated product's pictures and brand logo, read from a page the way a
// creator's pasted link is and copied into storage. Used one product at a
// time: by /api/curation/pictures for a run of many, and by the actions
// behind the Published tab's own forms. The database refuses anyone but an
// admin, and any product of a claimed profile (seed_set_pictures).

/** How many of a product page's pictures an approved product starts with: a store's gallery, not just its first shot. */
export const PICTURES = 10;

/** Beside a first picture, a smaller one (in pixels) adds nothing: it is a colour swatch or a thumbnail (Apple's colour dots are 64 wide). */
const MIN_FURTHER = 200;

/** Who is asking: their database session, and the storage folder the files go into. */
export interface Fetcher { db: SupabaseClient; uid: string }

/** A product as it is now, on a hidden profile too (row-level security would hide it from a plain read). */
export async function readProduct(db: SupabaseClient, product: string) {
  const { data } = await db.rpc("seed_product", { product });
  const row = ((data ?? []) as { source_url: string | null; image_urls: string[]; needs_logo: boolean }[])[0];
  return row ? { url: row.source_url ?? undefined, images: row.image_urls.slice(0, 20), needsLogo: row.needs_logo } : null;
}

/**
 * Copy a page's first pictures, and the brand's logo when asked (another
 * site's logo is not the product's brand), and give them to the product.
 * Answers how many pictures it now has from that page: 0, and why, when the page could
 * not be read or gives no more than `moreThan`; the product is then left as it was.
 * `name` is the product's, to tell its pictures from others on the page.
 */
export async function picturesFromPage(me: Fetcher, product: string, url: string, { logo = true, moreThan = 0, name }: { logo?: boolean; moreThan?: number; name?: string } = {}): Promise<PictureAnswer> {
  if (!/^https?:\/\//.test(url)) return { found: 0, why: "gone" };
  // Nobody waits at a form here, so a slow shop gets longer than a creator's pasted link, and every page a
  // second try after a pause: many Shopify shops fail once and answer seconds later (seen on 26 Dec 2026).
  const read = () => scrapeProduct(url, 12_000, name).catch(() => null);
  let found = await read();
  if (!(found?.ok ? found.product.images : found?.images)?.length) {
    await new Promise((go) => setTimeout(go, 2000));
    found = (await read()) ?? found;
  }
  // The product is already named, so a page that would not open but gave a picture away (Amazon) is still good for that.
  const images = (found?.ok ? found.product.images : found?.images ?? []).slice(0, PICTURES);
  if (images.length <= moreThan) return { found: 0, why: whyNot(found) };
  const [kept, mark] = await Promise.all([
    storeGallery(me.db, me.uid, images, { further: MIN_FURTHER, book: found?.ok && found.product.kind === "book" }),
    logo && found?.ok ? brandLogo(me, product, found.product, url) : null,
  ]);
  if (!kept.length || kept.length <= moreThan) return { found: 0, why: found?.ok ? "none" : "refused" };
  const saved = await me.db.rpc("seed_set_pictures", { product, pictures: kept, logo: mark });
  if (!saved.error) return { found: kept.length };
  console.error("Pictures not saved", saved.error.message);
  return { found: 0, why: "none" };
}

function whyNot(found: Awaited<ReturnType<typeof scrapeProduct>> | null): NoPictures {
  if (!found || found.ok) return "none";
  return ({ blocked: "refused", timeout: "slow", not_found: "gone", bad_link: "gone" } as const)[found.reason];
}

/** No further page is started after this long, so that the last one ends inside the endpoint's sixty seconds. */
const LAST_START = 25_000;

/**
 * A product's pictures from its own page and, when that gives none, from the
 * other pages its candidate noted (candidates.picture_pages), one after
 * another until one does. The answer's reason is the own page's.
 */
export async function picturesFor(me: Fetcher, product: string, url: string | undefined, opts: { logo: boolean; moreThan?: number; name?: string }): Promise<PictureAnswer> {
  const start = Date.now();
  const own = url ? await picturesFromPage(me, product, url, opts) : { found: 0, why: "gone" as const };
  if (own.found) return own;
  const { data } = await me.db.rpc("seed_picture_pages", { product });
  for (const page of ((data ?? []) as string[]).filter((p) => p !== url)) {
    if (Date.now() - start > LAST_START) break;
    // Another shop's logo is not the brand's.
    const other = await picturesFromPage(me, product, page, { ...opts, logo: false });
    if (other.found) return other;
  }
  return own;
}

/**
 * The logo found on a product's page. A brand that has one already needs no
 * second copy. Found on the brand's own site, it becomes the brand's, for all
 * its products. Found elsewhere it is a retailer's (nineteen products showed a
 * shop's logo as their brand's by 2 Jan 2027): the brand's name stands in plain
 * letters until the Brands tab is given the brand's own site. Only a product
 * without a brand takes the page's logo for itself.
 */
async function brandLogo(me: Fetcher, product: string, found: ProductDetails, page: string): Promise<string | null> {
  const { data: brand } = await me.db.rpc("seed_brand_of", { product });
  if (brand?.logo_url || brand?.book) return null; // a book's "brand" is its author, who has no logo
  const logo = brand?.name ? await logoFor(brand.name, page, found) : logosOf(found).length ? { urls: logosOf(found), own: false } : null;
  if (!logo || (brand?.name && !logo.own) || (brand?.id && (await shareLogo(me.db, brand.id, logo.urls)))) return null;
  return storeLogo(me.db, me.uid, logo.urls);
}

/** Only the logo, for a product that already has its pictures (they are sent back unchanged: the database sets both together). */
export async function logoFromPage(me: Fetcher, product: string, url: string, pictures: string[]): Promise<void> {
  if (!/^https?:\/\//.test(url)) return;
  const found = await scrapeProduct(url).catch(() => null);
  if (!found?.ok) return;
  const logo = await brandLogo(me, product, found.product, url);
  if (logo) await me.db.rpc("seed_set_pictures", { product, pictures, logo });
}
