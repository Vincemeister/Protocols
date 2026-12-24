import type { MetadataRoute } from "next";
import { getPublicPages } from "@/lib/data/sitemap";
import { absolute } from "@/lib/share/site";

/** Pages that are always there. Add a new public page here. */
const FIXED = ["/", "/search", "/creators", "/most-recommended"];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [
    ...FIXED.map((path) => ({ url: absolute(path) })),
    ...(await getPublicPages()).map((p) => ({
      url: absolute(p.path), lastModified: p.at ? new Date(p.at) : undefined, images: p.image ? [absolute(p.image)] : undefined,
    })),
  ];
}
