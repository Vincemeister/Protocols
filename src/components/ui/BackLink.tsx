"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { stepsBack } from "@/lib/nav/back";
import { Icon } from "./Icon";

/** The part of the browser's Navigation API used here: the pages of this site visited in this tab. Older browsers lack it. */
interface Visited { entries(): { url: string | null }[]; currentEntry: { index: number } | null }

/**
 * The Back arrow: returns to the page the visitor came from, at the place they
 * left it. `href` is the level above, for whoever has no page to return to
 * (they opened a shared link) or a browser that cannot say.
 */
export function BackLink({ href, label }: { href: string; label: string }) {
  function goBack(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // opening it in a new tab: the link's own address
    const visited = (window as unknown as { navigation?: Visited }).navigation;
    if (!visited?.currentEntry) return;
    const steps = stepsBack(visited.entries().map((v) => (v.url ? new URL(v.url).pathname : null)), visited.currentEntry.index);
    if (!steps) return;
    e.preventDefault();
    window.history.go(-steps);
  }
  return (
    <Link className="fv-icon-btn" href={href} aria-label={label} onClick={goBack}>
      <Icon name="chevron-left" />
    </Link>
  );
}
