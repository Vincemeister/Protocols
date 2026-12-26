import Link from "next/link";
import type { ReactNode } from "react";
import { LiveUserCard } from "@/components/social/controls";
import { BottomBar, Button, Icon, ListCard, SideNav, UserCard, type SideNavItem } from "@/components/ui";
import { getSuggestions } from "@/lib/data/public";
import { signInHref } from "@/lib/auth/next";
import { plural } from "@/lib/format";
import type { Viewer } from "@/lib/viewer";
import { ForViewer } from "./ForViewer";
import "./frame.css";

export type NavLabel = "Home" | "Search" | "Create" | "Saved" | "Notifications" | "Profile";

/** A visitor is sent to sign-in by everything except Home and Search, and from there on to what they asked for. */
function nav(viewer: Viewer | null, current?: NavLabel): SideNavItem[] {
  const to = (href: string) => (viewer ? href : signInHref(href));
  const items: SideNavItem[] = [
    { label: "Home", icon: "home", href: "/" },
    { label: "Search", icon: "search", href: "/search" },
    { label: "Create", icon: "plus-square", href: to("/create") },
    { label: "Saved", icon: "bookmark", href: to("/saved") },
    { label: "Notifications", icon: "bell", href: to("/notifications"), unread: !!viewer?.unread },
    { label: "Profile", icon: "user", href: viewer?.profile ? `/${viewer.profile.username}` : to("/welcome") },
  ];
  return items.map((it) => ({ ...it, current: it.label === current }));
}

/** The navigation item to mark: the page's own, or Profile on one's own public pages (`except` names whose page it is). */
const marked = (viewer: Viewer | null, current?: NavLabel, except?: string) =>
  current ?? (except && viewer?.profile?.username === except ? "Profile" : undefined);

/** The frame every page outside the focused creator forms sits in. `except` keeps the creator being viewed out of the suggestions; `current` marks the navigation item; `wide` gives the column the room beside the rails, for pages that lead with a grid of covers. */
export function AppFrame({ children, except, current, wide }: { children: ReactNode; except?: string; current?: NavLabel; wide?: boolean }) {
  return (
    <>
      <div className="app-frame">
        <div className="app-rail">
          <ForViewer>
            {(viewer) => (
              <SideNav
                items={nav(viewer, marked(viewer, current, except))}
                user={viewer?.profile ? { name: viewer.profile.name, handle: `@${viewer.profile.username}`, avatar: viewer.profile.avatar, href: `/${viewer.profile.username}` } : undefined}
              />
            )}
          </ForViewer>
        </div>
        <main className="app-main">
          <div className={wide ? "app-column is-wide" : "app-column"}>{children}</div>
        </main>
        <div className="app-aside">
          <Suggestions except={except} />
        </div>
      </div>
      <div className="app-bottom">
        <ForViewer>
          {(viewer) =>
            viewer ? (
              <BottomBar items={nav(viewer, marked(viewer, current, except)).filter((i) => i.label !== "Notifications").map((i) => ({ icon: i.icon, label: i.label, href: i.href, current: i.current }))} />
            ) : (
              <div className="visitor-bar">
                {/* Without it a visitor on a phone, who has no navigation bar, could go nowhere but this creator's page. */}
                {current === "Search" ? null : <Link className="fv-icon-btn" href="/search" aria-label="Search"><Icon name="search" /></Link>}
                <p className="body-sm">Keep your own list of what you actually use.</p>
                <Button variant="secondary" size="sm" href="/sign-in" label="Create yours" />
              </div>
            )
          }
        </ForViewer>
      </div>
    </>
  );
}

/** The right-hand rail: the viewer, suggested lists, suggested profiles. Same markup as the AsideRail component, with Follow wired up. */
async function Suggestions({ except }: { except?: string }) {
  const { lists, people } = await getSuggestions(except);
  return (
    <aside className="fv-aside" aria-label="Suggestions">
      <ForViewer>
        {(viewer) =>
          viewer?.profile ? (
            <UserCard name={viewer.profile.name} handle={`@${viewer.profile.username}`} avatar={viewer.profile.avatar} href={`/${viewer.profile.username}`} size={48} action={false} />
          ) : null
        }
      </ForViewer>
      {lists.length ? (
        <section className="fv-aside-section">
          <h2 className="fv-overline">Suggested lists</h2>
          <div className="fv-aside-grid">
            {lists.map(({ list, creator }) => (
              <ListCard
                key={list.id} size="sm" name={list.name} count={plural(list.productCount, "product")} cover={list.cover} pictures={list.pictures}
                creator={{ name: creator.username, person: creator.name, avatar: creator.avatar }} href={list.href}
              />
            ))}
          </div>
        </section>
      ) : null}
      {people.length ? (
        <section className="fv-aside-section">
          <h2 className="fv-overline">Suggested profiles</h2>
          <ForViewer>
            {(viewer) =>
              people.map((p) => (
                <LiveUserCard
                  key={p.id} profileId={p.id} name={p.name} handle={`@${p.username}`} avatar={p.avatar} size={40}
                  href={`/${p.username}`} following={viewer?.following.has(p.id)} action={viewer?.profile?.id !== p.id}
                />
              ))
            }
          </ForViewer>
          <Button variant="link" size="sm" href="/creators" label="See all" ariaLabel="See all creators" className="fv-aside-more" />
        </section>
      ) : null}
    </aside>
  );
}
