import type { ReactNode } from "react";
import { ForViewer } from "@/components/frame/ForViewer";
import { MarksFor, MarksProvider } from "@/components/social/marks";
import { getAlso, getBrands } from "@/lib/data/discover";
import type { PublicProduct, PublicProfile } from "@/lib/data/public";
import { reachLine } from "@/lib/data/brand-reach";
import { ordinal } from "@/lib/format";
import { cardText } from "@/lib/review-text";
import { CardViews, Cards, type CardData } from "./Cards";
import { ViewSwitch } from "./ViewSwitch";

interface FeedProps {
  products: PublicProduct[]; profile?: PublicProfile;
  /**
   * `profile` heads each card with the creator and list name (Products,
   * Codes and Sponsors tabs); `list` heads it with its number when the list is numbered;
   * `mixed` is for several creators together (feed, saved, search): each card
   * is headed by its own creator, whose photo and name lead to their profile.
   * (On `profile` they would lead to the page one is on, so they are no link
   * there.) The list name leads to the list in both. `brand` is `mixed` on the
   * brand's own page, which already says who else recommends it.
   */
  as: "profile" | "list" | "mixed" | "brand"; numbered?: boolean;
}

/**
 * What the cards need, and no more. This is what travels to the browser, for
 * every product on the page, so nothing goes in that a card does not show:
 * the rest of a long review, the other issues' titles, are on the product page.
 */
async function cardsOf({ products, profile, as, numbered }: FeedProps): Promise<CardData[]> {
  const also = new Map(await Promise.all([...new Set(products.map((p) => p.creator.id))].map(async (id) => [id, await getAlso(id)] as const)));
  const brands = await getBrands();
  return products.map((p) => {
    const others = as === "brand" ? undefined : also.get(p.creator.id)?.[p.id];
    const brand = as === "brand" || !p.brand || p.brandMark || p.brandHidden ? undefined : brands[p.brand];
    const reach = reachLine(brand, others?.length ?? 0);
    return {
      id: p.id, name: p.name, href: p.href, image: p.image, images: p.images.length > 1 ? p.images : undefined,
      creator: as === "mixed" || as === "brand" ? { name: p.creator.username, person: p.creator.name, avatar: p.creator.avatar, href: `/${p.creator.username}` } : as === "profile" && profile ? { name: profile.username, person: profile.name, avatar: profile.avatar } : undefined,
      listName: as === "list" ? undefined : p.list.name, listHref: as === "list" ? undefined : p.list.href,
      number: as === "list" && numbered ? ordinal(p.position) : undefined,
      brand: p.brandHidden ? undefined : p.brand, brandLogo: p.brandLogo, brandBadge: p.brandBadge, brandMark: p.brandMark, brandHref: brand?.href,
      text: cardText(p.review, p.name, p.brand),
      source: p.source, sponsored: p.sponsored, code: p.code, also: others, reach: brand && reach ? { href: brand.href, text: reach } : undefined, url: p.url,
    };
  });
}

/** What the person looking has saved arrives once for all the cards (marks.tsx). */
function WithMarks({ products, children }: { products: PublicProduct[]; children: ReactNode }) {
  return (
    <MarksProvider>
      <ForViewer>
        {(viewer) => viewer ? (
          <MarksFor saved={products.flatMap((p) => (viewer.savedProducts.has(p.id) ? [p.id] : []))} />
        ) : null}
      </ForViewer>
      {children}
    </MarksProvider>
  );
}

/** Products stacked as cards separated by hairlines, never a grid. */
export async function ProductFeed(props: FeedProps) {
  return <WithMarks products={props.products}><Cards cards={await cardsOf(props)} /></WithMarks>;
}

/**
 * A creator's products in either layout, with the switch between them above
 * (Products tab, list page). "Rows" is the designed feed of cards with their
 * reviews; "grid" is the compact form Vini asked for on 13 Dec 2026: the
 * picture and the name only, two columns on a phone and three on desktop,
 * with the same gaps and square pictures as the grid of list covers (brand
 * book, Layout). Both are in the page; CSS shows the one chosen.
 *
 * The brand book stacks product cards "never a grid"; this grid is Vini's call
 * and an addition beside the cards, not a replacement. Give the product tile
 * and the switch a README at the next re-export.
 */
export async function ProductViews(props: FeedProps) {
  return (
    <>
      <ViewSwitch />
      <WithMarks products={props.products}><CardViews cards={await cardsOf(props)} /></WithMarks>
    </>
  );
}
