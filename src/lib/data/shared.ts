// Who recommends the same thing. Pure, so it can be tested without the data
// loader: it is given the public products, newest first, and which of them
// are one item (item-links.ts).
//
// Two rules hold everywhere (Vini: a sponsor's product is not "mentioned from
// his own will"):
//   * a sponsor's read is shown among the others with a "Sponsored" tag, and
//     never counted in the ranking;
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
  /** The copy the row shows and leads to: the newest one with a picture. */
  product: P;
  /** One product per creator who recommends it, newest first. */
  by: P[];
}

/** Everything two or more creators recommend, the most recommended first; the newest recommendation breaks a tie. */
export function rankShared<P extends Sharable>(products: P[], ix: SharedIndex<P>): RankedItem<P>[] {
  const age = new Map(products.map((p, i) => [p.id, i])); // products come newest first
  const ranked: RankedItem<P>[] = [];
  for (const [item, mentions] of ix.mentions) {
    const by = mentions.filter((m) => !m.sponsored).map((m) => m.product);
    if (by.length < 2) continue;
    by.sort((a, b) => age.get(a.id)! - age.get(b.id)!);
    const book = ix.books.has(item);
    const byLength = by.map((p) => p.name).sort((a, b) => a.length - b.length);
    ranked.push({ item, book, by, product: by.find((p) => p.image) ?? by[0], name: book ? byLength[0] : byLength.at(-1)! });
  }
  return ranked.sort((a, b) => b.by.length - a.by.length || age.get(a.by[0].id)! - age.get(b.by[0].id)!);
}

/** How many of these to name before "and 3 others". "and 1 other" takes as much room as the name it hides, so that one is named. */
export const namedOf = (total: number, show = 2) => (total <= show + 1 ? total : show);

/** What stands before the name at `i` of `named`, when `total` people are meant. */
export const joinerOf = (i: number, named: number, total: number) => (i === 0 ? "" : i === named - 1 && named === total ? " and " : ", ");

/** "Rich Roll", "Rich Roll and Kevin Rose", "Rich Roll, Kevin Rose and 3 others". */
export function namesOf(names: string[], show = 2): string {
  const named = namedOf(names.length, show);
  const text = names.slice(0, named).map((name, i) => joinerOf(i, named, names.length) + name).join("");
  return names.length > named ? `${text} and ${names.length - named} others` : text;
}
