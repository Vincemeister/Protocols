// Whether a page belongs to the brand, so that a logo found there may stand
// for the brand everywhere. A marketplace or a retailer shows its own logo;
// putting that on every product of the brand would be wrong many times over.

/** Marketplaces: their pages show the shop's logo, never the brand's. */
const MARKETPLACE = /(^|\.)(amazon\.[a-z.]+|a\.co|amzn\.to|ebay\.[a-z.]+|etsy\.com|aliexpress\.com|tokopedia\.com|shopee\.[a-z.]+|lazada\.[a-z.]+|walmart\.com|target\.com|bestbuy\.com)$/i;

/** Letters and digits only, accents dropped: "RØDE" → "rode". The database has the same rule (private.brand_letters). */
const letters = (value: string) =>
  value.toLowerCase().replace(/ø/g, "o").normalize("NFD").replace(/[^a-z0-9]/g, "");

/** The brand's name is in the page's address: livemomentous.com for Momentous, eightsleep.com for Eight Sleep. */
export function isBrandSite(brand: string, page: string | null | undefined): boolean {
  let host: string;
  try {
    host = new URL(page ?? "").hostname;
  } catch {
    return false;
  }
  const name = letters(brand);
  if (name.length < 3) return false;
  // Amazon's own products are on Amazon, where the shop's logo is the brand's.
  return letters(host.replace(/\.[^.]+$/, "")).includes(name);
}

/** An app's page in a store. Its icon may be the brand's logo; the server decides, by the app's name (logoFor in store.ts). */
export const isAppStore = (page: string) => /^https?:\/\/((apps|itunes)\.apple\.com|play\.google\.com)\//i.test(page);

/** Where to look for a brand's logo first: its own site among its products' pages, then its app in a store, else any page that is not a marketplace's. */
export function brandPage(brand: string, pages: string[]): { url: string; own: boolean } | undefined {
  const own = pages.find((p) => isBrandSite(brand, p));
  if (own) return { url: own, own: true };
  const app = pages.find(isAppStore);
  if (app) return { url: app, own: true };
  const other = pages.find((p) => {
    try { return !MARKETPLACE.test(new URL(p).hostname); } catch { return false; }
  });
  return other ? { url: other, own: false } : undefined;
}
