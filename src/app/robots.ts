import type { MetadataRoute } from "next";
import { absolute, searchOpen } from "@/lib/share/site";

/** Screens that need a sign-in, and the workshop pages. Nothing in them is for a search engine. */
const PRIVATE = ["admin", "api", "auth", "create", "dev", "follows", "lists", "notifications", "referrals", "saved", "settings", "welcome"];

// What crawlers may fetch. Public pages stay open even while the site is not
// meant to be found: a crawler has to read a page to see its "noindex", and
// chat apps fetch the page and its picture to show a preview.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*", allow: "/",
      // "/lists$" and "/lists/", not "/lists": that would also shut out a creator called @lists.of.joy.
      disallow: PRIVATE.flatMap((p) => [`/${p}$`, `/${p}/`]),
    },
    sitemap: searchOpen() ? absolute("/sitemap.xml") : undefined,
  };
}
