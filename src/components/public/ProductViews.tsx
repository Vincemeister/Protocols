/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { ComponentProps } from "react";
import { Icon } from "@/components/ui";
import type { PublicProduct } from "@/lib/data/public";
import { ProductFeed } from "./ProductFeed";
import { ViewSwitch } from "./ViewSwitch";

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
export function ProductViews(props: ComponentProps<typeof ProductFeed>) {
  return (
    <>
      <ViewSwitch />
      <div className="product-grid app-grid fv-rise">
        {props.products.map((p) => <ProductTile key={p.id} product={p} />)}
      </div>
      <div className="product-rows">
        <ProductFeed {...props} />
      </div>
    </>
  );
}

function ProductTile({ product }: { product: PublicProduct }) {
  return (
    <Link className="product-tile" href={product.href}>
      <span className="fv-product-image">
        {product.image ? <img src={product.image} alt="" loading="lazy" /> : <Icon name="image" />}
      </span>
      <span className="product-tile-name body-sm app-strong">{product.name}</span>
    </Link>
  );
}
