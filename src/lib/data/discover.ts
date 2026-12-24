import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";
import { PUBLIC_DATA, loadDataset } from "./dataset";
import { isFull } from "./full";
import { loadItemLinks } from "./item-links";
import { allProducts, index, toProfile, type PublicProduct, type PublicProfile } from "./public";
import { indexShared, othersOf, rankShared, type RankedItem } from "./shared";

// Discovery across creators: who else recommends a product, what is
// recommended most, and the directory of creators. Cached like public.ts.

async function sharedIndex() {
  const [ds, links] = await Promise.all([loadDataset(), loadItemLinks()]);
  const ix = index(ds);
  const products = allProducts(ds, ix, new Date()).map((x) => x.p);
  return { ds, ix, products, shared: indexShared(products, links) };
}

/** A3: the other creators with this product, their own words first and sponsor reads apart. */
export async function getOthers(productId: string): Promise<{ recommended: PublicProduct[]; sponsored: PublicProduct[] }> {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const { products, shared } = await sharedIndex();
  const product = products.find((p) => p.id === productId);
  return product ? othersOf(product, shared) : { recommended: [], sponsored: [] };
}

export type Face = { username: string; name: string; avatar?: string };

async function alsoByProduct(): Promise<Record<string, Face[]>> {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const { products, shared } = await sharedIndex();
  return Object.fromEntries(products.flatMap((p) => {
    const by = othersOf(p, shared).recommended.map(({ creator }) => ({ username: creator.username, name: creator.name, avatar: creator.avatar }));
    return by.length ? [[p.id, by]] : [];
  }));
}
/** For cards: who else recommends each product, only for the products somebody else does. React's cache() reads it once per page, however many cards ask. */
export const getAlso = cache(alsoByProduct);

export type MostRecommended = RankedItem<PublicProduct>;

/** Everything two or more creators recommend of their own accord. */
export async function getMostRecommended(): Promise<MostRecommended[]> {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const { products, shared } = await sharedIndex();
  return rankShared(products, shared);
}

export interface DirectoryEntry { profile: PublicProfile; products: number; lists: number; /** Their newest products that have a picture. */ latest: PublicProduct[] }

/** The creators directory: every public creator with something on their page. Full pages come before small ones (full.ts), then the most followed, then the fullest. */
export async function getDirectory(): Promise<DirectoryEntry[]> {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const ds = await loadDataset();
  const ix = index(ds);
  const byCreator = new Map<string, PublicProduct[]>();
  for (const { p } of allProducts(ds, ix, new Date())) byCreator.set(p.creator.id, [...(byCreator.get(p.creator.id) ?? []), p]);
  return ds.profiles
    .flatMap((row) => {
      const products = byCreator.get(row.id);
      if (!products) return [];
      return [{ profile: toProfile(row, ix), products: products.length, lists: new Set(products.map((p) => p.list.slug)).size, latest: products.filter((p) => p.image).slice(0, 4) }];
    })
    .sort((a, b) => Number(isFull(b.products)) - Number(isFull(a.products)) || b.profile.followers - a.profile.followers || b.products - a.products || a.profile.name.localeCompare(b.profile.name));
}
