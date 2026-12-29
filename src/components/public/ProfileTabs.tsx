"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useRef } from "react";
import { Tabs } from "@/components/ui";

/** Lists · Products · Protocols · Codes · Sponsors · About. Each tab is its own address; Protocols, Codes, Sponsors and About appear only when there is something in them. */
export function ProfileTabs({ username, lists, products, protocols, codes, sponsored, about }: { username: string; lists: number; products: number; protocols: number; codes: number; sponsored: number; about: boolean }) {
  // The part of the address after the username: null on the Lists tab, otherwise "products", "protocols", "codes", "sponsors" or "about".
  const segment = useSelectedLayoutSegment();
  const base = `/${username}`;
  // On a phone the row can be wider than the screen: the open tab is brought into view, sideways only.
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tabs = row.current?.firstElementChild;
    const open = tabs?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tabs || !open) return;
    const [outer, inner] = [tabs.getBoundingClientRect(), open.getBoundingClientRect()];
    if (inner.right > outer.right) tabs.scrollLeft = tabs.scrollWidth;
    else if (inner.left < outer.left) tabs.scrollLeft = 0;
  }, [segment]);
  return (
    <div className="profile-tabs" ref={row}>
      <Tabs
        selected={segment ?? "lists"}
        items={[
          { id: "lists", label: "Lists", count: lists, href: base },
          { id: "products", label: "Products", count: products, href: `${base}/products` },
          ...(protocols ? [{ id: "protocols", label: "Protocols", count: protocols, href: `${base}/protocols` }] : []),
          ...(codes ? [{ id: "codes", label: "Codes", count: codes, href: `${base}/codes` }] : []),
          ...(sponsored ? [{ id: "sponsors", label: "Sponsors", count: sponsored, href: `${base}/sponsors` }] : []),
          ...(about ? [{ id: "about", label: "About", href: `${base}/about` }] : []),
        ]}
      />
    </div>
  );
}
