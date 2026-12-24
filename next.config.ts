import type { NextConfig } from "next";

// Product images, covers and avatars live in Supabase Storage (public bucket).
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : "*.supabase.co";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // How long the public pages and their data live (publicData() in src/lib/data/dataset.ts), in seconds.
  // Past an hour the next visitor still gets the finished page at once and a new one is made behind it.
  // `expire` is long so that a page nobody opened for a day does not make its next visitor wait; an edit
  // in the app replaces what it changed straight away, whatever these say.
  cacheLife: { catalogue: { stale: 300, revalidate: 3600, expire: 30 * 86400 } },
  // A product picture or list cover travels inside the form (already scaled
  // down in the browser); the default limit for a Server Action is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/**" },
    ],
  },
};

export default nextConfig;
