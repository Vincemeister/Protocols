/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import type { MouseEventHandler, ReactNode } from "react";
import { APP_NAME } from "@/lib/config";
import { BackLink } from "./BackLink";
import { Icon, type IconName } from "./Icon";
import { Mark } from "./Mark";

export interface TopBarAction {
  icon: IconName;
  label: string;
  onClick?: MouseEventHandler<HTMLElement>;
  /** accent dot (unread). */
  badge?: boolean;
}

export interface TopBarProps {
  /** Brand form: mark + wordmark instead of back + title. */
  brand?: boolean;
  /** URL of a specific mark file. Leave out to get the mark that follows the theme. */
  mark?: string;
  homeHref?: string;
  title?: string;
  backLabel?: string;
  onBack?: MouseEventHandler<HTMLElement>;
  action?: TopBarAction;
  // --- Beyond index.d.ts, for the designed screens ---
  /** The level above. Back returns to the page the visitor came from, and leads here when there is none (BackLink). */
  backHref?: string;
  /** Always go to `backHref`: for the steps of a flow. */
  backExact?: boolean;
  /** Makes the title a link: to the list a product is in, to the creator of a list. */
  titleHref?: string;
  /** "x" turns Back into Close, as on the first screen of a flow. */
  backIcon?: IconName;
  /** Anything at the right instead of `action`: a share button with its own behaviour, a "Sign in" link, "2 of 3". */
  trailing?: ReactNode;
}

export function TopBar({ brand, mark, homeHref = "/", title, backLabel = "Back", onBack, action, backHref, backExact, titleHref, backIcon = "chevron-left", trailing }: TopBarProps) {
  return (
    <header className="fv-topbar" style={brand && trailing ? { gridTemplateColumns: "1fr auto" } : undefined}>
      {brand ? (
        <Link className="fv-topbar-brand" href={homeHref} style={{ gridColumn: trailing ? "1" : "1 / 3" }}>
          {mark ? <img src={mark} alt="" /> : <Mark />}
          <span>{APP_NAME}</span>
        </Link>
      ) : (
        <>
          {backHref && !backExact && backIcon === "chevron-left" ? (
            <BackLink href={backHref} label={backLabel} />
          ) : backHref ? (
            <Link className="fv-icon-btn" href={backHref} aria-label={backLabel}>
              <Icon name={backIcon} />
            </Link>
          ) : (
            <button className="fv-icon-btn" type="button" aria-label={backLabel} onClick={onBack}>
              <Icon name={backIcon} />
            </button>
          )}
          <h1 className="fv-topbar-title">{titleHref ? <Link className="topbar-title-link" href={titleHref}>{title}</Link> : title}</h1>
        </>
      )}
      {trailing ? (
        trailing
      ) : action ? (
        <button className="fv-icon-btn" type="button" aria-label={action.label} onClick={action.onClick} style={{ position: "relative" }}>
          <Icon name={action.icon} />
          {action.badge ? (
            <span
              className="fv-dot"
              style={{ position: "absolute", top: 10, right: 10, width: 8, height: 8, borderRadius: "var(--radius-full)", background: "var(--accent)" }}
            />
          ) : null}
        </button>
      ) : (
        <span />
      )}
    </header>
  );
}
