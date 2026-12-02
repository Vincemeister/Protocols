// The paid data services for the marketplaces that turn servers away: Amazon,
// Tokopedia, Shopee and Lazada. One RapidAPI key (RAPIDAPI_KEY) covers all
// four; each needs its own subscription on that key. These are the services
// the first Favolist used (app/controllers/scrape_products_controller.rb in
// Favolist_4.0), with the requests and field names as that code had them.
//
// Pure: this file only says what to ask and how to read the answer. The
// asking is done in index.ts, under the product fetch's deadline.

import { amazonAsin, clean, domainOf, fromAxesso, isAmazon, tidyImages, type ProductDetails } from "./extract";

export type Marketplace = "amazon" | "tokopedia" | "shopee" | "lazada";

export interface ServiceCall {
  marketplace: Marketplace;
  /** The RapidAPI host, which is also sent as a header. */
  host: string;
  url: string;
  method: "GET" | "POST";
  /** JSON, for POST. */
  body?: string;
  /** The service's answer → the product, or null when it found nothing. */
  read: (answer: string) => ProductDetails | null;
}

const on = (url: string, re: RegExp) => re.test(domainOf(url));
export const isTokopedia = (url: string) => on(url, /(^|\.)tokopedia\.com$/);
export const isShopee = (url: string) => on(url, /(^|\.)(shopee\.[a-z.]+|shp\.ee)$/);
export const isLazada = (url: string) => on(url, /(^|\.)lazada\.[a-z.]+$/);

/** "1234567" from …-i1234567-s7654321.html and …/pdp-i1234567.html. */
export function lazadaItemId(url: string) {
  try {
    return new URL(url).pathname.match(/-i(\d{5,})(?:-s\d+)?(?:\.html)?$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Lazada runs one shop per country; the service wants to know which. Indonesia when the address does not say. */
export function lazadaRegion(url: string) {
  const domain = domainOf(url);
  const regions: [RegExp, string][] = [[/\.sg$/, "SG"], [/\.com\.my$/, "MY"], [/\.co\.th$/, "TH"], [/\.com\.ph$/, "PH"], [/\.vn$/, "VN"], [/\.co\.id$/, "ID"]];
  return regions.find(([re]) => re.test(domain))?.[1] ?? "ID";
}

type Json = Record<string, unknown>;
const record = (value: unknown): Json | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null);
const parse = (answer: string): Json | null => {
  try {
    return record(JSON.parse(answer));
  } catch {
    return null;
  }
};
const text = (value: unknown) => (typeof value === "string" ? clean(value) : "");
/** Pictures as these services list them: plain addresses, or objects holding one. */
const pictures = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap((item) => (typeof item === "string" ? [item] : [text(record(item)?.url) || text(record(item)?.src) || text(record(item)?.image)].filter(Boolean)))
    : [];
/** A marketplace listing's brand, when it names a real one ("No Brand" and "Tidak Ada Merek" are how sellers leave it empty). */
const brandOf = (value: unknown) => {
  const name = (text(value) || text(record(value)?.name)).slice(0, 60);
  return name && !/^(no ?brand|tidak ada merek|none|n\/a|-+|oem)$/i.test(name) ? name : undefined;
};
/** Listings on these shops carry tracking in the query; the path alone is the product. Short links are kept whole. */
const withoutQuery = (url: string) => url.split(/[?#]/)[0];

function product(name: unknown, images: unknown, brand: unknown, pageUrl: string, keepUrl = false): ProductDetails | null {
  const title = text(name).slice(0, 80).trim();
  if (!title) return null;
  return { name: title, brand: brandOf(brand), images: tidyImages(pictures(images), pageUrl), url: keepUrl ? pageUrl : withoutQuery(pageUrl), domain: domainOf(pageUrl) };
}

export function fromTokopediaService(answer: string, pageUrl: string): ProductDetails | null {
  const p = parse(answer);
  return p ? product(p.title, p.images, p.brand, pageUrl) : null;
}

export function fromShopeeService(answer: string, pageUrl: string): ProductDetails | null {
  const p = parse(answer);
  const item = record(p?.data);
  if (!p || p.code !== 200 || !item) return null;
  // A short link (shp.ee, s.shopee.…) has no product path of its own, so it is kept as pasted.
  const short = /(^|\.)shp\.ee$|^s\.shopee\./.test(domainOf(pageUrl));
  return product(item.title, item.main_imgs, item.brand, pageUrl, short);
}

export function fromLazadaService(answer: string, pageUrl: string): ProductDetails | null {
  const result = record(parse(answer)?.result);
  const item = record(result?.item);
  if (!item || record(result?.status)?.code !== 200) return null;
  return product(item.title, item.images, item.brand, pageUrl);
}

/**
 * Which service reads this address, and how to ask it. Null for every
 * ordinary shop (those are read from their own pages, for free) and for a
 * marketplace address that is not a product.
 */
export function serviceFor(address: string): ServiceCall | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }

  if (isAmazon(address)) {
    // A search page or the home page is not a product; without an ASIN there is nothing to look up.
    if (!amazonAsin(address)) return null;
    const host = "axesso-axesso-amazon-data-service-v1.p.rapidapi.com";
    return { marketplace: "amazon", host, method: "GET", url: `https://${host}/amz/amazon-lookup-product?url=${encodeURIComponent(address)}`, read: (answer) => fromAxesso(answer, address) };
  }

  if (isTokopedia(address)) {
    // A product lives at /shop/product-name; the service takes that path, query included.
    if (url.pathname.split("/").filter(Boolean).length < 2) return null;
    const host = "tokopediaapi.p.rapidapi.com";
    return { marketplace: "tokopedia", host, method: "GET", url: `https://${host}/?act=detail&slug=${encodeURIComponent(url.pathname + url.search)}`, read: (answer) => fromTokopediaService(answer, address) };
  }

  if (isShopee(address)) {
    if (url.pathname === "/" || url.pathname === "") return null;
    const host = "shopee-e-commerce-data.p.rapidapi.com";
    return { marketplace: "shopee", host, method: "POST", url: `https://${host}/shopee/item_detail_by_url/v2`, body: JSON.stringify({ url: address }), read: (answer) => fromShopeeService(answer, address) };
  }

  if (isLazada(address)) {
    const id = lazadaItemId(address);
    if (!id) return null;
    const host = "lazada-datahub.p.rapidapi.com";
    return { marketplace: "lazada", host, method: "GET", url: `https://${host}/item_detail_2?itemId=${id}&region=${lazadaRegion(address)}`, read: (answer) => fromLazadaService(answer, address) };
  }

  return null;
}
