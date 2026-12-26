import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Avatar } from "./Avatar";
import type { ShopMark } from "@/lib/shop-mark";
import { BrandChip, type BrandBadge } from "./BrandChip";
import { CodeFrame } from "./CodeFrame";
import { Icon } from "./Icon";
import { CARD, Photo } from "./Photo";

export interface ProductCardProps {
  /** Shown top left with the list name. Leave out on a list page, where `number` takes its place. */
  creator?: { name: string; avatar?: string; /** Beyond index.d.ts: the person's name, when `name` is the username. The avatar takes its initials and tone from it, so it looks the same as on their page. */ person?: string; /** Beyond index.d.ts: their profile. The photo, the name and the list name under it become one link to it. */ href?: string };
  listName?: string;
  product: { name: string; image?: string; brand?: string; brandLogo?: string; brandBadge?: BrandBadge; brandMark?: ShopMark; url?: string };
  /** The creator's own words. Mandatory: a product without a review is not shown. Clamped to 3 lines here, full on the product page. */
  review: string;
  code?: string;
  /** e.g. "10% off with". */
  codeLabel?: string;
  likes?: number;
  comments?: number;
  // --- Beyond index.d.ts, for the designed screens (A1 Products tab, A2 list page) ---
  /** Position in a numbered list ("01"), top left instead of the creator. */
  number?: string;
  /** The product page: the picture, the title and the review all link to it, so a tap anywhere on the
   *  product opens its whole review (Vini, 20 Dec 2026: visitors tapped the text, nothing happened, and went
   *  straight to the shop without reading the review). The action row keeps its own buttons. */
  href?: string;
  /** Image frame ratio; the screens use "4 / 3" in lists (the component default is square). */
  imageRatio?: CSSProperties["aspectRatio"];
  /** Load the picture with the page: for the first cards of a feed. */
  eager?: boolean;
  /** Replaces the default action row (like, comment, share, go to product). */
  actions?: ReactNode;
  /** Straight under the review: where a quoted review comes from (seed pipeline). */
  reviewNote?: ReactNode;
  /** Replaces the plain code frame, for a code that says more about itself (sponsor, last seen). */
  codeSlot?: ReactNode;
  /** Replaces the single picture, for a product with several: the public pages pass a swipeable gallery (`CardGallery`). */
  media?: ReactNode;
}

export function ProductCard({
  creator, listName, product, review, code, codeLabel, likes, comments, number, href, imageRatio, actions, reviewNote, codeSlot, media, eager,
}: ProductCardProps) {
  const image = product.image ? <Photo src={product.image} {...CARD} eager={eager} alt={product.name || ""} /> : <Icon name="image" size="lg" />;
  const frameStyle = imageRatio ? { aspectRatio: imageRatio } : undefined;
  const byline = creator ? (
    <>
      <Avatar name={creator.person ?? creator.name} src={creator.avatar} size={40} />
      <div>
        <div className="fv-name">{creator.name}</div>
        {listName ? <div className="fv-list">{listName}</div> : null}
      </div>
    </>
  ) : null;
  return (
    <article className="fv-product">
      <div className="fv-product-head">
        {creator ? (
          creator.href ? <Link className="fv-product-creator card-creator-link" href={creator.href}>{byline}</Link> : <div className="fv-product-creator">{byline}</div>
        ) : (
          <div className="fv-overline">{number}</div>
        )}
        {product.brand || product.brandMark ? <BrandChip name={product.brand ?? ""} logo={product.brandLogo} badge={product.brandBadge} mark={product.brandMark} /> : null}
      </div>
      {media ?? (href ? (
        <Link className="fv-product-image" href={href} aria-label={product.name} style={frameStyle}>{image}</Link>
      ) : (
        <div className="fv-product-image" style={frameStyle}>{image}</div>
      ))}
      <h3 className="fv-product-title">
        {href ? <Link href={href} style={{ color: "inherit", textDecoration: "none" }}>{product.name}</Link> : product.name}
      </h3>
      <p className="fv-product-review">
        {href ? <Link className="card-review-link" href={href} tabIndex={-1}>{review}</Link> : review}
      </p>
      {reviewNote}
      {codeSlot ?? (code ? <CodeFrame label={codeLabel || "Code"} code={code} /> : null)}
      {actions ?? (
        <div className="fv-product-actions">
          <button className="fv-icon-btn" type="button" aria-label={likes == null ? "Like" : undefined}>
            <Icon name="heart" />
            {likes}
          </button>
          <button className="fv-icon-btn" type="button" aria-label={comments == null ? "Comment" : undefined}>
            <Icon name="message-circle" />
            {comments}
          </button>
          <button className="fv-icon-btn" type="button" aria-label="Share">
            <Icon name="share" />
          </button>
          {product.url ? (
            <a className="fv-icon-btn fv-icon-btn-right" href={product.url} target="_blank" rel="noopener">
              Go to product <Icon name="external-link" size="sm" />
            </a>
          ) : null}
        </div>
      )}
    </article>
  );
}
