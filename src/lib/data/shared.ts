// Who recommends the same thing. Pure, so it can be tested without the data
// loader: it is given the public products, newest first, and which of them
// are one item (item-links.ts).
//
// Two rules hold everywhere:
//   * a sponsor's read counts like any other recommendation, in the ranking
//     too (Vini, 1 Jan 2027: creators choose sponsors they like), and always
//     says "Sponsored", also where only a number is shown;
//   * a creator counts once, however many times they list a thing.

export interface ItemLinks {
  products: { id: string; item: string; book: boolean }[];
  /** Products whose review the creator was paid for. */
  sponsored: string[];
}

export interface Sharable { id: string; name: string; image?: string; creator: { id: string } }

export interface SharedIndex<P extends Sharable> {
  itemOf: Map<string, string>;
  books: Set<string>;
  /** Per item: one product per creator, newest first; their own words before a sponsor's read. */
  mentions: Map<string, { product: P; sponsored: boolean }[]>;
}

export function indexShared<P extends Sharable>(products: P[], links: ItemLinks): SharedIndex<P> {
  const itemOf = new Map(links.products.map((l) => [l.id, l.item]));
  const books = new Set(links.products.filter((l) => l.book).map((l) => l.item));
  const paid = new Set(links.sponsored);
  const mentions: SharedIndex<P>["mentions"] = new Map();
  for (const product of products) {
    const item = itemOf.get(product.id);
    if (!item) continue;
    const list = mentions.get(item) ?? [];
    const sponsored = paid.has(product.id);
    const same = list.findIndex((m) => m.product.creator.id === product.creator.id);
    if (same < 0) list.push({ product, sponsored });
    else if (list[same].sponsored && !sponsored) list[same] = { product, sponsored };
    mentions.set(item, list);
  }
  return { itemOf, books, mentions };
}

/** The other creators' products of the same item: who recommends it of their own accord first, then who was paid to. */
export function othersOf<P extends Sharable>(product: { id: string; creator: { id: string } }, ix: SharedIndex<P>): { product: P; sponsored: boolean }[] {
  return (ix.mentions.get(ix.itemOf.get(product.id) ?? "") ?? [])
    .filter((m) => m.product.creator.id !== product.creator.id)
    .sort((a, b) => Number(a.sponsored) - Number(b.sponsored)); // a stable sort: newest first within each
}

export interface RankedItem<P extends Sharable> {
  item: string; book: boolean;
  /** What to call it: a book's shortest name ("Awareness", without its subtitle), anything else's fullest ("Momentous Creatine", not "Creatine"). */
  name: string;
  /** The copy the row shows and leads to: the first of `by` with a picture. */
  product: P;
  /** One product per creator who recommends it: outside an ad read first, then the sponsored ones, newest first within each. */
  by: P[];
  /** How many of them, the last ones in `by`, were paid to. */
  paid: number;
}

/**
 * Everything two or more creators recommend, sponsored or not, the most
 * recommended first. Between equals, fewer sponsored ones come first, then the
 * newest recommendation.
 */
export function rankShared<P extends Sharable>(products: P[], ix: SharedIndex<P>): RankedItem<P>[] {
  const age = new Map(products.map((p, i) => [p.id, i])); // products come newest first
  const ranked: RankedItem<P>[] = [];
  for (const [item, mentions] of ix.mentions) {
    if (mentions.length < 2) continue;
    const by = [...mentions].sort((a, b) => Number(a.sponsored) - Number(b.sponsored) || age.get(a.product.id)! - age.get(b.product.id)!).map((m) => m.product);
    const paid = mentions.filter((m) => m.sponsored).length;
    const book = ix.books.has(item);
    const byLength = by.map((p) => p.name).sort((a, b) => a.length - b.length);
    ranked.push({ item, book, by, paid, product: by.find((p) => p.image) ?? by[0], name: book ? byLength[0] : byLength.at(-1)! });
  }
  const newest = (r: RankedItem<P>) => Math.min(...r.by.map((p) => age.get(p.id)!));
  return ranked.sort((a, b) => b.by.length - a.by.length || a.paid - b.paid || newest(a) - newest(b));
}

/** "9 creators, 6 sponsored". */
export const countText = (creators: number, paid: number) =>
  `${creators} creators${!paid ? "" : paid < creators ? `, ${paid} sponsored` : ", all sponsored"}`;

/** How many of these to name before "and 3 others". "and 1 other" takes as much room as the name it hides, so that one is named. */
export const namedOf = (total: number, show = 2) => (total <= show + 1 ? total : show);

/** What stands before the name at `i` of `named`, when `total` people are meant. */
export const joinerOf = (i: number, named: number, total: number) => (i === 0 ? "" : i === named - 1 && named === total ? " and " : ", ");
