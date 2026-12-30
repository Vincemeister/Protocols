import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AppFrame } from "@/components/frame/AppFrame";
import { MoreCreators } from "@/components/discover/CreatorFaces";
import { ForViewer } from "@/components/frame/ForViewer";
import { HiddenPage } from "@/components/me/HiddenPage";
import { ProfileTabs } from "@/components/public/ProfileTabs";
import { profileLinks } from "@/components/public/links";
import { LiveProfileHeader, ShareIcon } from "@/components/social/controls";
import { Button, Icon, TopBar } from "@/components/ui";
import { SAMPLE, getCreators, getNextFaces, getProfilePage } from "@/lib/data/public";
import { signInHref } from "@/lib/auth/next";
import { compact } from "@/lib/format";
import { creditOf } from "@/lib/people-photos";
import { isDemo } from "@/lib/data/demo";
import { pageMeta } from "@/lib/share/meta";
import { siteUrl } from "@/lib/share/site";
import { profileData } from "@/lib/share/structured";
import { profileDescription } from "@/lib/share/text";
import { StructuredData } from "@/components/share/StructuredData";
import Loading from "../loading";

type Params = Promise<{ username: string }>;

// Prebuild the pages of the creators that exist at build time; others are built on first visit.
export async function generateStaticParams() {
  // The sample first: a not-found page, so that no build-time data is kept where a later visitor could see it (see SAMPLE).
  return [{ username: SAMPLE }, ...(await getCreators()).map((c) => ({ username: c.username }))];
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const page = await getProfilePage((await params).username);
  if (!page) return { title: "Not found" };
  const { profile, lists, products } = page;
  return pageMeta({
    // A curated creator does not use the handle: the title says what the page holds instead.
    title: profile.curated ? `Products ${profile.name} recommends` : `${profile.name} (@${profile.username})`,
    description: profileDescription({ name: profile.name, bio: profile.bio, lists: lists.map((l) => l.name), products: products.length }),
    path: `/${profile.username}`, type: "profile", hidden: isDemo(profile.id),
  });
}

// A1 Creator profile: the header and tabs, shared by the four tab pages below it.
export default async function ProfileLayout({ children, params }: { children: ReactNode; params: Params }) {
  const { username } = await params;
  const page = await getProfilePage(username);
  if (!page) return <Suspense fallback={<Loading />}><HiddenPage username={username} /></Suspense>;
  const { profile, lists, products, protocols, codes, sponsored } = page;
  const counts = {
    followers: { value: compact(profile.followers), label: profile.followers === 1 ? "follower" : "followers" },
    following: { value: compact(profile.following), label: "following" },
    lists: { value: compact(lists.length), label: lists.length === 1 ? "list" : "lists", href: `/${profile.username}` },
    products: { value: compact(products.length), label: products.length === 1 ? "product" : "products", href: `/${profile.username}/products` },
  };
  const header = {
    profileId: profile.id, name: profile.name, handle: `@${profile.username}`, avatar: profile.avatar, bio: profile.bio,
    // A curated profile says so, and offers its creator two ways to respond: take it over, or ask for changes.
    curated: profile.curated
      ? { note: profile.curated, claimHref: `/claim/${profile.username}`, changesHref: `/claim/${profile.username}/changes` }
      : undefined,
    photoCredit: creditOf(profile.avatar),
  };

  return (
    <AppFrame except={profile.username} wide>
      <StructuredData data={profileData(page, siteUrl())} />
      <div className="app-mobile-only">
        <TopBar
          brand
          trailing={
            <ForViewer>
              {(viewer) =>
                viewer?.profile?.id === profile.id ? (
                  <Link className="fv-icon-btn" href="/settings" aria-label="Settings"><Icon name="settings" size="lg" /></Link>
                ) : viewer ? (
                  <ShareIcon title={profile.name} label="Share profile" />
                ) : (
                  <Button variant="link" size="sm" href={signInHref(`/${profile.username}`)} label="Sign in" style={{ marginRight: "var(--space-2)" }} />
                )
              }
            </ForViewer>
          }
        />
      </div>
      {/* The header is rendered in its phone and its desktop form; CSS shows one. */}
      <ForViewer>
        {(viewer) => {
          const own = viewer?.profile?.id === profile.id;
          // Who follows and is followed is only for the creator to see.
          const followers = own ? { ...counts.followers, href: "/follows" } : counts.followers;
          const followed = own ? { ...counts.following, href: "/follows/following" } : counts.following;
          const following = !!viewer?.following.has(profile.id);
          return (
            <>
              <div className="app-mobile-only">
                <LiveProfileHeader
                  {...header} own={own} following={following} links={profileLinks(profile.links, true)}
                  counts={[followers, counts.lists, counts.products]}
                />
              </div>
              <div className="app-desktop-only">
                <LiveProfileHeader
                  {...header} large own={own} following={following} links={profileLinks(profile.links, false)}
                  counts={[followers, followed, counts.lists, counts.products]}
                />
              </div>
            </>
          );
        }}
      </ForViewer>
      <ForViewer>
        {(viewer) =>
          viewer?.profile?.id === profile.id ? (
            <div className="owner-bar">
              <Button variant="tertiary" size="sm" icon="plus" href="/create" label="Add a product" />
              <Button variant="tertiary" size="sm" icon="list" href="/lists" label="Your lists" />
              <Button variant="tertiary" size="sm" icon="settings" href="/settings" label="Settings" />
            </div>
          ) : null
        }
      </ForViewer>
      <ProfileTabs username={profile.username} lists={lists.length} products={products.length} protocols={protocols.length} codes={codes.length} sponsored={sponsored.length}
        // A curated page has no introduction by its creator: the tab would only repeat the line under the name.
        about={!profile.curated || Boolean(profile.about || profile.bio || profile.links.length)} />
      {children}
      <MoreCreators creators={await getNextFaces(profile.username, 8)} />
    </AppFrame>
  );
}
