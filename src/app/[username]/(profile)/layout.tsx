import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { AppFrame } from "@/components/frame/AppFrame";
import { ForViewer } from "@/components/frame/ForViewer";
import { ProfileTabs } from "@/components/public/ProfileTabs";
import { profileLinks } from "@/components/public/links";
import { LiveProfileHeader, ShareIcon } from "@/components/social/controls";
import { Button, Icon, TopBar } from "@/components/ui";
import { getCreators, getProfilePage } from "@/lib/data/public";
import { APP_NAME } from "@/lib/config";
import { compact } from "@/lib/format";
import { CONTACT_EMAIL } from "@/lib/legal";
import { isDemo } from "@/lib/data/demo";
import { pageMeta } from "@/lib/share/meta";
import { siteUrl } from "@/lib/share/site";
import { profileData } from "@/lib/share/structured";
import { profileDescription } from "@/lib/share/text";
import { StructuredData } from "@/components/share/StructuredData";

type Params = Promise<{ username: string }>;

// Prebuild the pages of the creators that exist at build time; others are built on first visit.
export async function generateStaticParams() {
  const creators = await getCreators();
  // Next needs at least one address to prebuild. With no creators yet, prebuild
  // a reserved name: it can never be a profile, so it prebuilds the not-found page.
  return creators.length ? creators.map((c) => ({ username: c.username })) : [{ username: "favolist" }];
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
  const page = await getProfilePage((await params).username);
  if (!page) notFound();
  const { profile, lists, products, codes } = page;
  const counts = {
    followers: { value: compact(profile.followers), label: profile.followers === 1 ? "follower" : "followers" },
    following: { value: compact(profile.following), label: "following" },
    lists: { value: compact(lists.length), label: lists.length === 1 ? "list" : "lists" },
    products: { value: compact(products.length), label: products.length === 1 ? "product" : "products" },
  };
  const header = {
    profileId: profile.id, name: profile.name, handle: `@${profile.username}`, avatar: profile.avatar, bio: profile.bio,
    // A curated profile says so, and offers its creator a way to take it over, or to ask for it
    // (or part of it) to come down. Until there is a claim flow (v2) both are an email to
    // whoever runs Favolist; "Use the short quote for all" on the curation screen is the
    // one-tap answer to "show less of my writing".
    curated: profile.curated
      ? {
          note: profile.curated,
          claimHref: mailto(`Claiming my ${APP_NAME} page (@${profile.username})`),
          removeHref: mailto(
            `Take down my ${APP_NAME} page (@${profile.username})`,
            "Tell us what should come down: the whole page, some products, or how much of your writing the reviews quote.",
          ),
        }
      : undefined,
  };

  return (
    <AppFrame except={profile.username}>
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
                  <Button variant="link" size="sm" href="/sign-in" label="Sign in" style={{ marginRight: "var(--space-2)" }} />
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
          const following = !!viewer?.following.has(profile.id);
          return (
            <>
              <div className="app-mobile-only">
                <LiveProfileHeader
                  {...header} own={own} following={following} links={profileLinks(profile.links, true)}
                  counts={[counts.followers, counts.lists, counts.products]}
                />
              </div>
              <div className="app-desktop-only">
                <LiveProfileHeader
                  {...header} large own={own} following={following} links={profileLinks(profile.links, false)}
                  counts={[counts.followers, counts.following, counts.lists, counts.products]}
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
      <ProfileTabs username={profile.username} lists={lists.length} products={products.length} codes={codes.length} />
      {children}
    </AppFrame>
  );
}

/** An email to whoever runs Favolist, or nothing while there is no contact address. */
function mailto(subject: string, body?: string) {
  if (!CONTACT_EMAIL) return undefined;
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;
}
