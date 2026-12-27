import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { AlsoRecommended } from "@/components/discover/AlsoRecommended";
import { MoreInList } from "@/components/discover/More";
import { BrandLine } from "@/components/discover/BrandLine";
import { reachLine } from "@/lib/data/brand-reach";
import { getAlso, getBrands } from "@/lib/data/discover";
import { Gallery } from "@/components/public/Gallery";
import { ReviewText } from "@/components/public/ReviewText";
import { SeenCode } from "@/components/public/SeenCode";
import { SourceLine } from "@/components/public/SourceLine";
import { AppFrame } from "@/components/frame/AppFrame";
import { ForViewer } from "@/components/frame/ForViewer";
import { FollowSmall, SaveButton, ShareIcon } from "@/components/social/controls";
import { Avatar, BrandChip, Button, Icon, TopBar } from "@/components/ui";
import { SAMPLE, getMovedProduct, getProductPage } from "@/lib/data/public";
import { withoutLeadingName } from "@/lib/review-text";
import { isDemo } from "@/lib/data/demo";
import { pageMeta } from "@/lib/share/meta";
import { siteUrl } from "@/lib/share/site";
import { productData } from "@/lib/share/structured";
import { productDescription } from "@/lib/share/text";
import { StructuredData } from "@/components/share/StructuredData";

type Params = Promise<{ username: string; list: string; product: string }>;

// Only the sample is built ahead (see SAMPLE); every product page is built on its first visit and kept.
export function generateStaticParams() {
  return [{ username: SAMPLE, list: SAMPLE, product: SAMPLE }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { username, list, product } = await params;
  const page = await getProductPage(username, list, product);
  if (!page) return { title: "Not found" };
  return pageMeta({
    // "Reviewed" is said of a creator's own review; a quoted one was a recommendation somewhere else.
    title: `${page.product.name}, ${page.product.source ? "recommended" : "reviewed"} by ${page.profile.name}`,
    description: productDescription(page.product), path: page.product.href, type: "article", hidden: isDemo(page.profile.id),
  });
}

// A3 Product page: the full review (never clamped), the image, brand and referral code.
export default async function ProductPage({ params }: { params: Params }) {
  const { username, list: listSlug, product: productSlug } = await params;
  const page = await getProductPage(username, listSlug, productSlug);
  if (!page) {
    const moved = await getMovedProduct(username, productSlug);
    if (moved) permanentRedirect(moved);
    notFound();
  }
  const { profile, list, product } = page;
  const chip = (product.brand && !product.brandHidden) || product.brandMark
    ? <BrandChip name={product.brand ?? ""} logo={product.brandLogo} badge={product.brandBadge} mark={product.brandMark} /> : null;
  const brand = product.brand && !product.brandMark && !product.brandHidden ? (await getBrands())[product.brand] : undefined;
  const brandHref = brand?.href;
  const reach = reachLine(brand, (await getAlso(profile.id))[product.id]?.length ?? 0);

  return (
    <AppFrame except={profile.username}>
      <StructuredData data={productData(page, siteUrl())} />
      <TopBar
        title={list.name} titleHref={list.href} backHref={list.href} backLabel="Back"
        trailing={<ShareIcon title={`${product.name}, ${product.source ? "recommended" : "reviewed"} by ${profile.name}`} label="Share product" />}
      />
      <ForViewer>
        {(viewer) =>
          viewer?.profile?.id === profile.id ? (
            <div className="owner-bar">
              <Button variant="tertiary" size="sm" icon="pencil" href={`/create/${product.id}`} label="Edit product" />
            </div>
          ) : null
        }
      </ForViewer>
      <Gallery images={product.images} name={product.name} />
      <div className="product-body">
        <div className="product-title">
          <div>
            <h2 className="heading-4">{product.name}</h2>
            {product.domain ? <p className="caption app-muted">Via {product.domain}</p> : null}
          </div>
          {chip && brandHref ? <Link className="brand-link" href={brandHref} aria-label={`More from ${product.brand}`}>{chip}</Link> : chip}
        </div>

        <div className="app-row">
          <Link className="card-photo-link" href={`/${profile.username}`} tabIndex={-1} aria-hidden="true"><Avatar name={profile.name} src={profile.avatar} size={40} /></Link>
          <div className="app-row-text">
            <Link href={`/${profile.username}`} className="body-sm app-strong quiet-link is-block">
              {profile.name}
            </Link>
            <div className="caption app-muted">
              {/* Where it sits ("02 of 3") was dropped on 14 Dec: the list's own page shows the order. */}
              In <Link className="quiet-link" href={list.href}>{list.name}</Link>
              {page.usedIn.map((p, i) => (
                <span key={p.href}>{i ? ", " : " · Used in "}<Link className="quiet-link" href={p.href}>{p.name}</Link></span>
              ))}
            </div>
          </div>
          <ForViewer>
            {(viewer) =>
              viewer?.profile?.id === profile.id ? null : <FollowSmall profileId={profile.id} following={!!viewer?.following.has(profile.id)} />
            }
          </ForViewer>
        </div>

        {/* A long review keeps its paragraphs, and its web addresses are links. An opening that only repeats the product's name is not shown: the name is the page's title. */}
        <ReviewText text={withoutLeadingName(product.review, product.name, product.brand)} />
        <SourceLine source={product.source} sponsored={product.sponsored} />
        {brand && reach ? <BrandLine line={{ href: brand.href, text: reach }} /> : null}

        {product.code ? <SeenCode code={product.code} /> : null}

        <div className="product-cta">
          {product.url ? (
            <Button variant="primary" size="lg" href={product.url} newTab>
              Go to product <Icon name="external-link" />
            </Button>
          ) : null}
          <ForViewer>
            {(viewer) => (
              <SaveButton
                size="lg" ariaLabel="Save product" target={{ saveProduct: product.id }} on={!!viewer?.savedProducts.has(product.id)}
                style={{ padding: "0 var(--space-3)" }}
              />
            )}
          </ForViewer>
        </div>

        <div className="fv-product-actions product-meta">
          <span className="caption app-muted" title={product.addedExact}>
            {/* A curated review is dated by the issue or episode it comes from: "added" would be about us, not the creator. */}
            {product.addedFromSource ? "Recommended" : "Added"} {product.added}
            {product.edited ? ` · edited ${product.edited}` : ""}
          </span>
        </div>
        {profile.curated ? (
          <p className="caption profile-curated">
            Quoted by Favolist from what {profile.name} has said in public. <Link href={`/claim/${profile.username}/changes?product=${product.id}`}>Ask for changes</Link>
          </p>
        ) : null}
      </div>
      <AlsoRecommended product={product} />
      <MoreInList list={list} products={page.more} />
    </AppFrame>
  );
}
