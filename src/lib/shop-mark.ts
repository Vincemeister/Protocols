/**
 * A book has no brand: its "brand" is the author, who has no logo. The chip
 * then shows the mark of the shop its link leads to and nothing else
 * (Vini, 14 Dec 2026: "just for books, show the amazon logo… and not the
 * author's name at all").
 *
 * Only shops whose mark we carry are named here. A product counts as a book
 * when it sits in a list called "Books" (how curated profiles file them) or
 * its Amazon address carries an ISBN (a printed book's ASIN). There is no
 * "book" column yet; add one when creators' own books need the mark too.
 */
export type ShopMark = "amazon";

const SHOPS: { mark: ShopMark; host: RegExp }[] = [{ mark: "amazon", host: /(^|\.)(amazon\.[a-z.]{2,6}|amzn\.(to|com|asia|eu))$/ }];

/** A list called "Books": everything in it is a book, and its "brand" is an author. */
export const isBookList = (listName: string | null | undefined) => /^books?$/i.test((listName ?? "").trim());

/**
 * What a product's chip shows. A book never shows its author there (Vini, 14
 * and 16 Dec 2026): it shows its shop's mark where we carry one (Amazon), and
 * no chip at all otherwise (an audiobook, a publisher's page, no link).
 * A logo, when a product has one, always wins.
 */
export function chipOf(product: { brand?: string | null; logo?: string | null; url?: string | null }, listName: string | null | undefined): { name?: string; mark?: ShopMark } {
  if (product.logo) return { name: product.brand ?? undefined };
  const mark = shopMarkOf(product.url, listName ?? "");
  if (mark) return { mark };
  return isBookList(listName) ? {} : { name: product.brand ?? undefined };
}

export function shopMarkOf(url: string | null | undefined, listName: string): ShopMark | undefined {
  if (!url) return undefined;
  let address: URL;
  try {
    address = new URL(url);
  } catch {
    return undefined;
  }
  const shop = SHOPS.find((s) => s.host.test(address.hostname.toLowerCase()));
  if (!shop) return undefined;
  const asin = address.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?]|$)/)?.[1];
  const book = isBookList(listName) || Boolean(asin && isIsbn10(asin));
  return book ? shop.mark : undefined;
}

/** A printed book's ASIN is its ISBN-10 (as in scrape/extract.ts; repeated here so the chip does not pull the link reader into the browser). */
function isIsbn10(asin: string) {
  if (!/^\d{9}[\dX]$/.test(asin)) return false;
  return asin.split("").reduce((total, ch, i) => total + (ch === "X" ? 10 : Number(ch)) * (10 - i), 0) % 11 === 0;
}

export const SHOP_NAMES: Record<ShopMark, string> = { amazon: "Amazon" };
