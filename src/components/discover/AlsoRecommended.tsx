import Link from "next/link";
import { Avatar } from "@/components/ui";
import { getAlso, getOthers } from "@/lib/data/discover";
import type { PublicProduct } from "@/lib/data/public";
import { namesOf } from "@/lib/data/shared";
import { withoutLeadingName, withoutLinks } from "@/lib/review-text";
import { Faces } from "./Faces";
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
              <span className="fv-product-review">{withoutLinks(withoutLeadingName(p.review, p.name, p.brand))}</span>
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

/** On a card, under the review: "Also recommended by Rich Roll and Kevin Rose". Nothing when nobody else does. */
export async function AlsoLine({ product }: { product: PublicProduct }) {
  const others = (await getAlso())[product.id];
  if (!others) return null;
  return (
    <Link className="also-line caption" href={`${product.href}#also`}>
      <Faces people={others} max={3} />
      <span>Also recommended by {namesOf(others.map((o) => o.name))}</span>
    </Link>
  );
}
