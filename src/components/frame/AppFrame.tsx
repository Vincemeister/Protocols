import type { ReactNode } from "react";
import { LiveUserCard } from "@/components/social/controls";
import { BottomBar, Button, ListCard, SideNav, UserCard, type SideNavItem } from "@/components/ui";
import { getSuggestions } from "@/lib/data/public";
import { signInHref } from "@/lib/auth/next";
import { plural } from "@/lib/format";
import type { Viewer } from "@/lib/viewer";
import { ForViewer } from "./ForViewer";
import "./frame.css";

export type NavLabel = "Home" | "Search" | "Creators" | "Most recommended" | "Create" | "Saved" | "Notifications" | "Profile";

/** Signed in there is no item for the directory and the ranking: they are part of Search. */
const PART_OF_SEARCH: NavLabel[] = ["Creators", "Most recommended"];

function nav(viewer: Viewer, current?: NavLabel): SideNavItem[] {
  const at = current && PART_OF_SEARCH.includes(current) ? "Search" : current;
  const items: SideNavItem[] = [
    { label: "Home", icon: "home", href: "/" },
    { label: "Search", icon: "search", href: "/search" },
    { label: "Create", icon: "plus-square", href: "/create" },
    { label: "Saved", icon: "bookmark", href: "/saved" },
    { label: "Notifications", icon: "bell", href: "/notifications", unread: !!viewer.unread },
    { label: "Profile", icon: "user", href: viewer.profile ? `/${viewer.profile.username}` : "/welcome" },
  ];
  return items.map((it) => ({ ...it, current: it.label === at }));
}

/**
 * A visitor's menu holds what a visitor can open. Saved, Notifications and
 * Profile would each only have been a way to the sign-in page. The first three
 * places are the same as signed in, because this version is sent first and
 * swapped once the session is read: nothing in them moves then.
 */
function visitorNav(current?: NavLabel): SideNavItem[] {
  const items: SideNavItem[] = [
    { label: "Home", icon: "home", href: "/" },
    { label: "Search", icon: "search", href: "/search" },
    { label: "Create", icon: "plus-square", href: signInHref("/create") },
    { label: "Creators", icon: "users", href: "/creators" },
    { label: "Most recommended", icon: "star", href: "/most-recommended" },
  ];
  return items.map((it) => ({ ...it, current: it.label === current }));
}

/** A visitor's bar at the bottom of a phone. `from`: the page to come back to after signing in. */
export function VisitorBar({ current, from }: { current?: NavLabel; from?: string }) {
  return (
    <BottomBar
      items={[
        ...visitorNav(current).filter((i) => i.label !== "Most recommended").map(({ icon, label, href, current }) => ({ icon, label, href, current })),
        { icon: "user", label: "Sign in", href: signInHref(from) },
      ]}
    />
  );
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
                items={viewer ? nav(viewer, marked(viewer, current, except)) : visitorNav(current)}
                foot={viewer ? undefined : (
                  <div className="rail-visitor">
                    <p className="body-sm app-muted">Follow creators, save products, or keep a list of your own. It&apos;s free.</p>
                    <Button variant="secondary" block href={signInHref(except ? `/${except}` : undefined)} label="Sign in or join" />
                  </div>
                )}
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
              <VisitorBar current={current} from={except ? `/${except}` : undefined} />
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
