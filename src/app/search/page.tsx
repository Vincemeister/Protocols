import type { Metadata } from "next";
import { Suspense } from "react";
import { MostRecommendedStrip, SectionHead } from "@/components/discover/MostRecommended";
import { AppFrame } from "@/components/frame/AppFrame";
import { ForViewer } from "@/components/frame/ForViewer";
import { People } from "@/components/me/People";
import { ScreenLoading } from "@/components/me/Screen";
import { SearchBox } from "@/components/me/SearchBox";
import { ProductFeed } from "@/components/public/ProductFeed";
import { Button, EmptyState, ListCard, TopBar } from "@/components/ui";
import { getDirectory, getMostRecommended } from "@/lib/data/discover";
import { searchPublic, type PublicProfile } from "@/lib/data/public";
import { plural } from "@/lib/format";
import "@/components/me/me.css";

export const metadata: Metadata = { title: "Search" };

type Props = { searchParams: Promise<{ q?: string; all?: string }> };

// A5 Search (with A6, the creators directory, as its starting state,
// under what is recommended most): find a creator, a list or a product by name.
// Open to visitors.
export default async function SearchPage({ searchParams }: Props) {
  // Asked for here, in the part of the page that is finished ahead, so that the starting state below has the answers with it.
  await Promise.all([getDirectory(), getMostRecommended()]);
  return (
    <AppFrame current="Search">
      <TopBar title="Search" backHref="/" />
      {/* The words typed are in the address (?q=…), which is request data: this part streams in. */}
      <Suspense fallback={<><div className="me-search"><SearchBox query="" /></div><ScreenLoading /></>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </AppFrame>
  );
}

function Creators({ creators }: { creators: (PublicProfile & { products?: number })[] }) {
  return (
    <ForViewer>
      {(viewer) => (
        <People
          self={viewer?.profile?.id}
          people={creators.map((c) => ({ id: c.id, name: c.name, username: c.username, avatar: c.avatar, meta: c.followers || !c.products ? plural(c.followers, "follower") : plural(c.products, "product"), following: !!viewer?.following.has(c.id) }))}
        />
      )}
    </ForViewer>
  );
}

async function Results({ searchParams }: Props) {
  const { q, all } = await searchParams;
  const query = (q ?? "").trim().slice(0, 80);
  const box = <div className="me-search"><SearchBox key={query} query={query} /></div>;

  if (!query) {
    const [creators, most] = await Promise.all([getDirectory(), getMostRecommended()]);
    return (
      <>
        {box}
        {creators.length ? (
          <>
            <MostRecommendedStrip items={most} />
            <SectionHead title="Creators" href="/creators" all="See all creators" />
            <Creators creators={creators.slice(0, 8).map((c) => ({ ...c.profile, products: c.products }))} />
          </>
        ) : (
          <EmptyState icon="search" title="Search Favolist" message="Find a creator, a list or a product by name." />
        )}
      </>
    );
  }

  const { creators, lists, products, totals } = await searchPublic(query.toLowerCase(), all === "1");
  if (!creators.length && !lists.length && !products.length) {
    return (
      <>
        {box}
        <EmptyState icon="search" title={`Nothing found for "${query}"`} message="Check the spelling, or try the brand or the creator's name." action={{ label: "See all creators", href: "/creators", variant: "tertiary" }} />
      </>
    );
  }
  // What the first page left out, said and one tap away: "Show all 34 products".
  const more = [
    totals.lists > lists.length ? plural(totals.lists, "list") : "",
    totals.products > products.length ? plural(totals.products, "product") : "",
  ].filter(Boolean).join(" and ");
  return (
    <>
      {box}
      {creators.length ? (
        <>
          <div className="me-section"><h2 className="fv-overline">Creators</h2></div>
          <Creators creators={creators} />
        </>
      ) : null}
      {lists.length ? (
        <>
          <div className="me-section"><h2 className="fv-overline">Lists</h2></div>
          <div className="app-grid">
            {lists.map(({ list, creator }) => (
              <ListCard key={list.id} size="sm" name={list.name} count={plural(list.productCount, "product")} cover={list.cover} pictures={list.pictures} href={list.href} creator={{ name: creator.username, person: creator.name, avatar: creator.avatar }} />
            ))}
          </div>
        </>
      ) : null}
      {products.length ? (
        <>
          <div className="me-section"><h2 className="fv-overline">Products</h2></div>
          <ProductFeed products={products} as="mixed" />
        </>
      ) : null}
      {more ? <div className="me-end"><Button href={`/search?q=${encodeURIComponent(query)}&all=1`} label={`Show all ${more}`} /></div> : null}
    </>
  );
}
