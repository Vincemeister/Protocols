import assert from "node:assert/strict";
import dns from "node:dns";
import { syncBuiltinESMExports } from "node:module";
import { afterEach, test } from "node:test";
import { scrapeProduct } from "../src/lib/scrape/index.ts";
import { isPublicAddress } from "../src/lib/scrape/safe-fetch.ts";

// The link reader end to end, with the network replaced: each test says what
// every address answers. Hosts are IP addresses so no DNS is involved.
const HOST = "https://93.184.216.34";
// Named hosts (amazon.com, the book catalogues) resolve to a public address without asking a real DNS server.
dns.promises.lookup = (async () => [{ address: "93.184.216.34", family: 4 }]) as unknown as typeof dns.promises.lookup;
syncBuiltinESMExports();
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

type Reply = { status?: number; body?: string | Uint8Array; type?: string; location?: string; hang?: boolean };
function network(routes: Record<string, Reply>) {
  const asked: string[] = [];
  globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
    const url = String(input);
    asked.push(url);
    const reply = routes[url] ?? { status: 404, body: "<title>Page not found</title>" };
    if (reply.hang) {
      // A real connection keeps Node alive while it waits; this timer stands in for it.
      const open = setTimeout(() => undefined, 10_000);
      await new Promise((_, reject) => init?.signal?.addEventListener("abort", () => { clearTimeout(open); reject(new Error("aborted")); }));
    }
    const headers = new Headers({ "content-type": reply.type ?? "text/html; charset=utf-8" });
    if (reply.location) headers.set("location", reply.location);
    return new Response(reply.location ? null : (reply.body as BodyInit | undefined) ?? "", { status: reply.status ?? 200, headers });
  }) as typeof fetch;
  return asked;
}

const PAGE = `<html><head><title>Everyday Sling | Peak Design</title><meta property="og:site_name" content="Peak Design">
<meta property="og:image" content="${HOST}/og.jpg"><link rel="canonical" href="${HOST}/products/everyday-sling"></head></html>`;

test("a plain page: name, brand and picture from its tags", async () => {
  network({ [`${HOST}/gear/sling?ref=ig`]: { body: PAGE.replace("/products/everyday-sling", "/gear/sling") } });
  const result = await scrapeProduct(`${HOST}/gear/sling?ref=ig`);
  assert.deepEqual(result, { ok: true, product: { name: "Everyday Sling", brand: "Peak Design", images: [`${HOST}/og.jpg`], url: `${HOST}/gear/sling`, domain: "93.184.216.34" } });
});

test("a Shopify product: the JSON twin supplies name, vendor and all pictures", async () => {
  const asked = network({
    [`${HOST}/products/everyday-sling?variant=2`]: { body: PAGE },
    [`${HOST}/products/everyday-sling.js`]: { type: "application/json", body: JSON.stringify({ title: "Everyday Sling 6L", vendor: "Peak Design", images: [`${HOST}/a.jpg`, `${HOST}/b.jpg`] }) },
  });
  const result = await scrapeProduct(`${HOST}/products/everyday-sling?variant=2`);
  assert.ok(result.ok);
  assert.equal(result.product.name, "Everyday Sling 6L");
  assert.deepEqual(result.product.images, [`${HOST}/a.jpg`, `${HOST}/b.jpg`]);
  assert.equal(result.product.url, `${HOST}/products/everyday-sling`);
  assert.equal(asked.length, 3); // the page twice (as a browser, as a link preview) and the JSON
});

test("a Shopify shop labels the JSON twin text/javascript: it is read all the same", async () => {
  network({
    [`${HOST}/products/everyday-sling`]: { body: PAGE },
    [`${HOST}/products/everyday-sling.js`]: { type: "text/javascript; charset=utf-8", body: JSON.stringify({ title: "Everyday Sling 6L", vendor: "Peak Design", images: [`${HOST}/a.jpg`, `${HOST}/b.jpg`] }) },
  });
  const result = await scrapeProduct(`${HOST}/products/everyday-sling`);
  assert.ok(result.ok);
  assert.deepEqual(result.product.images, [`${HOST}/a.jpg`, `${HOST}/b.jpg`]);

  // A shop that answers every address with a web page: the page is read, as before.
  network({ [`${HOST}/products/everyday-sling`]: { body: PAGE }, [`${HOST}/products/everyday-sling.js`]: { body: PAGE } });
  const plain = await scrapeProduct(`${HOST}/products/everyday-sling`);
  assert.ok(plain.ok);
  assert.deepEqual(plain.product.images, [`${HOST}/og.jpg`]);
});

test("Amazon turns us away and the address has only a number: no product, but its main picture is still given", async () => {
  const wall = { body: AMAZON_WALL };
  network({ "https://www.amazon.com/dp/B0BNLVL796/": wall });
  const picture = "https://m.media-amazon.com/images/P/B0BNLVL796.01._SCLZZZZZZZ_.jpg";
  assert.deepEqual(await scrapeProduct("https://www.amazon.com/dp/B0BNLVL796/"), { ok: false, reason: "blocked", images: [picture] });

  // The same behind a short link.
  network({ "https://amzn.to/3abc": { status: 301, location: "https://www.amazon.com/dp/B0BNLVL796" }, "https://www.amazon.com/dp/B0BNLVL796": wall });
  assert.deepEqual(await scrapeProduct("https://amzn.to/3abc"), { ok: false, reason: "blocked", images: [picture] });
});

test("a page that blocks us still works when the Shopify JSON answers", async () => {
  network({
    [`${HOST}/products/mug`]: { status: 403, body: "<title>Access denied</title>" },
    [`${HOST}/products/mug.js`]: { type: "application/json", body: JSON.stringify({ title: "Mug", vendor: "Potter", images: [] }) },
  });
  const result = await scrapeProduct(`${HOST}/products/mug`);
  assert.ok(result.ok && result.product.name === "Mug");
});

test("redirects are followed, and each hop is checked", async () => {
  network({ [`${HOST}/short`]: { status: 302, location: "/gear/sling" }, [`${HOST}/gear/sling`]: { body: PAGE } });
  assert.ok((await scrapeProduct(`${HOST}/short`)).ok);

  const asked = network({ [`${HOST}/evil`]: { status: 302, location: "http://169.254.169.254/latest/meta-data/" } });
  assert.deepEqual(await scrapeProduct(`${HOST}/evil`), { ok: false, reason: "bad_link" });
  assert.deepEqual([...new Set(asked)], [`${HOST}/evil`]); // the private address was never requested
});

test("private and odd addresses are refused without a request", async () => {
  const asked = network({});
  for (const link of ["http://localhost:3000/x", "http://127.0.0.1/x", "http://10.0.0.5/x", "http://192.168.1.1/admin", "http://[::1]/x", "https://93.184.216.34:8443/x", "https://user:pw@93.184.216.34/x", "ftp://93.184.216.34/x", "nonsense"]) {
    assert.deepEqual(await scrapeProduct(link), { ok: false, reason: "bad_link" }, link);
  }
  assert.equal(asked.length, 0);
});

test("walls, missing pages and slow sites fail with a reason", async () => {
  network({ [`${HOST}/p/1`]: { status: 403, body: "<title>Just a moment...</title>" } });
  assert.deepEqual(await scrapeProduct(`${HOST}/p/1`), { ok: false, reason: "blocked" });
  network({});
  assert.deepEqual(await scrapeProduct(`${HOST}/p/2`), { ok: false, reason: "not_found" });
  network({ [`${HOST}/p/3`]: { hang: true } });
  const began = Date.now();
  assert.deepEqual(await scrapeProduct(`${HOST}/p/3`, 300), { ok: false, reason: "timeout" });
  assert.ok(Date.now() - began < 2000);
});

test("isPublicAddress", () => {
  for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) assert.ok(isPublicAddress(ip), ip);
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "224.0.0.1"]) assert.ok(!isPublicAddress(ip), ip);
});

const AMAZON_WALL = `<html><head><title>Amazon.com</title></head><body><form action="/errors/validateCaptcha">Enter the characters you see below</form></body></html>`;

test("Amazon behind its robot check: a printed book comes from the book catalogues", async () => {
  const link = "https://www.amazon.com/Project-Hail-Mary-Andy-Weir/dp/0593135202/ref=sr_1_1?crid=x";
  network({
    [link]: { body: AMAZON_WALL },
    "https://www.googleapis.com/books/v1/volumes?q=isbn:0593135202&maxResults=1": {
      type: "application/json",
      body: JSON.stringify({ items: [{ volumeInfo: { title: "Project Hail Mary", authors: ["Andy Weir"], imageLinks: { thumbnail: "http://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" } } }] }),
    },
  });
  const result = await scrapeProduct(link);
  assert.deepEqual(result, {
    ok: true,
    product: {
      name: "Project Hail Mary", brand: "Andy Weir", kind: "book", partial: true, domain: "amazon.com", url: "https://www.amazon.com/dp/0593135202",
      images: [
        "https://m.media-amazon.com/images/P/0593135202.01._SCLZZZZZZZ_.jpg",
        "https://covers.openlibrary.org/b/isbn/0593135202-L.jpg?default=false",
        "https://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=0&source=gbs_api",
      ],
    },
  });
});

test("Amazon behind its robot check: anything else gets its name from the address", async () => {
  const link = "https://www.amazon.com/Anker-Charger-Compact-Foldable-MacBook/dp/B0C5XBKZ1J?th=1";
  network({ [link]: { body: AMAZON_WALL } });
  const result = await scrapeProduct(link);
  assert.ok(result.ok);
  assert.equal(result.product.name, "Anker Charger Compact Foldable MacBook");
  assert.equal(result.product.partial, true);
  assert.equal(result.product.kind, undefined);
  assert.deepEqual(result.product.images, ["https://m.media-amazon.com/images/P/B0C5XBKZ1J.01._SCLZZZZZZZ_.jpg"]);
  assert.equal(result.product.url, "https://www.amazon.com/dp/B0C5XBKZ1J");
});

test("Amazon: a short link is followed to the real address first; no name at all means blocked", async () => {
  network({
    "https://a.co/d/abc123": { status: 301, location: "https://www.amazon.com/Kindle-Paperwhite-16-GB/dp/B0CFPJYX7P?ref=x" },
    "https://www.amazon.com/Kindle-Paperwhite-16-GB/dp/B0CFPJYX7P?ref=x": { body: AMAZON_WALL },
  });
  const viaShort = await scrapeProduct("https://a.co/d/abc123");
  assert.ok(viaShort.ok && viaShort.product.name === "Kindle Paperwhite 16 GB" && viaShort.product.domain === "amazon.com");

  network({ "https://www.amazon.com/dp/B0CFPJYX7P": { body: AMAZON_WALL } });
  const nameless = await scrapeProduct("https://www.amazon.com/dp/B0CFPJYX7P");
  assert.ok(!nameless.ok && nameless.reason === "blocked");
});

test("Amazon answering a link preview: the real page is read", async () => {
  const link = "https://www.amazon.com/dp/B0CFPJYX7P";
  let previews = 0;
  const realFetchNow = globalThis.fetch;
  globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
    const agent = new Headers(init?.headers).get("user-agent") ?? "";
    const isPreview = agent.startsWith("facebookexternalhit");
    if (isPreview) previews++;
    const body = isPreview ? `<title>Amazon.com: Kindle Paperwhite : Electronics</title><span id="productTitle"> Kindle Paperwhite (16 GB) </span>` : AMAZON_WALL;
    return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  }) as typeof fetch;
  const result = await scrapeProduct(link);
  globalThis.fetch = realFetchNow;
  assert.ok(result.ok && result.product.name === "Kindle Paperwhite (16 GB)" && !result.product.partial);
  assert.equal(previews, 1);
});

// ---------------------------------------------------------------------------
// The marketplaces' data services (src/lib/scrape/services.ts). Only asked
// when RAPIDAPI_KEY is set; the answers below have the shape the first
// Favolist read from each service.
// ---------------------------------------------------------------------------

/** Like network(), but also keeps what was sent: the method, the key header and the body. */
function services(routes: Record<string, Reply>) {
  const sent: { url: string; method: string; key: string | null; host: string | null; body: string | null }[] = [];
  globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    sent.push({ url, method: init?.method ?? "GET", key: headers.get("x-rapidapi-key"), host: headers.get("x-rapidapi-host"), body: typeof init?.body === "string" ? init.body : null });
    const reply = routes[url] ?? { status: 404, body: "<title>Page not found</title>" };
    if (reply.hang) {
      const open = setTimeout(() => undefined, 10_000);
      await new Promise((_, reject) => init?.signal?.addEventListener("abort", () => { clearTimeout(open); reject(new Error("aborted")); }));
    }
    const out = new Headers({ "content-type": reply.type ?? "text/html; charset=utf-8" });
    if (reply.location) out.set("location", reply.location);
    return new Response(reply.location ? null : (reply.body as BodyInit | undefined) ?? "", { status: reply.status ?? 200, headers: out });
  }) as typeof fetch;
  return sent;
}
const withKey = async (run: () => Promise<void>) => {
  process.env.RAPIDAPI_KEY = "test-key";
  try { await run(); } finally { delete process.env.RAPIDAPI_KEY; }
};
const JSON_TYPE = "application/json";

test("Tokopedia with a key: the service is asked for the product's path, and the page is never fetched", () => withKey(async () => {
  const link = "https://www.tokopedia.com/eigeradventure/eiger-wanderlust-60l-carrier?extParam=ivf%3Dfalse";
  const api = `https://tokopediaapi.p.rapidapi.com/?act=detail&slug=${encodeURIComponent("/eigeradventure/eiger-wanderlust-60l-carrier?extParam=ivf%3Dfalse")}`;
  const sent = services({ [api]: { type: JSON_TYPE, body: JSON.stringify({ title: "Eiger Wanderlust 60L Carrier", price: "Rp1.250.000", images: ["https://images.tokopedia.net/a.jpg", "https://images.tokopedia.net/b.jpg"] }) } });
  const result = await scrapeProduct(link);
  assert.deepEqual(result, { ok: true, product: { name: "Eiger Wanderlust 60L Carrier", brand: undefined, images: ["https://images.tokopedia.net/a.jpg", "https://images.tokopedia.net/b.jpg"], url: "https://www.tokopedia.com/eigeradventure/eiger-wanderlust-60l-carrier", domain: "tokopedia.com" } });
  assert.deepEqual(sent, [{ url: api, method: "GET", key: "test-key", host: "tokopediaapi.p.rapidapi.com", body: null }]);
}));

test("Shopee with a key: the link goes to the service as JSON", () => withKey(async () => {
  const link = "https://shopee.co.id/Kopi-Kenangan-Mantan-i.123.456?sp_atk=x";
  const api = "https://shopee-e-commerce-data.p.rapidapi.com/shopee/item_detail_by_url/v2";
  const sent = services({ [api]: { type: JSON_TYPE, body: JSON.stringify({ code: 200, data: { title: "Kopi Kenangan Mantan 1L", brand: "No Brand", main_imgs: ["https://down-id.img.susercontent.com/a", "https://down-id.img.susercontent.com/b"], currency: "IDR" } }) } });
  const result = await scrapeProduct(link);
  assert.ok(result.ok);
  assert.equal(result.product.name, "Kopi Kenangan Mantan 1L");
  assert.equal(result.product.brand, undefined); // "No Brand" is not a brand
  assert.equal(result.product.images.length, 2);
  assert.equal(result.product.url, "https://shopee.co.id/Kopi-Kenangan-Mantan-i.123.456");
  assert.deepEqual(sent, [{ url: api, method: "POST", key: "test-key", host: "shopee-e-commerce-data.p.rapidapi.com", body: JSON.stringify({ url: link }) }]);
}));

test("Lazada with a key: the item number and the country come from the address", () => withKey(async () => {
  const link = "https://www.lazada.sg/products/anker-nano-charger-i301234567-s527654321.html?spm=a2o42";
  const api = "https://lazada-datahub.p.rapidapi.com/item_detail_2?itemId=301234567&region=SG";
  services({ [api]: { type: JSON_TYPE, body: JSON.stringify({ result: { status: { code: 200, data: "success" }, item: { title: "Anker Nano Charger 30W", brand: { name: "Anker" }, images: ["//sg-test-11.slatic.net/p/a.jpg", "//sg-test-11.slatic.net/p/b.jpg"] } } }) } });
  const result = await scrapeProduct(link);
  assert.deepEqual(result, { ok: true, product: { name: "Anker Nano Charger 30W", brand: "Anker", images: ["https://sg-test-11.slatic.net/p/a.jpg", "https://sg-test-11.slatic.net/p/b.jpg"], url: "https://www.lazada.sg/products/anker-nano-charger-i301234567-s527654321.html", domain: "lazada.sg" } });
}));

test("A service that finds nothing, or no key at all: the page itself is read as before", async () => {
  const link = "https://www.tokopedia.com/eigeradventure/eiger-wanderlust-60l-carrier";
  const page = { body: `<title>Jual Eiger Wanderlust | Tokopedia</title><meta property="og:title" content="Eiger Wanderlust 60L"><meta property="og:image" content="https://images.tokopedia.net/og.jpg">` };
  await withKey(async () => {
    const sent = services({ [link]: page, [`https://tokopediaapi.p.rapidapi.com/?act=detail&slug=${encodeURIComponent("/eigeradventure/eiger-wanderlust-60l-carrier")}`]: { type: JSON_TYPE, body: JSON.stringify({ error: "not found" }) } });
    const result = await scrapeProduct(link);
    assert.ok(result.ok && result.product.name === "Eiger Wanderlust 60L");
    assert.equal(sent.filter((s) => s.host).length, 1); // asked once, not again after the page was read
  });
  const sent = services({ [link]: page });
  const result = await scrapeProduct(link);
  assert.ok(result.ok && result.product.name === "Eiger Wanderlust 60L");
  assert.ok(sent.every((s) => !s.url.includes("rapidapi")));
});

test("A short link that lands on a marketplace: the service is asked about where it led", () => withKey(async () => {
  const landed = "https://www.amazon.com/Kindle-Paperwhite-16-GB/dp/B0CFPJYX7P?ref=x";
  const api = `https://axesso-axesso-amazon-data-service-v1.p.rapidapi.com/amz/amazon-lookup-product?url=${encodeURIComponent(landed)}`;
  services({
    "https://a.co/d/abc123": { status: 301, location: landed },
    [landed]: { body: AMAZON_WALL },
    [api]: { type: JSON_TYPE, body: JSON.stringify({ productTitle: "Kindle Paperwhite (16 GB)", manufacturer: "Amazon", asin: "B0CFPJYX7P", imageUrlList: ["https://m.media-amazon.com/images/I/a.jpg", "https://m.media-amazon.com/images/I/b.jpg"] }) },
  });
  const result = await scrapeProduct("https://a.co/d/abc123");
  assert.ok(result.ok);
  assert.equal(result.product.name, "Kindle Paperwhite (16 GB)");
  assert.equal(result.product.partial, undefined);
  assert.equal(result.product.images.length, 2);
  assert.equal(result.product.url, "https://www.amazon.com/dp/B0CFPJYX7P");
}));

test("A service that hangs does not take the whole eight seconds: Amazon is still pieced together from the address", () => withKey(async () => {
  const link = "https://www.amazon.com/Anker-Charger-Compact-Foldable-MacBook/dp/B0C5XBKZ1J";
  const api = `https://axesso-axesso-amazon-data-service-v1.p.rapidapi.com/amz/amazon-lookup-product?url=${encodeURIComponent(link)}`;
  services({ [api]: { hang: true }, [link]: { body: AMAZON_WALL } });
  const started = Date.now();
  const result = await scrapeProduct(link);
  assert.ok(result.ok && result.product.partial && result.product.name === "Anker Charger Compact Foldable MacBook");
  assert.ok(Date.now() - started < 7000);
}));

test("an Amazon short link that is refused: the product's plain address is asked", async () => {
  const wall = "<title>Amazon.com</title><p>Type the characters you see in this image</p>";
  const asked = network({
    "https://amzn.to/2abc": { status: 302, location: "https://www.amazon.com/Some-Lamp/dp/B07CQVM7WY?tag=x-20&linkCode=ogi" },
    "https://www.amazon.com/Some-Lamp/dp/B07CQVM7WY?tag=x-20&linkCode=ogi": { body: wall },
    "https://www.amazon.com/dp/B07CQVM7WY": { body: `<span id="productTitle">Sunrise Lamp</span><script>{"hiRes":"https://m.media-amazon.com/images/I/71a.jpg","large":"https://m.media-amazon.com/images/I/41a.jpg"},{"hiRes":"https://m.media-amazon.com/images/I/71b.jpg","large":"https://m.media-amazon.com/images/I/41b.jpg"}</script>` },
  });
  const result = await scrapeProduct("https://amzn.to/2abc");
  assert.ok(result.ok);
  assert.equal(result.product.images.length, 2);
  assert.ok(asked.includes("https://www.amazon.com/dp/B07CQVM7WY"));
});

/** The first bytes of a PNG of this size: enough for its size to be read. */
function png(width: number, height: number) {
  const bytes = Buffer.alloc(64);
  Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return new Uint8Array(bytes);
}

test("a book pieced together from its address shows its cover once, not the same cover from three catalogues", async () => {
  const link = "https://www.amazon.com/dp/1585429139";
  const amazon = "https://m.media-amazon.com/images/P/1585429139.01._SCLZZZZZZZ_.jpg", library = "https://covers.openlibrary.org/b/isbn/1585429139-L.jpg?default=false";
  const facts = { type: "application/json", body: JSON.stringify({ "ISBN:1585429139": { title: "Attached", authors: [{ name: "Amir Levine" }], cover: { large: "https://covers.openlibrary.org/b/id/7-L.jpg" } } }) };
  const catalogue = "https://openlibrary.org/api/books?bibkeys=ISBN:1585429139&format=json&jscmd=data";
  const picture = (width: number, height: number) => ({ type: "image/png", body: png(width, height) });

  network({ [link]: { body: AMAZON_WALL }, [catalogue]: facts, [amazon]: picture(333, 500), [library]: picture(333, 500), "https://covers.openlibrary.org/b/id/7-L.jpg": picture(333, 500) });
  const both = await scrapeProduct(link);
  assert.ok(both.ok);
  assert.deepEqual(both.product.images, [amazon]);

  // Amazon answers with its blank pixel: the catalogue's cover.
  network({ [link]: { body: AMAZON_WALL }, [catalogue]: facts, [amazon]: picture(1, 1), [library]: picture(333, 500) });
  const one = await scrapeProduct(link);
  assert.ok(one.ok);
  assert.deepEqual(one.product.images, [library]);

  // No catalogue knows the book: its cover is still given, once.
  network({ [link]: { body: AMAZON_WALL }, [amazon]: picture(333, 500), [library]: picture(333, 500) });
  assert.deepEqual(await scrapeProduct(link), { ok: false, reason: "blocked", images: [amazon] });
});
