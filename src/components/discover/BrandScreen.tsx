import { AppFrame } from "@/components/frame/AppFrame";
import { ProductFeed } from "@/components/public/ProductFeed";
import { TopBar } from "@/components/ui";
import { reachText } from "@/lib/data/brand-reach";
import type { BrandPage } from "@/lib/data/discover";
import "@/components/me/me.css";
import "./discover.css";

/**
 * One brand: every creator who has something of it, which product, and their
 * own words. What nobody was paid for comes first, sponsored products after it
 * under their own heading. Not in the design system: the feed's cards under
 * the ranking page's intro and overlines.
 */
export function BrandScreen({ brand }: { brand: BrandPage }) {
  const own = brand.products.filter((p) => !p.sponsored), paid = brand.products.filter((p) => p.sponsored);
  const reach = reachText(brand);
  return (
    <AppFrame current="Search">
      <TopBar title={brand.name} backHref="/search" backLabel="Back" />
      <p className="discover-intro body-sm app-muted">{reach[0].toUpperCase() + reach.slice(1)}, in their own words.</p>
      {own.length ? <ProductFeed products={own} as="brand" /> : null}
      {paid.length ? (
        <>
          {/* With nothing unpaid above it, the line at the top has said it. */}
          {own.length ? <div className="me-section"><h2 className="fv-overline">Sponsored</h2></div> : null}
          <ProductFeed products={paid} as="brand" />
        </>
      ) : null}
    </AppFrame>
  );
}
