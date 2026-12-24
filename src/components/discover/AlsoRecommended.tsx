import Link from "next/link";
import { Avatar } from "@/components/ui";
import { getOthers } from "@/lib/data/discover";
import type { PublicProduct } from "@/lib/data/public";
import { cardText } from "@/lib/review-text";
import "./discover.css";

/**
 * Under a product: the other creators who recommend the same thing, each with
 * the start of their own review, leading to it. A creator who only read an ad
 * for it is named apart and quoted nowhere: that is not a recommendation.
 *
 * Not in the design system: assembled from Avatar and the card's review type.
 */
export async function AlsoRecommended({ product }: { product: PublicProduct }) {
  const { recommended, sponsored } = await getOthers(product.id);
  if (!recommended.length && !sponsored.length) return null;
  return (
    <section className="also" id="also">
      {recommended.length ? (
        <>
          <h2 className="heading-5">Also recommended by</h2>
          {recommended.map((p) => (
            // The whole block is one link, so a tap anywhere opens that creator's review.
            <Link className="also-item" key={p.id} href={p.href}>
              <span className="app-row">
                <Avatar name={p.creator.name} src={p.creator.avatar} size={40} />
                <span className="app-row-text">
                  <span className="also-name body-sm app-strong">{p.creator.name}</span>
                  <span className="caption app-muted" title={p.addedExact}>In {p.list.name} · {p.added}</span>
                </span>
              </span>
              <span className="fv-product-review">{cardText(p.review, p.name, p.brand)}</span>
            </Link>
          ))}
        </>
      ) : null}
      {sponsored.length ? (
        <p className="caption app-muted also-paid">
          A sponsor of{" "}
          {sponsored.map((p, i) => (
            <span key={p.id}>
              {i ? (i === sponsored.length - 1 ? " and " : ", ") : ""}
              <Link href={p.href}>{p.creator.name}</Link>
            </span>
          ))}
        </p>
      ) : null}
    </section>
  );
}
