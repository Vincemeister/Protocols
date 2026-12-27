// A shop's gallery, for the many pages whose tags and structured data name one
// picture only: the rest are in the page's markup and in the data its script
// draws from (Apple, Samsung, Helix, Peak Design and most shops built with
// React). Every shop writes these in its own way, so nothing here knows a
// shop: a picture is taken when something ties it to this product, and left
// when nothing does, because a page also shows other products, its menu and
// its reviewers' photos.
// Pure, unit-tested in tests/gallery.test.ts.

/** Never a picture of the product, by its address. */
const NOT_THE_PRODUCT = /(^|[^a-z])(logos?|icons?|badges?|awards?|accolades?|flags?|swatch(es)?|sprites?|payment|navigation|nav|gnb|menu|avatars?|reviews?|ugc|offers?|partneroffer|compare|comparison|callout|outline|promise|credibility|why|banners?|placeholder|spacer|blank|pixel|whats?-?in-?the-?box|wib|witb|play-?button|social|facebook|instagram|youtube|twitter|tiktok)([^a-z]|$)|bazaarvoice|yotpo|gravatar|metrics\.|beacon|\/b\/ss\//i;
/** A small copy of a picture that stands in the page at full size too. */
const SMALL_COPY = /\.(pad|tablet|mo|mob|mobile)\.[a-z]+$|[_-](mo|mob|mobile|m)_?(-tb)?(\.|$)|(^|[^a-z])(thumb(nail)?s?|_?tiny|preview)([^a-z]|$)|[^0-9](\d{1,2}|1\d\d)x(\d{1,2}|1\d\d)([^0-9]|$)/i;
/** Picture servers whose addresses carry no file ending. */
const PICTURE_SERVER = /\/is\/image\/|as-images\.apple\.com|\/image\/upload\/|amplience\.net\/i\/|\/cdn-cgi\/image\//i;
const PICTURE_FILE = /\.(jpe?g|png|webp|avif)($|[?&#])/i;
/** A page that sells the thing it shows. */
const SELLS = /add[\s-]to[\s-](cart|bag|basket)|property=["']og:type["'][^>]*product|"@type"\s*:\s*\[?\s*"Product(Group)?"/i;

const squash = (text: string) => text.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");

/**
 * Page source as plain text: scripts write addresses with escaped slashes, quotes and ampersands.
 * `(?<!\\)` starts each match at the first backslash of a row only: without it a long row takes quadratic time.
 */
function plain(html: string) {
  return html
    .replace(/&quot;|&#34;|&#x22;/gi, '"').replace(/&#x27;|&#39;/gi, "'").replace(/&amp;/gi, "&")
    .replace(/(?<!\\)\\+u002f/gi, "/").replace(/(?<!\\)\\+u0026/gi, "&").replace(/(?<!\\)\\+\//g, "/").replace(/(?<!\\)\\+"/g, '"');
}

/** The picture behind a resizer that is given its address ("/_next/image?url=…", "?u=…"); any other address as it is. */
function behindResizer(address: string) {
  const inner = address.match(/[?&](?:url|href|u|src)=((?:https?(?::|%3A)|%2F|\/)[^&]+)/i)?.[1];
  if (!inner) return address;
  try {
    return decodeURIComponent(inner);
  } catch {
    return address;
  }
}

/** What makes two addresses the same picture: not its size, which stands in the query or in a resizer's part of the path. */
function identity(url: URL) {
  return (url.hostname + url.pathname)
    .replace(/\/cdn-cgi\/image\/[^/]+\//, "/")
    .replace(/\/image\/upload\/(?:[^/_,]*[_,][^/]*\/)*?(?=v\d+\/)/, "/image/upload/")
    .replace(/_\d+x\d*(?=\.[a-z]+$)/i, "").toLowerCase();
}

const askedWidth = (url: URL) => Number(url.search.match(/[?&](?:w|wid|width)=(\d+)/i)?.[1] ?? url.pathname.match(/\/cdn-cgi\/image\/[^/]*?width=(\d+)/i)?.[1] ?? 0);
const fileOf = (url: URL) => {
  const last = url.pathname.split("/").filter(Boolean).pop() ?? "";
  try { return decodeURIComponent(last).replace(/\.[a-z]+$/i, ""); } catch { return last; }
};

interface Found { url: URL; id: string; at: number; alt: string }

/** Every picture the page mentions, in its order, each once and at the largest size asked for. */
function pictures(text: string, pageUrl: string): Found[] {
  const found = new Map<string, Found>();
  const add = (raw: string, at: number, alt: string) => {
    let url: URL;
    try {
      url = new URL(behindResizer(raw.trim()), pageUrl);
    } catch {
      return;
    }
    if (!/^https?:$/.test(url.protocol) || /\.(svg|gif|ico|mp4|js|css)$/i.test(url.pathname)) return;
    const id = identity(url), before = found.get(id);
    if (!before) found.set(id, { url, id, at, alt });
    else {
      if (askedWidth(url) > askedWidth(before.url)) before.url = url;
      before.alt ||= alt;
    }
  };
  for (const m of text.matchAll(/<(?:img|source)\b[^>]*>/gi)) {
    const alt = m[0].match(/\salt=(?:"([^"]*)"|'([^']*)')/i);
    for (const a of m[0].matchAll(/\s(src|data-src|data-original|srcset|data-srcset)=(?:"([^"]+)"|'([^']+)')/gi)) {
      const value = a[2] ?? a[3];
      if (/^data:/.test(value.trim())) continue;
      // A srcset is "address 640w, address 1280w"; addresses may hold commas of their own, never followed by a space.
      for (const part of /srcset/i.test(a[1]) ? value.split(/,\s+/) : [value]) add(part.trim().split(/\s+/)[0], m.index, (alt?.[1] ?? alt?.[2] ?? "").trim());
    }
  }
  for (const m of text.matchAll(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}\/[^\s"'<>\\()]+/gi)) {
    if (PICTURE_FILE.test(m[0]) || PICTURE_SERVER.test(m[0])) add(m[0].replace(/[,;\]}]+$/, ""), m.index, "");
  }
  return [...found.values()].sort((a, b) => a.at - b.at);
}

/**
 * The smallest list in the page's data ("[…]") that has the main picture and
 * at least one more: the shop's gallery, unless its entries are products of
 * their own (a row of recommendations), which have prices and addresses.
 */
function listAround(text: string, file: string, all: Found[]): Set<string> {
  const none = new Set<string>();
  for (let at = text.indexOf(file), tries = 0; at >= 0 && tries < 40; at = text.indexOf(file, at + file.length), tries++) {
    let start = at;
    for (let level = 0; level < 4; level++) {
      // Outwards to the bracket that opens the list around this place.
      let depth = 0;
      for (start -= 1; start >= 0 && at - start < 20_000; start--) {
        if (text[start] === "]") depth++;
        else if (text[start] === "[" && depth-- === 0) break;
      }
      if (start < 0 || text[start] !== "[") break;
      let end = start + 1;
      for (depth = 1; end < text.length && depth && end - start < 60_000; end++) depth += text[end] === "[" ? 1 : text[end] === "]" ? -1 : 0;
      if (depth) break;
      const list = text.slice(start, end);
      const inside = all.filter((p) => list.includes(p.url.pathname) || (fileOf(p.url).length > 8 && list.includes(fileOf(p.url))));
      if (inside.length < 2) continue;
      if (inside.length <= 40 && !/["']?(price|slug|handle|sku|href|productUrl)["']?\s*:/i.test(list)) return new Set(inside.map((p) => p.id));
      break;
    }
  }
  return none;
}

/** How many letters two file names have in common from their start. */
function shared(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/**
 * The product's pictures from the page itself, best evidence first:
 * 1. they stand in one list with the main picture;
 * 2. their files are named like the main picture's, or lie in a folder of the product's own;
 * 3. the file or its description names the product, on a page that sells it.
 * `main` is the picture the page's tags gave, and comes first. `known` is what
 * the product is already called here, which says more than a page's title.
 */
export function pageGallery(html: string, product: { name: string; main?: string; url: string; known?: string }): string[] {
  const text = plain(html);
  const all = pictures(text, product.url);
  let main: URL | null = null;
  try {
    main = product.main ? new URL(product.main) : null;
  } catch { /* no main picture, then */ }
  const mainId = main ? identity(main) : "";
  const file = main ? fileOf(main) : "";
  const usable = all.filter((p) => p.id !== mainId && !NOT_THE_PRODUCT.test(p.url.hostname + p.url.pathname) && !NOT_THE_PRODUCT.test(p.alt) && !SMALL_COPY.test(p.url.pathname));

  const list = file.length > 5 ? listAround(text, file, all) : new Set<string>();
  const folder = main?.pathname.split("/").slice(0, -1).join("/") ?? "";
  // A folder is the product's own when its name is an id; "/files/" holds the whole shop.
  const ownFolder = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(folder) && all.filter((p) => p.url.pathname.startsWith(`${folder}/`)).length <= 30 ? folder : null;
  const short = (name: string) => squash(name.split(/\s[|–—-]\s|[(:,]/)[0]);
  const known = short(product.known ?? "");
  // "XDesk Air Pro" on xdesk.com: a brand's own site leaves its name out.
  const brand = squash(product.known?.split(/\s/)[0] ?? "");
  const own = brand && squash(new URL(product.url).hostname).includes(brand) ? known.slice(brand.length) : "";
  const names = [known, own, SELLS.test(text) ? short(product.name) : ""].filter((n) => n.length >= 6);
  const named = (value: string) => names.some((n) => squash(value).includes(n));

  const rank = (p: Found) => {
    if (list.has(p.id)) return 1;
    if (ownFolder && p.url.pathname.startsWith(`${ownFolder}/`)) return 2;
    if (file.length >= 12 && shared(file.toLowerCase(), fileOf(p.url).toLowerCase()) >= Math.max(10, file.length * 0.6)) return 2;
    return named(fileOf(p.url)) || named(p.alt) ? 3 : 0;
  };
  const ranked = usable.map((p) => ({ p, rank: rank(p) })).filter((x) => x.rank).sort((a, b) => a.rank - b.rank || a.p.at - b.p.at);
  // A list or a family of files is the gallery; what merely names the product is asked only when neither gave one.
  const sure = ranked.filter((x) => x.rank < 3);
  const chosen = [...(product.main ? [product.main] : []), ...(sure.length >= 2 ? sure : ranked).map((x) => x.p.url.toString())];
  // The same file from two servers (a shop's own and its picture service's) is one picture.
  const files: string[] = [];
  return chosen.filter((address) => {
    const name = fileOf(new URL(address)).toLowerCase();
    if (name.length >= 12 && files.some((f) => f === name || name.startsWith(`${f}_`))) return false;
    files.push(name.length >= 12 ? name : address);
    return true;
  });
}
