import "server-only";
import { cache } from "react";
import type { Face } from "@/components/discover/AlsoLine";
import { brandsOf, type BrandReach } from "./brand-reach";
import type { Entry } from "./catalogue";
import { loadFollowCounts, publicData } from "./dataset";
import { isFull } from "./full";
import { SAMPLE, catalogue, toProfile, wholeProducts, type PublicProduct, type PublicProfile } from "./public";
import { othersOf, rankShared, type RankedItem } from "./shared";

// Discovery across creators: who else recommends a product, what is
// recommended most, and the directory of creators. Cached like public.ts, and
// worked out on the light catalogue: only the reviews shown are loaded.

/** A3: the other creators with this product, those who were paid to mention it last and marked (`sponsored`). */
export async function getOthers(productId: string): Promise<PublicProduct[]> {
  "use cache";
  publicData();
  const { entries, shared } = await catalogue();
  const product = entries.find((e) => e.id === productId);
  return product ? wholeProducts(othersOf(product, shared).map((m) => m.product)) : [];
}

async function alsoByProduct(creatorId: string): Promise<Record<string, Face[]>> {
  "use cache";
  publicData();
  const { entries, shared } = await catalogue();
  return Object.fromEntries(entries.filter((e) => e.creator.id === creatorId).flatMap((e) => {
    const by = othersOf(e, shared).map(({ product: { creator }, sponsored }): Face => ({ username: creator.username, name: creator.name, avatar: creator.avatar, sponsored: sponsored || undefined }));
    return by.length ? [[e.id, by]] : [];
  }));
}

/** What a product's page and card need of its brand: where its badge leads, and how many creators recommend it. */
export type BrandInfo = Pick<BrandReach, "name" | "href" | "creators" | "paid">;

/**
 * The brands with more than one product here (a link to the one product it is
 * on would be a dead end), by the name as it is written on the product.
 */
export async function getBrands(): Promise<Record<string, BrandInfo>> {
  "use cache";
  publicData();
  const { entries } = await catalogue();
  return Object.fromEntries([...brandsOf(entries).values()].filter((b) => b.products.length > 1).flatMap(({ name, href, creators, paid, products }) =>
    products.map((p) => [p.brand!, { name, href, creators, paid }])));
}

export type BrandPage = BrandInfo & { products: PublicProduct[] };

/** One brand with every public product of it, newest first. */
export async function getBrandPage(slug: string): Promise<BrandPage | null> {
  "use cache";
  publicData();
  if (slug === SAMPLE) return null;
  const brand = brandsOf((await catalogue()).entries).get(slug);
  if (!brand) return null;
  const { name, href, creators, paid } = brand;
  return { name, href, creators, paid, products: await wholeProducts(brand.products) };
}

/** For cards: who else recommends each product of a creator, only for the products somebody else does. React's cache() reads it once per page, however many cards ask. */
export const getAlso = cache(alsoByProduct);

export type MostRecommended = RankedItem<Entry>;

/** Everything two or more creators recommend, sponsored or not. */
export async function getMostRecommended(): Promise<MostRecommended[]> {
  "use cache";
  publicData();
  const { entries, shared } = await catalogue();
  return rankShared(entries, shared);
}

/** A row of the most recommended for the front page: half books, half everything else, still in their order. Otherwise it is all books. */
export async function getMostMixed(count: number): Promise<MostRecommended[]> {
  "use cache";
  publicData();
  const all = await getMostRecommended();
  const other = all.filter((i) => !i.book).slice(0, count / 2);
  const chosen = new Set([...other, ...all.filter((i) => i.book).slice(0, count - other.length)]);
  return all.filter((i) => chosen.has(i));
}

/**
 * The front page's one real review, never a sponsored one, from what several
 * creators recommend: something other than a book first, and one that was written, because
 * a spoken one starts in the middle of a conversation (its source has a time).
 */
export async function getExample(): Promise<PublicProduct | null> {
  "use cache";
  publicData();
  const items = (await getMostMixed(16)).sort((a, b) => Number(a.book) - Number(b.book));
  const whole = (await wholeProducts(items.flatMap((i) => i.by).filter((p) => p.image))).filter((p) => !p.sponsored && p.review.length > 160);
  return whole.find((p) => !/\d:\d\d/.test(p.source?.hint ?? "")) ?? whole[0] ?? null;
}

export interface DirectoryEntry { profile: PublicProfile; products: number; lists: number; /** Their newest products that have a picture. */ latest: Entry[] }

/** The creators directory: every public creator with something on their page. Full pages come before small ones (full.ts), then the most followed, then the fullest. */
export async function getDirectory(): Promise<DirectoryEntry[]> {
  "use cache";
  publicData();
  const [{ profiles, entries }, counts] = await Promise.all([catalogue(), loadFollowCounts()]);
  const byCreator = Map.groupBy(entries, (e) => e.creator.id);
  return profiles
    .flatMap((row) => {
      const products = byCreator.get(row.id);
      if (!products) return [];
      return [{ profile: toProfile(row, counts), products: products.length, lists: new Set(products.map((p) => p.list.slug)).size, latest: products.filter((p) => p.image).slice(0, 4) }];
    })
    .sort((a, b) => Number(isFull(b.products)) - Number(isFull(a.products)) || b.profile.followers - a.profile.followers || b.products - a.products || a.profile.name.localeCompare(b.profile.name));
}
