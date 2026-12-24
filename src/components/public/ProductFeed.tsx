import { AlsoLine } from "@/components/discover/AlsoRecommended";
import { ForViewer } from "@/components/frame/ForViewer";
import { IconToggle } from "@/components/social/controls";
import { Icon, ProductCard } from "@/components/ui";
import type { PublicProduct, PublicProfile } from "@/lib/data/public";
import { ordinal } from "@/lib/format";
import { withoutLeadingName, withoutLinks } from "@/lib/review-text";
import { CardGallery } from "./CardGallery";
import { SeenCode } from "./SeenCode";
import { SourceLine } from "./SourceLine";

/** The action row of a product card on the public pages: like, save, and "Go to product". (Comments are v2.) */
export function ProductActions({ product }: { product: PublicProduct }) {
  return (
    <div className="fv-product-actions">
      <ForViewer>
        {(viewer) => (
          <>
            <IconToggle icon="heart" label="Like" target={{ like: product.id }} on={!!viewer?.likedProducts.has(product.id)} count={product.likes} />
            <IconToggle icon="bookmark" label="Save" target={{ saveProduct: product.id }} on={!!viewer?.savedProducts.has(product.id)} />
          </>
        )}
      </ForViewer>
      {product.url ? (
        <a className="fv-icon-btn fv-icon-btn-right" href={product.url} target="_blank" rel="noopener">
          Go to product <Icon name="external-link" size="sm" />
        </a>
      ) : null}
    </div>
  );
}

/**
 * Products stacked as cards separated by hairlines, never a grid.
 * `as="profile"` heads each card with the creator and list name (Products and
 * Codes tabs); `as="list"` heads it with its number when the list is numbered;
 * `as="mixed"` is for several creators together (feed, saved, search): each
 * card is headed by its own creator.
 */
export function ProductFeed({ products, profile, as, numbered }: { products: PublicProduct[]; profile?: PublicProfile; as: "profile" | "list" | "mixed"; numbered?: boolean }) {
  return (
    <>
      {products.map((p) => (
        <ProductCard
          key={p.id}
          creator={as === "mixed" ? { name: p.creator.username, person: p.creator.name, avatar: p.creator.avatar } : as === "profile" && profile ? { name: profile.username, person: profile.name, avatar: profile.avatar } : undefined}
          listName={as === "list" ? undefined : p.list.name}
          number={as === "list" && numbered ? ordinal(p.position) : undefined}
          product={{ name: p.name, image: p.image, brand: p.brandHidden ? undefined : p.brand, brandLogo: p.brandLogo, brandBadge: p.brandBadge, brandMark: p.brandMark }}
          review={withoutLinks(withoutLeadingName(p.review, p.name, p.brand))}
          reviewNote={<>{p.source ? <SourceLine source={p.source} /> : null}<AlsoLine product={p} /></>}
          codeSlot={p.code ? <SeenCode code={p.code} /> : undefined}
          href={p.href}
          imageRatio="4 / 3"
          media={p.images.length > 1 ? <CardGallery images={p.images} name={p.name} href={p.href} ratio="4 / 3" /> : undefined}
          actions={<ProductActions product={p} />}
        />
      ))}
    </>
  );
}
