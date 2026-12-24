import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { AlsoRecommended } from "@/components/discover/AlsoRecommended";
import { Gallery } from "@/components/public/Gallery";
import { ReviewText } from "@/components/public/ReviewText";
import { SeenCode } from "@/components/public/SeenCode";
import { SourceLine } from "@/components/public/SourceLine";
import { AppFrame } from "@/components/frame/AppFrame";
import { ForViewer } from "@/components/frame/ForViewer";
import { FollowSmall, IconToggle, SaveButton, ShareIcon } from "@/components/social/controls";
import { Avatar, BrandChip, Button, Icon, TopBar } from "@/components/ui";
import { getListAddresses, getMovedProduct, getProductPage } from "@/lib/data/public";
import { withoutLeadingName } from "@/lib/review-text";
import { isDemo } from "@/lib/data/demo";
import { pageMeta } from "@/lib/share/meta";
import { siteUrl } from "@/lib/share/site";
import { productData } from "@/lib/share/structured";
import { productDescription } from "@/lib/share/text";
import { StructuredData } from "@/components/share/StructuredData";

type Params = Promise<{ username: string; list: string; product: string }>;

// One product of each list is built ahead; the others are built on their first visit and kept (see the list page).
export async function generateStaticParams() {
  const all = (await getListAddresses()).flatMap(({ username, list, product }) => (product ? [{ username, list, product }] : []));
  return all.length ? all : [{ username: "favolist", list: "none", product: "none" }];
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

  return (
    <AppFrame except={profile.username}>
      <StructuredData data={productData(page, siteUrl())} />
      <TopBar
        title={list.name} backHref={list.href} backLabel={`Back to ${list.name}`}
        trailing={<ShareIcon title={`${product.name}, reviewed by ${profile.name}`} label="Share product" />}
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
          {(product.brand && !product.brandHidden) || product.brandMark ? <BrandChip name={product.brand ?? ""} logo={product.brandLogo} badge={product.brandBadge} mark={product.brandMark} /> : null}
        </div>

        <div className="app-row">
          <Avatar name={profile.name} src={profile.avatar} size={40} />
          <div className="app-row-text">
            <Link href={`/${profile.username}`} className="body-sm app-strong" style={{ color: "inherit", textDecoration: "none", display: "block" }}>
              {profile.name}
            </Link>
            <div className="caption app-muted">
              {/* Where it sits ("02 of 3") was dropped on 14 Dec: the list's own page shows the order. */}
              In {list.name}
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
        {product.source ? <SourceLine source={product.source} /> : null}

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
          <ForViewer>
            {(viewer) => (
              <IconToggle icon="heart" label="Like" countWord="like" target={{ like: product.id }} on={!!viewer?.likedProducts.has(product.id)} count={product.likes} />
            )}
          </ForViewer>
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
    </AppFrame>
  );
}
