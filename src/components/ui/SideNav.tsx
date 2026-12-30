/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";
import Link from "next/link";
import { APP_NAME } from "@/lib/config";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { Mark } from "./Mark";

export interface SideNavItem {
  label: string; icon: IconName; href?: string; current?: boolean;
  /** Beyond index.d.ts (phase 4): an accent dot after the label, as on the bottom bar. */
  unread?: boolean;
}

export interface SideNavProps {
  items: SideNavItem[];
  /** URL of a specific mark file. Leave out to get the mark that follows the theme. */
  mark?: string;
  homeHref?: string;
  user?: { name: string; handle?: string; avatar?: string; /** Beyond index.d.ts: their own profile. */ href?: string };
  /** Beyond index.d.ts: what stands at the foot when nobody is signed in. */
  foot?: ReactNode;
}

export function SideNav({ items, mark, homeHref = "/", user, foot }: SideNavProps) {
  const who = user?.name ? (
    <>
      <Avatar name={user.name} src={user.avatar} size={40} />
      <div>
        <div className="fv-name">{user.name}</div>
        {user.handle ? <div className="fv-handle">{user.handle}</div> : null}
      </div>
    </>
  ) : null;
  return (
    <nav className="fv-rail" aria-label="Main">
      <Link className="fv-rail-brand" href={homeHref}>
        {mark ? <img src={mark} alt="" /> : <Mark />}
        <span className="fv-wordmark">{APP_NAME}</span>
      </Link>
      <div className="fv-rail-items">
        {items.map((it) => {
          const props = { className: "fv-rail-item", "aria-current": it.current ? ("page" as const) : undefined };
          const content = (
            <>
              <Icon name={it.icon} size="lg" />
              {it.label}
              {it.unread ? <span aria-label="New" style={{ width: 8, height: 8, borderRadius: "var(--radius-full)", background: "var(--accent)" }} /> : null}
            </>
          );
          return it.href?.startsWith("/") ? (
            <Link key={it.label} href={it.href} {...props}>{content}</Link>
          ) : (
            <a key={it.label} href={it.href || "#"} {...props}>{content}</a>
          );
        })}
      </div>
      {user?.name ? (
        <div className="fv-rail-foot">{user.href ? <Link className="rail-user" href={user.href}>{who}</Link> : who}</div>
      ) : foot ? <div className="fv-rail-foot">{foot}</div> : null}
    </nav>
  );
}
