import "server-only";
import {
  amazonAsin, amazonPictures, appStoreLookupUrl, extractProduct, fromAmazonAddress, fromAppStoreJson, fromGoogleBooks, fromOpenLibrary, fromShopifyJson,
  googleBooksUrl, isAmazon, isIsbn10, normaliseUrl, openLibraryUrl, shopifyJsonUrl, type BookFacts, type ProductDetails,
} from "./extract";
import { fromSteamJson, isAppOfPage, linkedAppId, macPageUrl, macPictures, steamDetailsUrl } from "./apps";
import { isMostlyGround } from "./plain";
import { imageSize } from "@/lib/creator/image-size";
import { FetchError, safeFetch, type SafeResponse } from "./safe-fetch";
import { serviceFor, type Marketplace } from "./services";

export type ScrapeResult =
  | { ok: true; product: ProductDetails }
  /** `images`: pictures that could still be found for a page that could not be read (Amazon's main picture, by the number in the address). */
  | { ok: false; reason: "bad_link" | "blocked" | "not_found" | "timeout"; images?: string[] };

const text = (bytes: Uint8Array) => new TextDecoder("utf-8", { fatal: false }).decode(bytes);

// How link previews in chat apps introduce themselves. Some shops that turn
// an unknown server away still answer these, because they want their links to
// unfurl. Tried alongside the ordinary request, never instead of it.
const PREVIEW_AGENT = { "user-agent": "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)" };

/** The most of a page that is read: shops built with React carry their gallery in data at the end of pages of several megabytes. */
const MAX_PAGE = 5_000_000;

/**
 * Paste a link, get the product (C4). Always answers within `budgetMs`
 * (8 seconds, build brief section 2) or fails cleanly so the screen can offer
 * the manual path. `known` is the name the product already has here (a curated one).
 */
export async function scrapeProduct(input: string, budgetMs = 8000, known?: string): Promise<ScrapeResult> {
  const address = normaliseUrl(input);
  if (!address) return { ok: false, reason: "bad_link" };

  const deadline = AbortSignal.timeout(budgetMs);
  const get = (url: string, accept: string, maxBytes: number, headers?: Record<string, string>) => safeFetch(url, { signal: deadline, accept, maxBytes, headers });
  const json = async (url: string, headers?: Record<string, string>) => {
    const res = await get(url, "application/json", 500_000, headers).catch(() => null);
    return res && res.status === 200 ? text(res.body) : null;
  };
  /**
   * The marketplaces' data services (Amazon, Tokopedia, Shopee, Lazada), when
   * a key is set: the dependable route to shops that turn servers away, as in
   * the first Favolist. Each marketplace is asked once, and never for longer
   * than `ms`, so a slow service still leaves time for the page itself.
   */
  const asked = new Set<Marketplace>();
  const viaService = async (url: string, ms: number): Promise<ProductDetails | null> => {
    const key = process.env.RAPIDAPI_KEY;
    const call = key ? serviceFor(url) : null;
    if (!key || !call || asked.has(call.marketplace)) return null;
    asked.add(call.marketplace);
    const res = await safeFetch(call.url, {
      signal: AbortSignal.any([deadline, AbortSignal.timeout(ms)]), accept: "application/json", maxBytes: 1_000_000, post: call.body,
      headers: { "x-rapidapi-key": key, "x-rapidapi-host": call.host },
    }).catch(() => null);
    return res && res.status === 200 ? call.read(text(res.body)) : null;
  };
  /** The public book catalogues, asked by ISBN: Google Books first, Open Library when it has nothing. */
  const book = async (isbn: string): Promise<BookFacts | null> => {
    const google = await json(googleBooksUrl(isbn));
    const found = google ? fromGoogleBooks(google) : null;
    if (found) return found;
    const open = await json(openLibraryUrl(isbn));
    return open ? fromOpenLibrary(open) : null;
  };

  /**
   * A book pieced together from its address has up to three pictures, and all
   * are its cover: the first that is really there is the one shown. When none
   * could be looked at in time, all are handed on and storing them will tell.
   */
  const oneCover = async (covers: string[]) => {
    if (covers.length < 2) return covers;
    const there = await Promise.all(covers.map(async (cover) => {
      const res = await safeFetch(cover, { signal: AbortSignal.any([deadline, AbortSignal.timeout(3000)]), accept: "image/*", maxBytes: 8_000_000 }).catch(() => null);
      const size = res?.status === 200 ? imageSize(res.body) : null;
      return Boolean(size && Math.min(size.width, size.height) >= 200);
    }));
    const first = covers.find((_, i) => there[i]);
    return first ? [first] : covers;
  };

  /** An App Store app: Apple's lookup, and beside it the store page for the Mac's screenshots, which it can do without. */
  const appStore = async (lookup: string, pageUrl: string) => {
    const [body, page] = await Promise.all([
      json(lookup),
      safeFetch(macPageUrl(lookup), { signal: AbortSignal.any([deadline, AbortSignal.timeout(4000)]), accept: "text/html", maxBytes: 4_000_000 }).catch(() => null),
    ]);
    return body ? fromAppStoreJson(body, pageUrl, page?.status === 200 ? macPictures(text(page.body)) : []) : null;
  };

  /**
   * An app's or a service's own website shows one picture to share, if any.
   * When it points to its app, the App Store's screenshots follow that
   * picture, or go before it when it is only a logo on an empty ground.
   */
  const withAppPictures = async (product: ProductDetails, html: string): Promise<ProductDetails> => {
    const id = product.images.length > 1 || product.kind || product.domain === "play.google.com" ? null : linkedAppId(html);
    const app = id ? await appStore(`https://itunes.apple.com/lookup?id=${id}`, product.url) : null;
    if (!app?.icon || app.images[0] === app.icon || !isAppOfPage(app.name, product)) return product;
    const [own] = product.images;
    const shown = own ? await safeFetch(own, { signal: AbortSignal.any([deadline, AbortSignal.timeout(2500)]), accept: "image/*", maxBytes: 8_000_000 }).catch(() => null) : null;
    const logoOnly = Boolean(shown && shown.status === 200 && (await isMostlyGround(shown.body)));
    return { ...product, images: logoOnly ? [...app.images, own] : [...product.images, ...app.images], icon: app.icon, logo: product.logo ?? app.logo };
  };

  try {
    // Apple's lookup API is the dependable source for App Store links.
    const lookup = appStoreLookupUrl(address);
    if (lookup) {
      const app = await appStore(lookup, address);
      if (app) return { ok: true, product: app };
    }

    // Steam's own data: its page may ask for a visitor's age first, and gives one picture.
    const steam = steamDetailsUrl(address);
    if (steam) {
      const body = await json(steam);
      const game = body ? fromSteamJson(body) : null;
      if (game) return { ok: true, product: { ...game, domain: "store.steampowered.com" } };
    }

    // A marketplace with a data-service key: ask the service first.
    const served = await viaService(address, 5000);
    if (served) return { ok: true, product: served };

    // The page itself; as a link preview would ask for it; and, when the
    // address looks like a Shopify product, its JSON twin. Side by side.
    const shopify = shopifyJsonUrl(address);
    const asinAtStart = isAmazon(address) ? amazonAsin(address) : null;
    const [page, preview, shopJson, bookAtStart] = await Promise.allSettled([
      get(address, "text/html,application/xhtml+xml", MAX_PAGE),
      get(address, "text/html,application/xhtml+xml", MAX_PAGE, PREVIEW_AGENT),
      shopify ? get(shopify, "application/json", 500_000) : Promise.reject(new Error("not shopify")),
      asinAtStart && isIsbn10(asinAtStart) ? book(asinAtStart) : Promise.resolve(null),
    ]);

    // Not checked by its content type: Shopify labels this file text/javascript, not JSON. A page that is no product does not parse.
    let fromJson = shopJson.status === "fulfilled" && shopJson.value.status === 200
      ? fromShopifyJson(text(shopJson.value.body), address)
      : null;

    const read = (res: PromiseSettledResult<SafeResponse>) =>
      res.status === "fulfilled" && res.value.status < 400 ? extractProduct(text(res.value.body), res.value.url, known) : null;
    // What a link preview is shown is used when a browser is shown nothing, or a page without pictures.
    const asBrowser = read(page), asPreview = asBrowser?.images.length ? null : read(preview);
    const fromPage = asPreview?.images.length ? asPreview : asBrowser ?? asPreview;

    // A Shopify shop reached by another address (a referral link, a short link, a collection
    // page) still has its product's JSON twin, with the shop's whole gallery in order: ask for
    // it once the page has said, by its canonical address, which product it is.
    const pageText = page.status === "fulfilled" && page.value.status < 400 ? text(page.value.body) : "";
    const lateShopify = !fromJson && fromPage && /cdn\.shopify\.com|\/cdn\/shop\/|Shopify\.shop\b/.test(pageText) ? shopifyJsonUrl(fromPage.url) : null;
    if (lateShopify && lateShopify !== shopify) {
      const body = await json(lateShopify);
      fromJson = body ? fromShopifyJson(body, fromPage!.url) : null;
    }

    if (fromJson) {
      // Shopify's JSON has the cleanest name, vendor and full picture set; the page adds its canonical address and the logo.
      return { ok: true, product: { ...fromJson, url: fromPage?.url ?? fromJson.url, images: fromJson.images.length > 1 || !fromPage || fromPage.images.length < 2 ? (fromJson.images.length ? fromJson.images : fromPage?.images ?? []) : fromPage.images, logo: fromPage?.logo, logos: fromPage?.logos } };
    }
    // A short link (a.co, shp.ee, tokopedia.link) has by now led to the real
    // address; if that is a marketplace the service has not been asked about, ask.
    const landed = [page, preview].flatMap((r) => (r.status === "fulfilled" ? [r.value.url] : []));
    if (!fromJson && !(fromPage && fromPage.images.length > 1)) {
      for (const url of landed) {
        const late = await viaService(url, 3000);
        if (late) return { ok: true, product: late };
      }
    }

    if (fromPage) {
      // A book's catalogue entry fills what the shop page left out (the author, a cover).
      const facts = bookAtStart.status === "fulfilled" ? bookAtStart.value : null;
      if (facts && isAmazon(fromPage.url)) {
        return { ok: true, product: { ...fromPage, brand: facts.author ?? fromPage.brand, images: fromPage.images.length ? fromPage.images : facts.images, kind: "book" } };
      }
      return { ok: true, product: await withAppPictures(fromPage, pageText) };
    }

    // Amazon turned us away, and no service answered. The address alone
    // (the one a short link led to, if it was one) still gives a name and a picture.
    const amazonUrls = [...landed, address].filter(isAmazon);
    const amazonUrl = amazonUrls.find((u) => amazonAsin(u)) ?? amazonUrls[0] ?? null;
    if (amazonUrl) {
      const asin = amazonAsin(amazonUrl);
      // A short link (amzn.to) or one full of tracking may be refused where the product's plain address is not.
      const own = asin ? `${new URL(amazonUrl).origin}/dp/${asin}` : null;
      if (own && own !== address) {
        const res = await get(own, "text/html,application/xhtml+xml", MAX_PAGE).catch(() => null);
        const product = res && res.status < 400 ? extractProduct(text(res.body), res.url) : null;
        if (product?.images.length) return { ok: true, product };
      }
      const facts = bookAtStart.status === "fulfilled" && bookAtStart.value ? bookAtStart.value : asin && isIsbn10(asin) && asin !== asinAtStart ? await book(asin).catch(() => null) : null;
      const pieced = fromAmazonAddress(amazonUrl, facts);
      if (pieced) return { ok: true, product: { ...pieced, images: await oneCover(pieced.images) } };
      // An address with only the number in it ("/dp/B0…") gives no name, but the picture is still found by that number.
      const images = await oneCover(amazonPictures(amazonUrl));
      return { ok: false, reason: "blocked", ...(images.length ? { images } : {}) };
    }

    if (page.status === "rejected") throw page.reason;
    return { ok: false, reason: [401, 403, 429, 503].includes(page.value.status) || /captcha|robot/i.test(text(page.value.body).slice(0, 4000)) ? "blocked" : "not_found" };
  } catch (e) {
    if (e instanceof FetchError) {
      if (e.kind === "timeout") return { ok: false, reason: "timeout" };
      if (e.kind === "blocked") return { ok: false, reason: "bad_link" };
      // A shop that hangs up instead of answering is turning the server away.
      if (e.kind === "failed") return { ok: false, reason: "blocked" };
      return { ok: false, reason: "not_found" };
    }
    return { ok: false, reason: deadline.aborted ? "timeout" : "not_found" };
  }
}
