import type { Metadata } from "next";
import { APP_NAME } from "@/lib/config";
import { searchOpen } from "./site";

export const TAGLINE = "the products people actually use";
export const DESCRIPTION = "The products people actually use, reviewed in their own words.";

/** What a page tells search engines. Closed until the site has its own domain (see searchOpen). */
export function robotsFor(hidden: boolean): Metadata["robots"] {
  return searchOpen() && !hidden ? { index: true, follow: true, "max-image-preview": "large" } : { index: false, follow: !hidden };
}

/**
 * Title, description, address and link preview of a public page. The preview's
 * title leaves the site's name out (chat apps show the site beside it), and its
 * picture is added by Next from the opengraph-image file next to the page.
 */
export function pageMeta(page: { title: string; description: string; path: string; type?: "website" | "profile" | "article"; hidden?: boolean }): Metadata {
  const { title, description, path } = page;
  return {
    title, description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: APP_NAME, type: page.type ?? "website" },
    twitter: { card: "summary_large_image", title, description },
    robots: robotsFor(page.hidden ?? false),
  };
}
