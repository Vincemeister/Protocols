import { brandKey } from "../brands/name.ts";
import { slugify } from "../creator/slug.ts";

// How many creators recommend a brand, whichever of its products they have.
// "Also recommended by" (shared.ts) keeps to the exact same product, so AG1 and
// AG1 Next Gen each name only their own creators; this says how far the brand
// itself reaches (Vini, 27 Dec 2026: "so that people see, oh, actually a lot
// of creators recommended AG1"). Pure, so it can be tested.

export interface Branded { brand?: string; /** Its brand has a row of its own: a book's "brand" is its author, who has none. */ branded: boolean; sponsored: boolean; creator: { id: string } }

export interface BrandReach<P extends Branded = Branded> {
  slug: string; name: string; href: string;
  /** Everyone who has something of the brand, each counted once. */
  creators: number;
  /** Those of them who were paid for every product of it they have. */
  paid: number;
  products: P[];
}

/** The last part of a brand's address, the same for every spelling of it; empty when nothing of the name can stand in one. */
export const brandSlug = (name: string) => slugify(brandKey(name), "");

/** Every brand by its slug, its products in the order given. */
export function brandsOf<P extends Branded>(products: P[]): Map<string, BrandReach<P>> {
  const groups = Map.groupBy(products.filter((p) => p.branded && p.brand), (p) => brandSlug(p.brand!));
  groups.delete("");
  return new Map([...groups].map(([slug, items]) => {
    const all = new Set(items.map((p) => p.creator.id));
    const unpaid = new Set(items.filter((p) => !p.sponsored).map((p) => p.creator.id));
    return [slug, { slug, name: usual(items.map((p) => p.brand!)), href: `/brand/${slug}`, creators: all.size, paid: all.size - unpaid.size, products: items }];
  }));
}

/** The spelling used most; the first of those used equally often. */
function usual(names: string[]) {
  const count = new Map<string, number>();
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
  return [...count].reduce((best, next) => (next[1] > best[1] ? next : best))[0];
}

/** "recommended by 7 creators, 5 of them sponsored". */
export function reachText({ creators, paid }: Pick<BrandReach, "creators" | "paid">): string {
  const who = `recommended by ${creators} ${creators === 1 ? "creator" : "creators"}`;
  if (!paid) return who;
  if (paid < creators) return `${who}, ${paid} of them sponsored`;
  return `${who}, ${["", "", "both "][creators] ?? "all "}sponsored`;
}

/**
 * The line under a product, or nothing when it would only repeat what "Also
 * recommended by" says: `others` is how many other creators have this very product.
 */
export const reachLine = (brand: Pick<BrandReach, "name" | "creators" | "paid"> | undefined, others: number) =>
  brand && brand.creators > others + 1 ? `${brand.name} is ${reachText(brand)}` : undefined;
