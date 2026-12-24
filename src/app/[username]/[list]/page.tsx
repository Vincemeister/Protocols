import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/frame/AppFrame";
import { ForViewer } from "@/components/frame/ForViewer";
import { ProductViews } from "@/components/public/ProductFeed";
import { FollowSmall, SaveButton, ShareIcon } from "@/components/social/controls";
import { Avatar, Button, CoverMosaic, EmptyState, Photo, TopBar } from "@/components/ui";
import { getListAddresses, getListPage } from "@/lib/data/public";
import { plural } from "@/lib/format";
import { isDemo } from "@/lib/data/demo";
import { pageMeta } from "@/lib/share/meta";
import { siteUrl } from "@/lib/share/site";
import { listData } from "@/lib/share/structured";
import { listDescription } from "@/lib/share/text";
import { StructuredData } from "@/components/share/StructuredData";

type Params = Promise<{ username: string; list: string }>;

// Naming some addresses here is also what makes Next keep a finished page for the others after their first
// visit. Without it (until 24 Dec 2026) every visit to a list was worked out from the database again.
export async function generateStaticParams() {
  const all = await getListAddresses();
  // At least one is required; "favolist" can never be a profile, so this builds the not-found page.
  return all.length ? all.map(({ username, list }) => ({ username, list })) : [{ username: "favolist", list: "none" }];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { username, list } = await params;
  const page = await getListPage(username, list);
  if (!page) return { title: "Not found" };
  return pageMeta({
    title: `${page.list.name} by ${page.profile.name}`,
    description: listDescription({ name: page.list.name, intro: page.list.intro, owner: page.profile.name, products: page.products.map((p) => p.name) }),
    path: page.list.href, hidden: isDemo(page.profile.id),
  });
}

// A2 List page: one list as a reading experience. Cover, intro, then the products in the creator's order.
export default async function ListPage({ params }: { params: Params }) {
  const { username, list: listSlug } = await params;
  const page = await getListPage(username, listSlug);
  if (!page) notFound();
  const { profile, list, products } = page;
  const profileHref = `/${profile.username}`;

  return (
    <AppFrame except={profile.username}>
      <StructuredData data={listData(page, siteUrl())} />
      <TopBar
        title={profile.username} backHref={profileHref} backLabel={`Back to ${profile.name}`}
        trailing={<ShareIcon title={`${list.name} by ${profile.name}`} label="Share list" />}
      />
      <ForViewer>
        {(viewer) =>
          viewer?.profile?.id === profile.id ? (
            <div className="owner-bar">
              <Button variant="tertiary" size="sm" icon="plus" href={`/create?list=${list.id}`} label="Add a product" />
              <Button variant="tertiary" size="sm" icon="pencil" href={`/lists/${list.id}/edit`} label="Edit list" />
            </div>
          ) : null
        }
      </ForViewer>
      <div className="list-cover">
        {list.pictures.length ? <CoverMosaic pictures={list.pictures} shape="banner" /> : list.cover ? <Photo src={list.cover} widths={[1200]} eager /> : null}
        <div className="list-cover-text">
          <h2 className="heading-3">{list.name}</h2>
          <p className="body-sm" title={`Updated ${list.updatedExact}`}>
            {plural(list.productCount, "product")} · updated {list.updated}
          </p>
        </div>
      </div>
      <div className="list-intro">
        {list.intro ? <p className="body">{list.intro}</p> : null}
        <div className="app-row">
          <Avatar name={profile.name} src={profile.avatar} size={32} />
          <div className="app-row-text">
            <Link href={profileHref} className="body-sm app-strong" style={{ color: "inherit", textDecoration: "none", display: "block" }}>
              {profile.name}
            </Link>
            <div className="caption app-muted">{plural(profile.followers, "follower")}</div>
          </div>
          <ForViewer>
            {(viewer) => (
              <>
                {viewer?.profile?.id === profile.id ? null : <FollowSmall profileId={profile.id} following={!!viewer?.following.has(profile.id)} />}
                <SaveButton size="sm" label="Save list" target={{ saveList: list.id }} on={!!viewer?.savedLists.has(list.id)} />
              </>
            )}
          </ForViewer>
        </div>
      </div>
      {products.length ? (
        <ProductViews products={products} profile={profile} as="list" numbered={list.numbered} />
      ) : (
        <EmptyState icon="image" title="Nothing in this list yet" message="Products show up here once they have a review." />
      )}
    </AppFrame>
  );
}
