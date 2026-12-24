import { SUPABASE_URL } from "@/lib/supabase/env";

// Pictures at the size they are shown. Storage keeps one file per picture, as
// large as the shop had it (up to 1600px); a card on a phone or a tile in a
// list's cover needs a fraction of that. /api/picture answers a smaller WebP
// copy, made once and then kept by the network in front of the site. Free:
// Vercel's own image service stops at 5,000 pictures a month on our plan and
// then shows none at all. Pure, so it can be tested and used in the browser.

/** The widths there are, in pixels. A few, so that copies are shared between places: a mosaic's tile, a grid tile, a card, a card on a sharp screen. */
export const WIDTHS = [200, 480, 800, 1200] as const;
export type Width = (typeof WIDTHS)[number];

/** "<folder>/<file>" as we name them (creator/images.ts): nothing else is ever fetched. GIFs are left alone, they may move. */
export const FILE = /^[0-9a-z-]{1,64}\/[0-9a-z-]{1,64}\.(?:jpg|png|webp|avif)$/;

export const storedAt = (supabaseUrl: string) => `${new URL(supabaseUrl).origin}/storage/v1/object/public/images/`;
const OWN = SUPABASE_URL ? storedAt(SUPABASE_URL) : null;

/** The address of a stored picture at this width; any other picture (the demo covers) as it is. */
export function sized(src: string, width: Width, own = OWN): string {
  const file = own && src.startsWith(own) ? src.slice(own.length) : "";
  return FILE.test(file) ? `/api/picture/${width}/${file}` : src;
}

/** For `srcSet`: the browser takes the smallest that is sharp enough. Undefined for a picture that has one size only. */
export function sizes(src: string, widths: readonly Width[], own = OWN): string | undefined {
  if (sized(src, widths[0], own) === src) return undefined;
  return widths.map((w) => `${sized(src, w, own)} ${w}w`).join(", ");
}
