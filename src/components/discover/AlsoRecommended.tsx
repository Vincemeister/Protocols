import Link from "next/link";
import { Avatar, Badge } from "@/components/ui";
import { getOthers } from "@/lib/data/discover";
import type { PublicProduct } from "@/lib/data/public";
import { cardText } from "@/lib/review-text";
import "./discover.css";

/**
 * Under a product: the other creators who recommend the same thing, each with
 * the start of their own review, leading to it. A creator who was paid to
 * mention it says so beside their name, and comes after those who were not.
 *
 * Not in the design system: assembled from Avatar, Badge and the card's review type.
 */
export async function AlsoRecommended({ product }: { product: PublicProduct }) {
  const others = await getOthers(product.id);
  if (!others.length) return null;
  return (
    <section className="also" id="also">
      <h2 className="heading-5">Also recommended by</h2>
      {others.map((p) => (
        // The whole block is one link, so a tap anywhere opens that creator's review.
        <Link className="also-item" key={p.id} href={p.href}>
          <span className="app-row">
            <Avatar name={p.creator.name} src={p.creator.avatar} size={40} />
            <span className="app-row-text">
              <span className="body-sm app-strong"><span className="also-name">{p.creator.name}</span>{p.sponsored ? <>{" "}<Badge label="Sponsored" /></> : null}</span>
              <span className="caption app-muted" title={p.addedExact}>In {p.list.name} · {p.added}</span>
            </span>
          </span>
          <span className="fv-product-review">{cardText(p.review, p.name, p.brand)}</span>
        </Link>
      ))}
    </section>
  );
}
