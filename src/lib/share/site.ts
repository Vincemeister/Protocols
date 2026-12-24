// The site's own address, for anything read outside a browser: share images,
// canonical addresses, the sitemap, structured data. Read on the server only.

/** Vercel names the deployment's hosts in these; neither starts with https://. */
type Env = Record<string, string | undefined>;

/**
 * "https://favolist.com": the domain once there is one (NEXT_PUBLIC_SITE_HOST),
 * else the project's Vercel address. A preview deployment names itself, so its
 * share images can be looked at before merging.
 */
export function siteUrl(env: Env = process.env): string {
  const own = (env.NEXT_PUBLIC_SITE_HOST ?? "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const host = env.VERCEL_ENV === "preview"
    ? env.VERCEL_BRANCH_URL || env.VERCEL_URL
    : own || env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL;
  return host ? `https://${host}` : "http://localhost:3000";
}

/**
 * Whether search engines are invited in: only on the live site, and only once
 * it has its own domain. Until then every page says "noindex". Pages indexed
 * under the vercel.app address would have to move later, and the site still
 * shows demo profiles. Link previews in chats work either way.
 */
export function searchOpen(env: Env = process.env): boolean {
  return Boolean((env.NEXT_PUBLIC_SITE_HOST ?? "").trim()) && env.VERCEL_ENV !== "preview";
}

/** A path on the site as a whole address. */
export const absolute = (path: string, base = siteUrl()) => new URL(path, base).href;
