// Reads a product out of a web page: name, brand, pictures, canonical link.
// Pure functions over strings (no network), unit-tested in tests/extract.test.ts.
//
// Order of trust (build brief, section 2): JSON-LD Product data, then Open
// Graph / Twitter tags, then site-specific markup (Amazon), then <title>.
// Regular expressions rather than an HTML parser: we only need <meta>, <title>
// and <script type="application/ld+json">, and it keeps the server route small.

import { appStorePictures, isAppOfBrand, playPictures } from "./apps";
import { pageGallery } from "./gallery";
import { attributes, decodeEntities } from "./markup";
import { headerLogos } from "./site-logo";

export { decodeEntities };

export interface ProductDetails {
  name: string;
  brand?: string;
  /** Absolute https addresses, best first, at most twenty: a product can show many pictures. */
  images: string[];
  /** The address to keep: the page's canonical link when it has one. */
  url: string;
  /** "peakdesign.com" */
  domain: string;
  /** The brand's own logo or the shop's icon, when the page offers one (never for a marketplace, which is not the brand). */
  logo?: string;
  /** Every place the page may have the logo in, best first, `logo` among them: also SVG files and drawings (data: addresses), which are turned into a picture when stored. */
  logos?: string[];
  /** An app's own icon. A logo at most, never a picture of the product; `logo` has it too when the app and its maker are one. */
  icon?: string;
  /** The site of the company behind an app, as its store gives it. */
  maker?: string;
  /** A book's "brand" is its author; the form labels the field accordingly. */
  kind?: "book";
  /** True when the page itself could not be read and this was pieced together from the address (Amazon). The form says so. */
  partial?: boolean;
}

/** Entities decoded, runs of whitespace folded to one space. */
export const clean = (text: string | undefined | null) => (text ? decodeEntities(text).replace(/\s+/g, " ").trim() : "");

/** "www.peakdesign.com" → "peakdesign.com" */
export function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^(www|m|smile)\./, "");
  } catch {
    return "";
  }
}

/** Every <meta property|name|itemprop="…" content="…">, keys lower-cased; a key may repeat (og:image). */
export function metaTags(html: string) {
  const out = new Map<string, string[]>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    const key = (a.property || a.name || a.itemprop || "").toLowerCase();
    const value = clean(a.content);
    if (!key || !value) continue;
    out.set(key, [...(out.get(key) ?? []), value]);
  }
  return out;
}

type Json = Record<string, unknown>;

/** Every object inside the page's JSON-LD blocks, @graph and arrays flattened. */
export function jsonLd(html: string): Json[] {
  const found: Json[] = [];
  const walk = (node: unknown, depth = 0) => {
    if (!node || depth > 6) return;
    if (Array.isArray(node)) return node.forEach((n) => walk(n, depth + 1));
    if (typeof node !== "object") return;
    const obj = node as Json;
    found.push(obj);
    if (obj["@graph"]) walk(obj["@graph"], depth + 1);
    if (obj.mainEntity) walk(obj.mainEntity, depth + 1);
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1].trim()));
    } catch {
      // Broken JSON-LD is common; the other sources still apply.
    }
  }
  return found;
}

const typesOf = (obj: Json) => ([] as unknown[]).concat(obj["@type"] ?? []).map((t) => String(t).toLowerCase());
const PRODUCT_TYPES = ["product", "productgroup", "softwareapplication", "mobileapplication", "webapplication", "book", "videogame", "course"];

function textOf(value: unknown): string {
  if (typeof value === "string") return clean(value);
  if (Array.isArray(value)) return textOf(value[0]);
  if (value && typeof value === "object") return textOf((value as Json).name);
  return "";
}

function imagesOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(imagesOf);
  if (value && typeof value === "object") return imagesOf((value as Json).url ?? (value as Json).contentUrl);
  return [];
}

/** Files a page shows that are never a picture of the product. */
const NOT_A_PICTURE = /(^|[/_.-])(placeholder|spacer|sprite|blank|pixel|loading|lazy-?load)([/_.-]|$)/i;

/** A site's own logo, by its file name ("logo.png", "RFA-LOGO-1200x628.jpg"). Shops set it as the sharing picture of pages that have none. */
const SITE_LOGO = /(^|[_.-])logo([_.-][^/]*)?\.[a-z]+$/i;
const isSiteLogo = (address: string) => SITE_LOGO.test(address.split(/[?#]/)[0].split("/").pop() ?? "");

/**
 * The large version of a picture a shop serves at many sizes, asked for at a
 * sensible size: a store's gallery picture rather than its thumbnail, and
 * never a 6000px original that would be slow to copy.
 * - Shopify (cdn.shopify.com, or a shop's own /cdn/shop/): the size goes in
 *   the name ("_300x300", "_grande") or the query; `width=1600` asks for it.
 * - WordPress / WooCommerce: "-300x300.jpg" is a thumbnail of ".jpg".
 */
export function largeVersion(url: URL) {
  const out = new URL(url);
  if (out.hostname === "cdn.shopify.com" || out.pathname.includes("/cdn/shop/")) {
    out.pathname = out.pathname.replace(/_(\d+x\d*|x\d+|pico|icon|thumb|small|compact|medium|large|grande|original|master)(_crop_[a-z]+)?(@\dx)?(?=\.[a-z]+$)/i, "");
    for (const key of ["width", "height", "crop", "w", "h"]) out.searchParams.delete(key);
    out.searchParams.set("width", "1600");
  } else if (out.pathname.includes("/wp-content/uploads/")) {
    out.pathname = out.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.(jpe?g|png|webp)$)/i, "");
  }
  return out;
}

/**
 * A shop's own product gallery, from the markup its theme writes, for pages
 * whose structured data names one picture only:
 * - WooCommerce: every gallery picture carries `data-large_image`.
 * - Zoomable galleries (many themes): `data-zoom-image`.
 * - Shopify themes: the product as JSON in `<script data-product-json>` or
 *   `id="ProductJson-…"`, with its `images` (or `media`) in the shop's order.
 */
export function galleryImages(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/\sdata-(?:large_image|zoom-image)\s*=\s*["']([^"']+)["']/gi)) out.push(m[1]);
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/data-product-json|id=["']?ProductJson/i.test(m[1])) continue;
    try {
      const p = JSON.parse(m[2]) as { images?: unknown[]; media?: { src?: string; preview_image?: { src?: string }; media_type?: string }[] };
      const fromMedia = (p.media ?? []).filter((x) => !x.media_type || x.media_type === "image").map((x) => x.src ?? x.preview_image?.src ?? "");
      out.push(...(fromMedia.length ? fromMedia : (p.images ?? []).map((x) => (typeof x === "string" ? x : String((x as Json)?.src ?? "")))));
    } catch {
      // a theme's script that is not plain JSON
    }
  }
  // Some sites number their zoomable pictures in the same attribute (Oppo: data-zoom-image="0"); a number is no address.
  return out.filter((address) => /[/.]/.test(address));
}

/** Absolute https addresses, in order, without repeats, data: links or tracking pixels. */
export function tidyImages(candidates: string[], base: string, max = 20) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    let url: URL;
    try {
      url = new URL(decodeEntities(raw.trim()), base);
    } catch {
      continue;
    }
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:") continue;
    if (/\.(svg|ico)(\?|$)/i.test(url.pathname)) continue;
    if (NOT_A_PICTURE.test(url.pathname)) continue;
    url = largeVersion(url);
    const key = url.origin + url.pathname;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url.toString());
    if (out.length === max) break;
  }
  return out;
}

/** "Everyday Sling 6L | Peak Design" → "Everyday Sling 6L" when the tail is the site's own name. */
export function stripSiteName(title: string, siteNames: string[]) {
  const names = siteNames.map((s) => s.toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean);
  const parts = title.split(/\s+[|–—·:-]\s+/);
  if (parts.length < 2) return title;
  const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  // The tail may carry extra words ("Peak Design Official Site"); the head must be the site name itself,
  // or "Sony WH-1000XM5 - Black" would lose its product name.
  const matches = (s: string, loose: boolean) => {
    const q = squash(s);
    return q.length > 2 && names.some((n) => n === q || n.startsWith(q) || (loose && (q.startsWith(n) || q.endsWith(n))));
  };
  if (matches(parts[parts.length - 1], true)) return parts.slice(0, -1).join(" – ");
  if (matches(parts[0], false)) return parts.slice(1).join(" – ");
  return title;
}

/** Amazon keeps the good data in its own markup rather than in tags. */
function amazon(html: string) {
  const title = clean(html.match(/<span[^>]*id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i)?.[1]);
  const byline = clean(html.match(/<a[^>]*id=["']bylineInfo["'][^>]*>([\s\S]*?)<\/a>/i)?.[1]);
  const brand = byline.replace(/^Visit the\s+/i, "").replace(/\s+Store$/i, "").replace(/^Brand:\s*/i, "");
  // Amazon serves one picture at many sizes: ".../I/71abc._AC_SX679_.jpg". Without the size part it is
  // the full picture, and the same picture always has the same address, so repeats fall away.
  const fullSize = (url: string) => url.replace(/(\/images\/I\/[^./]+)\.[^/]*?(\.(?:jpe?g|png|webp))$/i, "$1$2");
  const found: string[] = [];
  const hires = html.match(/data-old-hires=["']([^"']+)["']/i)?.[1];
  if (hires) found.push(hires);
  // The gallery, from the page's own script: one entry per picture, its "hiRes" address or, without one, its "large" one.
  // (Never both: Amazon files the two sizes of one picture under different names, so both would show it twice.)
  for (const m of html.matchAll(/"hiRes"\s*:\s*(?:"(https:[^"]+)"|null)[^{}]*?"large"\s*:\s*"(https:[^"]+)"/g)) found.push(m[1] ?? m[2]);
  // The main picture's size table is the last resort, and only its largest entry: the rest are the same picture, smaller.
  const dynamic = found.length ? undefined : html.match(/data-a-dynamic-image=["']([^"']+)["']/i)?.[1];
  if (dynamic) {
    try {
      const sizes = JSON.parse(decodeEntities(dynamic)) as Record<string, [number, number]>;
      const largest = Object.entries(sizes).sort((a, b) => b[1][0] - a[1][0])[0]?.[0];
      if (largest) found.push(largest);
    } catch {
      // ignore
    }
  }
  const images = [...new Set(found.map((url) => fullSize(url.replace(/\\\//g, "/"))))];
  return { title, brand, images };
}

/** What a "prove you are human" page says instead of the product. */
const WALL = /validateCaptcha|api-services-support@amazon|Enter the characters you see|Type the characters you see|automated access to Amazon data|captcha-delivery\.com|px-captcha|cf-challenge|cf_chl_opt|Checking your browser before|Pardon Our Interruption|unusual traffic from your (computer )?network/i;

/** True when the page is a robot check rather than content. */
export function isWall(html: string) {
  return WALL.test(html);
}

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** An address as it can be fetched, or null for what is no address (or a favicon file no browser draws large). */
function logoAddress(raw: string, base: string) {
  if (raw.startsWith("data:image/svg+xml")) return raw;
  try {
    const url = new URL(decodeEntities(raw.trim()), base);
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" && !/\.ico$/i.test(url.pathname) ? largeVersion(url).toString() : null;
  } catch {
    return null;
  }
}

/** Where the page has the brand's logo, best first: named in its data, in its head row, or failing both its own icon, the largest first. */
function findLogos(html: string, meta: Map<string, string[]>, ld: Json[], product: Json | undefined, pageUrl: string) {
  const fromLd = (obj: Json | undefined) => (obj ? imagesOf(obj.logo) : []);
  const brand = product && typeof product.brand === "object" && !Array.isArray(product.brand) ? (product.brand as Json) : undefined;
  const org = ld.find((o) => typesOf(o).some((t) => t === "organization" || t === "brand" || t === "onlinestore" || t === "store" || t === "corporation"));
  const icons: { href: string; size: number }[] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    const rel = (a.rel ?? "").toLowerCase();
    if (!a.href || !/(^|\s)(apple-touch-icon(-precomposed)?|icon)(\s|$)/.test(rel)) continue;
    // Shopify serves its icon at any size asked for, whatever small one the page names.
    const size = Number((a.sizes ?? "").match(/(\d+)x\d+/)?.[1] ?? (rel.includes("apple-touch-icon") ? 180 : /cdn\.shopify\.com|\/cdn\/shop\//.test(a.href) ? 100 : 0));
    if (size >= 64) icons.push({ href: a.href, size });
  }
  icons.sort((a, b) => b.size - a.size);
  const found = [...fromLd(brand), ...fromLd(org), ...headerLogos(html, pageUrl), ...(meta.get("og:logo") ?? []), ...icons.map((i) => i.href)];
  return [...new Set(found.map((raw) => logoAddress(raw, pageUrl)).filter((url): url is string => Boolean(url)))].slice(0, 6);
}

/** Marketplaces and app stores: the site is not the brand. */
const NOT_A_BRAND = /(^|\.)(amazon\.[a-z.]+|ebay\.[a-z.]+|etsy\.com|aliexpress\.com|tokopedia\.com|shopee\.[a-z.]+|lazada\.[a-z.]+|walmart\.com|target\.com|bestbuy\.com|apple\.com|google\.com|youtube\.com)$/;

/**
 * Reads the product out of a page. Returns null when the page has no usable
 * name (a blocked page, a captcha, an empty shell rendered by JavaScript).
 * `known`: what the product is already called here, when it is; it helps to
 * tell its pictures from the page's others.
 */
export function extractProduct(html: string, pageUrl: string, known?: string): ProductDetails | null {
  if (isWall(html)) return null;
  const meta = metaTags(html);
  const first = (key: string) => meta.get(key)?.[0] ?? "";
  const ld = jsonLd(html);
  const product = ld.find((o) => typesOf(o).some((t) => PRODUCT_TYPES.includes(t)));
  const host = domainOf(pageUrl);
  const isAmazon = /(^|\.)amazon\.[a-z.]+$/.test(host);
  const amz = isAmazon ? amazon(html) : null;

  const siteName = first("og:site_name") || first("application-name");
  const pageTitle = clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
  const siteNames = [siteName, host.split(".")[0], host];

  let name = amz?.title || textOf(product?.name);
  if (!name) {
    const tagged = first("og:title") || first("twitter:title") || pageTitle;
    name = stripSiteName(tagged, siteNames)
      .replace(/^Amazon\.[a-z.]+\s*:\s*/i, "")
      .replace(/\s+[-–]\s+Apps on Google Play$/i, "")
      .replace(/\s+on the App\s?Store$/i, "");
  }
  name = name.replace(/\s+/g, " ").trim().slice(0, 80).trim();
  // Pages that answer with a wall instead of the product.
  if (!name || /^(access denied|just a moment|attention required|robot check|page not found|404|403|error|sign in|log in|are you a human)/i.test(name)) return null;
  // On a marketplace, a page whose only name is the marketplace's own ("Amazon.com") is its home page or a robot check, never a product.
  if (NOT_A_BRAND.test(host) && (squash(name) === squash(host) || squash(name) === squash(host.split(".")[0]))) return null;

  const isBook = Boolean(product && typesOf(product).includes("book"));

  const brand = (
    (isBook ? textOf(product?.author) : "") ||
    amz?.brand || textOf(product?.brand) || textOf(product?.manufacturer) || first("product:brand") || first("og:brand") ||
    textOf(product?.author) || (NOT_A_BRAND.test(host) ? "" : siteName)
  ).slice(0, 60);
  const logos = NOT_A_BRAND.test(host) ? [] : findLogos(html, meta, ld, product, pageUrl);
  const logo = tidyImages(logos, pageUrl)[0]; // what can be kept as it is

  // The shop's own product pictures first: Amazon's gallery, the product's structured data, the theme's gallery.
  // The sharing picture (og:image) only when there is nothing else: shops often make it a banner, a
  // lifestyle shot or a picture with words on it, where a store's category page shows the product itself.
  // Software names its icon as its image; its sharing picture and its screenshots show the thing itself.
  const isSoftware = Boolean(product && typesOf(product).some((t) => /^(software|mobile|web)application$/.test(t)));
  const productImages = tidyImages([...(amz?.images ?? []), ...(isSoftware ? [] : imagesOf(product?.image)), ...galleryImages(html)], pageUrl);
  const shared = productImages.length
    ? productImages
    : tidyImages(
      [
        ...(meta.get("og:image:secure_url") ?? []),
        ...(meta.get("og:image") ?? []),
        ...(meta.get("twitter:image") ?? []),
        ...(meta.get("twitter:image:src") ?? []),
        ...(isSoftware ? imagesOf(product?.screenshot) : []),
      ].filter((address) => !isSiteLogo(address)),
      pageUrl,
    );
  const images = shared.length ? shared : tidyImages(imagesOf(product?.image), pageUrl);

  const canonicalTag = html.match(/<link\b[^>]*rel\s*=\s*["']?canonical["']?[^>]*>/i)?.[0];
  let url = pageUrl;
  const canonical = (canonicalTag && attributes(canonicalTag).href) || first("og:url");
  if (canonical) {
    try {
      const resolved = new URL(decodeEntities(canonical), pageUrl);
      // Only trust a canonical link on the same site, and never one that points at the home page.
      if (domainOf(resolved.toString()) === host && resolved.pathname.length > 1) url = resolved.toString();
    } catch {
      // keep the pasted address
    }
  }

  if (host === "play.google.com") {
    // The page's structured data has the icon only; the screenshots are in its markup.
    const [icon] = tidyImages([...imagesOf(product?.image), ...images], pageUrl), shots = tidyImages(playPictures(html), pageUrl);
    const maker = product?.author && typeof product.author === "object" ? (product.author as Json).url : undefined;
    return {
      name, brand: brand || undefined, images: shots.length ? shots : images, url, domain: host, ...(icon ? { icon } : {}),
      ...(icon && isAppOfBrand(brand, name) ? { logo: icon } : {}), ...(typeof maker === "string" ? { maker } : {}),
    };
  }

  // One picture or none in the tags: the shop's gallery is in the page itself. Not Amazon's, whose own reader has said what there is.
  const gallery = images.length > 1 || isAmazon ? images : tidyImages(pageGallery(html, { name, main: images[0], url: pageUrl, known }), pageUrl);
  return { name, brand: brand || undefined, images: gallery, url, domain: host, ...(logo ? { logo } : {}), ...(logos.length ? { logos } : {}), ...(isBook ? { kind: "book" as const } : {}) };
}

/** A Shopify store serves every product as JSON at /products/<handle>.js. */
export function shopifyJsonUrl(pageUrl: string) {
  const url = new URL(pageUrl);
  const handle = url.pathname.match(/\/products\/([^/?#]+)/)?.[1];
  return handle ? `${url.origin}/products/${handle.replace(/\.(js|json)$/, "")}.js` : null;
}

export function fromShopifyJson(body: string, pageUrl: string): ProductDetails | null {
  try {
    const p = JSON.parse(body) as { title?: string; vendor?: string; images?: string[]; featured_image?: string };
    if (!p.title) return null;
    return {
      name: clean(p.title).slice(0, 80),
      brand: clean(p.vendor) || undefined,
      images: tidyImages([p.featured_image ?? "", ...(p.images ?? [])].filter(Boolean), pageUrl),
      url: pageUrl.split(/[?#]/)[0],
      domain: domainOf(pageUrl),
    };
  } catch {
    return null;
  }
}

/** An App Store address → Apple's lookup API, which is reliable where the page itself is not. */
export function appStoreLookupUrl(pageUrl: string) {
  const url = new URL(pageUrl);
  if (!/^(apps|itunes)\.apple\.com$/.test(url.hostname)) return null;
  const id = url.pathname.match(/\/id(\d+)/)?.[1];
  if (!id) return null;
  const country = url.pathname.match(/^\/([a-z]{2})\//)?.[1];
  return `https://itunes.apple.com/lookup?id=${id}${country ? `&country=${country}` : ""}`;
}

/** "Cultured Code GmbH & Co. KG" → "Cultured Code": the App Store names the company, a badge names the brand. */
export function withoutLegalForm(company: string): string {
  const short = company.replace(/[,\s]+(gmbh( & co\.? kg(aa)?)?|ug|ag|ltd|limited|llc|l\.l\.c\.|inc|incorporated|corp|corporation|co|company|pte|pty|plc|oy|ab|aps|a\/s|as|bv|b\.v\.|nv|n\.v\.|srl|s\.r\.l\.|sarl|sas|spa|s\.p\.a\.|s\.a\.|sl|s\.l\.|sp\. z o\.\s?o\.|k\.k\.)\.?$/i, "");
  // Some carry two in a row: "Favolist Pte. Ltd.".
  return short && short !== company ? withoutLegalForm(short) : company;
}

export function fromAppStoreJson(body: string, pageUrl: string, mac: string[] = []): ProductDetails | null {
  try {
    const app = (JSON.parse(body) as { results?: { trackName?: string; sellerName?: string; artistName?: string; artworkUrl512?: string; artworkUrl100?: string; trackViewUrl?: string; sellerUrl?: string; screenshotUrls?: string[]; ipadScreenshotUrls?: string[]; primaryGenreName?: string }[] }).results?.[0];
    if (!app?.trackName) return null;
    const name = clean(app.trackName).slice(0, 80);
    const brand = withoutLegalForm(clean(app.sellerName || app.artistName)) || undefined;
    // One icon: the 100px address is the same picture, smaller. It stands in as the picture only for an app without screenshots.
    const [icon] = tidyImages([app.artworkUrl512 ?? app.artworkUrl100 ?? ""].filter(Boolean), pageUrl);
    const shots = tidyImages(appStorePictures(app, mac), pageUrl);
    return {
      name, brand,
      images: shots.length || !icon ? shots : [icon],
      ...(icon ? { icon } : {}), ...(icon && brand && isAppOfBrand(brand, name) ? { logo: icon } : {}), ...(app.sellerUrl ? { maker: app.sellerUrl } : {}),
      url: (app.trackViewUrl ?? pageUrl).split("?")[0],
      domain: "apps.apple.com",
    };
  } catch {
    return null;
  }
}

/** What someone pasted → an address we can fetch, or null. Accepts "peakdesign.com/…" without the scheme. */
export function normaliseUrl(input: string) {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Amazon. Its pages are closed to servers more often than not, so a product
// can also be pieced together from the address: the ASIN in it, the name in
// its slug, and for a printed book (whose ASIN is its ISBN) the public book
// catalogues.
// ---------------------------------------------------------------------------

export const isAmazon = (url: string) => /(^|\.)amazon\.[a-z.]+$/.test(domainOf(url));

/** "B0CFPJYX7P" from /dp/…, /gp/product/…, /gp/aw/d/… and friends. */
export function amazonAsin(url: string) {
  try {
    return new URL(url).pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d|product|d|exec\/obidos\/ASIN|o\/ASIN)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1].toUpperCase() ?? null;
  } catch {
    return null;
  }
}

/** A printed book's ASIN is its ISBN-10 (nine digits and a check digit that may be X). */
export function isIsbn10(asin: string) {
  if (!/^\d{9}[\dX]$/.test(asin)) return false;
  const sum = asin.split("").reduce((total, ch, i) => total + (ch === "X" ? 10 : Number(ch)) * (10 - i), 0);
  return sum % 11 === 0;
}

/** "Project Hail Mary Andy Weir" from /Project-Hail-Mary-Andy-Weir/dp/0593135202. A starting point the creator will tidy. */
export function nameFromAmazonSlug(url: string) {
  try {
    const first = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean)[0] ?? "");
    if (!first || /^(dp|gp|d|product|exec|o|s|b|stores|hz|ap)$/i.test(first) || /^[A-Z0-9]{10}$/.test(first) || !/[a-z]/i.test(first)) return null;
    const name = first.replace(/[-_+]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).trim();
    return name.length >= 3 ? name : null;
  } catch {
    return null;
  }
}

/** Where Amazon has long served a product's main picture by ASIN alone. It answers a 1×1 blank when it has none, which the form filters out. */
export const amazonImageByAsin = (asin: string) => `https://m.media-amazon.com/images/P/${asin}.01._SCLZZZZZZZ_.jpg`;
export const openLibraryCover = (isbn: string) => `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;
/**
 * The pictures an Amazon address gives away by itself: the main one by its
 * number, and for a printed book the catalogue's cover. Amazon's comes first:
 * the catalogue's is often a dim library scan, now and then of a title page
 * or a shop's placeholder.
 */
export function amazonPictures(pageUrl: string) {
  const asin = amazonAsin(pageUrl);
  return asin ? [amazonImageByAsin(asin), ...(isIsbn10(asin) ? [openLibraryCover(asin)] : [])] : [];
}
export const googleBooksUrl = (isbn: string) => `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1`;
export const openLibraryUrl = (isbn: string) => `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`;

export interface BookFacts { title: string; author?: string; images: string[] }

export function fromGoogleBooks(body: string): BookFacts | null {
  try {
    const info = (JSON.parse(body) as { items?: { volumeInfo?: { title?: string; authors?: string[]; imageLinks?: { thumbnail?: string; smallThumbnail?: string } } }[] }).items?.[0]?.volumeInfo;
    if (!info?.title) return null;
    const thumb = info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail;
    // zoom=0 asks for the largest scan; edge=curl draws a page curl on it.
    const cover = thumb ? thumb.replace(/^http:/, "https:").replace(/&edge=curl/, "").replace(/zoom=\d/, "zoom=0") : undefined;
    return { title: clean(info.title).slice(0, 80), author: info.authors?.length ? clean(info.authors.slice(0, 2).join(", ")).slice(0, 60) : undefined, images: cover ? [cover] : [] };
  } catch {
    return null;
  }
}

export function fromOpenLibrary(body: string): BookFacts | null {
  try {
    const book = Object.values(JSON.parse(body) as Record<string, { title?: string; authors?: { name?: string }[]; cover?: { large?: string; medium?: string } }>)[0];
    if (!book?.title) return null;
    const author = (book.authors ?? []).map((a) => a.name).filter(Boolean).slice(0, 2).join(", ");
    return { title: clean(book.title).slice(0, 80), author: clean(author).slice(0, 60) || undefined, images: [book.cover?.large ?? book.cover?.medium ?? ""].filter(Boolean) };
  } catch {
    return null;
  }
}

/**
 * The product as far as the address alone gives it away, for when Amazon
 * would not show the page. Null when there is not even a name to start from.
 */
export function fromAmazonAddress(pageUrl: string, book: BookFacts | null): ProductDetails | null {
  const asin = amazonAsin(pageUrl);
  const name = book?.title ?? nameFromAmazonSlug(pageUrl);
  if (!name) return null;
  const origin = new URL(pageUrl).origin;
  return {
    name, brand: book?.author, images: tidyImages([...amazonPictures(pageUrl), ...(book?.images ?? [])], pageUrl), url: asin ? `${origin}/dp/${asin}` : pageUrl.split(/[?#]/)[0],
    domain: domainOf(pageUrl), partial: true, ...(book || (asin && isIsbn10(asin)) ? { kind: "book" as const } : {}),
  };
}

/**
 * The paid Amazon data service the first Favolist used (Axesso, through
 * RapidAPI): the dependable route when a key is set. Field names as that
 * service returns them.
 */
export function fromAxesso(body: string, pageUrl: string): ProductDetails | null {
  try {
    const p = JSON.parse(body) as { productTitle?: string; imageUrlList?: string[]; manufacturer?: string; soldBy?: string; asin?: string };
    if (!p.productTitle) return null;
    const asin = p.asin ?? amazonAsin(pageUrl);
    const book = Boolean(asin && isIsbn10(asin));
    return {
      name: clean(p.productTitle).slice(0, 80).trim(),
      brand: clean(p.manufacturer).replace(/^(Visit the|Brand:)\s+/i, "").replace(/\s+Store$/i, "").slice(0, 60) || undefined,
      images: tidyImages(p.imageUrlList ?? [], pageUrl),
      url: asin ? `${new URL(pageUrl).origin}/dp/${asin}` : pageUrl.split(/[?#]/)[0],
      domain: domainOf(pageUrl), ...(book ? { kind: "book" as const } : {}),
    };
  } catch {
    return null;
  }
}
