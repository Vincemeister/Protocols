import Link from "next/link";
import { Icon, ListCard, Photo } from "@/components/ui";
import type { PublicList, PublicProfile } from "@/lib/data/public";
import { plural } from "@/lib/format";
import { SectionHead } from "./MostRecommended";
import "@/components/me/me.css";
import "./discover.css";

// The end of a page leads on. A product used to end at its review and a list
// at its last product, with nothing below but the way back.

/** Under a product: the next ones of its list, as the row that swipes. */
export function MoreInList({ list, products }: { list: { name: string; href: string }; products: { id: string; name: string; href: string; image?: string }[] }) {
  if (!products.length) return null;
  return (
    <section className="more">
      <SectionHead title={`More in ${list.name}`} href={list.href} all={`See all of ${list.name}`} />
      <ul className="strip">
        {products.map((p) => (
          <li key={p.id}>
            <Link className="product-tile" href={p.href}>
              <span className="fv-product-image">{p.image ? <Photo src={p.image} widths={[480]} /> : <Icon name="image" />}</span>
              <span className="strip-name body-sm app-strong">{p.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Under a list: the creator's other lists, six at most (three rows on a phone, two on desktop). */
export function MoreLists({ profile, lists }: { profile: PublicProfile; lists: PublicList[] }) {
  if (!lists.length) return null;
  return (
    <section className="more">
      <SectionHead title={`More lists by ${profile.name}`} href={`/${profile.username}`} all={`See all lists by ${profile.name}`} />
      <div className="app-grid">
        {lists.slice(0, 6).map((l) => (
          <ListCard key={l.id} size="sm" name={l.name} count={plural(l.productCount, "product")} cover={l.cover} pictures={l.pictures} href={l.href} />
        ))}
      </div>
    </section>
  );
}
