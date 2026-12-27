import type { ListRow, ProfileRow } from "./dataset";
import { datedAt, inListOrder, touchedAt, type DatedReview } from "./dated";
import type { ItemLinks } from "./shared";

// The light side of the public data: every product as a name, a picture and a
// place, without its review. Enough for everything that looks across creators.
// Pure, so it can be tested without the data loader.

export interface CatalogueRow {
  id: string; list_id: string; owner_id: string; slug: string; name: string; brand: string | null; image_url: string | null; position: number;
  /** The thing itself, shared by every creator who has it, and whether it is a book (20261224220000_shared_items.sql). */
  item_id: string | null; is_book: boolean;
  /** Its brand's row (20261224100000_brands.sql); none for a book, whose "brand" is its author. */
  brand_id: string | null;
  /** Its review, without the words. `sponsored`: the creator was paid for it. */
  review: DatedReview & { sponsored?: boolean | null };
}

export interface Entry {
  id: string; slug: string; name: string; brand?: string; image?: string;
  list: { id: string; name: string; slug: string; href: string }; position: number; href: string;
  creator: { id: string; username: string; name: string; avatar?: string };
  /** When it counts as recommended (dated.ts). */
  datedAt: string;
  /** When it was published or its review last changed here (dated.ts). */
  touchedAt: string;
  item?: string; book: boolean; sponsored: boolean;
  /** Its brand is a brand, not a book's author. */
  branded: boolean;
}

export const publicLists = <L extends Pick<ListRow, "owner_id" | "is_public" | "position">>(lists: L[], ownerId: string) =>
  lists.filter((l) => l.owner_id === ownerId && l.is_public).sort((a, b) => a.position - b.position);

/** Every reviewed product in a public list of a public profile, newest first. */
export function entriesOf({ profiles, lists, products }: { profiles: ProfileRow[]; lists: ListRow[]; products: CatalogueRow[] }): Entry[] {
  const inList = Map.groupBy(products.filter((p) => p.review?.published_at), (p) => p.list_id);
  return profiles.filter((o) => o.is_public).flatMap((owner) =>
    publicLists(lists, owner.id).flatMap((l) => {
      const href = `/${owner.username}/${l.slug}`;
      return inListOrder(inList.get(l.id) ?? [], owner, (p) => p.review).map((p, i): Entry => ({
        id: p.id, slug: p.slug, name: p.name, brand: p.brand ?? undefined, image: p.image_url ?? undefined,
        list: { id: l.id, name: l.name, slug: l.slug, href }, position: i + 1, href: `${href}/${p.slug}`,
        creator: { id: owner.id, username: owner.username, name: owner.display_name, avatar: owner.avatar_url ?? undefined },
        datedAt: datedAt(p.review), touchedAt: touchedAt(p.review), item: p.item_id ?? undefined, book: p.is_book, sponsored: p.review.sponsored === true, branded: !!p.brand_id,
      }));
    }),
  ).sort((a, b) => b.datedAt.localeCompare(a.datedAt));
}

/** What shared.ts needs to know which entries are one thing. */
export const linksOf = (entries: Entry[]): ItemLinks => ({
  products: entries.flatMap((e) => (e.item ? [{ id: e.id, item: e.item, book: e.book }] : [])),
  sponsored: entries.flatMap((e) => (e.sponsored ? [e.id] : [])),
});
