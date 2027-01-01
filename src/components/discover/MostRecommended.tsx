import Link from "next/link";
import { AppFrame } from "@/components/frame/AppFrame";
import { EmptyState, Icon, Photo, Tabs, TopBar } from "@/components/ui";
import { getMostRecommended, type MostRecommended } from "@/lib/data/discover";
import { countText } from "@/lib/data/shared";
import { ordinal } from "@/lib/format";
import { Names } from "./AlsoLine";
import { Faces } from "./Faces";
import "@/components/me/me.css";
import "./discover.css";

export type Kind = "all" | "books" | "other";
const BASE = "/most-recommended";

/**
 * The products that two or more creators recommend, the most recommended
 * first. Sponsored recommendations count and are marked, in the number and
 * beside the name (src/lib/data/shared.ts). A row leads to one review, which
 * has the others below it.
 */
export async function MostRecommendedScreen({ kind }: { kind: Kind }) {
  const all = await getMostRecommended();
  const books = all.filter((i) => i.book), other = all.filter((i) => !i.book);
  const shown = kind === "books" ? books : kind === "other" ? other : all;
  return (
    <AppFrame current="Most recommended">
      <TopBar title="Most recommended" backHref="/search" backLabel="Back to search" />
      {all.length ? (
        <>
          <p className="discover-intro body-sm app-muted">What more than one creator recommends, in their own words. Sponsored ones count too, and say so.</p>
          {/* Books outnumber everything else, so each has a page of its own once there are both. */}
          {(books.length && other.length) || kind !== "all" ? (
            <Tabs
              selected={kind}
              items={[
                { id: "all", label: "All", count: all.length, href: BASE },
                { id: "books", label: "Books", count: books.length, href: `${BASE}/books` },
                { id: "other", label: "Everything else", count: other.length, href: `${BASE}/other` },
              ]}
            />
          ) : null}
        </>
      ) : null}
      {shown.length ? (
        <ol className="ranking">
          {shown.map((item, i) => <Row key={item.item} item={item} place={i + 1} />)}
        </ol>
      ) : (
        <EmptyState icon="user" title="Nothing here yet" message="A product shows up here once two creators recommend it." action={{ label: "See all creators", href: "/creators", variant: "tertiary" }} />
      )}
    </AppFrame>
  );
}

const Picture = ({ item }: { item: MostRecommended }) => (
  <span className="fv-product-image">{item.product.image ? <Photo src={item.product.image} widths={[480]} /> : <Icon name="image" />}</span>
);

function Row({ item, place }: { item: MostRecommended; place: number }) {
  // "All sponsored" above the name has said it for everyone.
  const some = item.paid < item.by.length;
  const creators = item.by.map((p) => ({ username: p.creator.username, name: p.creator.name, avatar: p.creator.avatar, sponsored: some && p.sponsored }));
  return (
    <li>
      <Link className="ranking-row" href={item.product.href}>
        <Picture item={item} />
        <span className="ranking-text">
          <span className="fv-overline">{ordinal(place)} · {countText(item.by.length, item.paid)}</span>
          <span className="ranking-name heading-5">{item.name}</span>
          {/* A book's brand is its author, who belongs beside the title here (only the brand chip never shows them). */}
          {item.product.brand && (item.book || !item.name.toLowerCase().includes(item.product.brand.toLowerCase())) ? <span className="body-sm app-muted">{item.product.brand}</span> : null}
          <span className="ranking-by caption app-muted">
            <Faces people={creators} />
            <span><Names people={creators} counted /></span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** A section's overline with the way to all of it at the right. */
export function SectionHead({ title, href, all }: { title: string; href: string; all: string }) {
  return (
    <div className="me-section section-head">
      <h2 className="fv-overline">{title}</h2>
      <Link className="caption" href={href} aria-label={all}>See all</Link>
    </div>
  );
}

/** The first few as a row that swipes sideways: the start of the search screen. */
export function MostRecommendedStrip({ items }: { items: MostRecommended[] }) {
  if (!items.length) return null;
  return (
    <>
      <SectionHead title="Most recommended" href={BASE} all="See all of the most recommended products" />
      <ul className="strip">
        {items.slice(0, 8).map((item) => (
          <li key={item.item}>
            <Link className="product-tile" href={item.product.href}>
              <Picture item={item} />
              <span className="strip-text">
                <span className="strip-name body-sm app-strong">{item.name}</span>
                <span className="caption app-muted">{countText(item.by.length, item.paid)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
