import "server-only";
import { cache } from "react";
import type { Face } from "@/components/discover/AlsoLine";
import type { Entry } from "./catalogue";
import { loadFollowCounts, publicData } from "./dataset";
import { isFull } from "./full";
import { catalogue, toProfile, wholeProducts, type PublicProduct, type PublicProfile } from "./public";
import { othersOf, rankShared, type RankedItem } from "./shared";

// Discovery across creators: who else recommends a product, what is
// recommended most, and the directory of creators. Cached like public.ts, and
// worked out on the light catalogue: only the reviews shown are loaded.

/** A3: the other creators with this product, their own words first and sponsor reads apart. */
export async function getOthers(productId: string): Promise<{ recommended: PublicProduct[]; sponsored: Entry[] }> {
  "use cache";
  publicData();
  const { entries, shared } = await catalogue();
  const product = entries.find((e) => e.id === productId);
  if (!product) return { recommended: [], sponsored: [] };
  const { recommended, sponsored } = othersOf(product, shared);
  return { recommended: await wholeProducts(recommended), sponsored };
}

async function alsoByProduct(creatorId: string): Promise<Record<string, Face[]>> {
  "use cache";
  publicData();
  const { entries, shared } = await catalogue();
  return Object.fromEntries(entries.filter((e) => e.creator.id === creatorId).flatMap((e) => {
    const by = othersOf(e, shared).recommended.map(({ creator }) => ({ username: creator.username, name: creator.name, avatar: creator.avatar }));
    return by.length ? [[e.id, by]] : [];
  }));
}
/**
 * Where a brand's badge leads: a search for the brand, for the brands with more than one product
 * here (a link to the one product it is on would be a dead end). By the name as it is written on the product.
 */
export async function getBrandLinks(): Promise<Record<string, string>> {
  "use cache";
  publicData();
  const { entries } = await catalogue();
  const count = new Map<string, number>();
  for (const { brand } of entries) if (brand) count.set(brand.toLowerCase(), (count.get(brand.toLowerCase()) ?? 0) + 1);
  return Object.fromEntries(entries.flatMap(({ brand }) => (brand && count.get(brand.toLowerCase())! > 1 ? [[brand, `/search?q=${encodeURIComponent(brand)}`]] : [])));
}

/** For cards: who else recommends each product of a creator, only for the products somebody else does. React's cache() reads it once per page, however many cards ask. */
export const getAlso = cache(alsoByProduct);

export type MostRecommended = RankedItem<Entry>;

/** Everything two or more creators recommend of their own accord. */
export async function getMostRecommended(): Promise<MostRecommended[]> {
  "use cache";
  publicData();
  const { entries, shared } = await catalogue();
  return rankShared(entries, shared);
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
