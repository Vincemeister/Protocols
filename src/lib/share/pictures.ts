import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { SUPABASE_URL } from "@/lib/supabase/env";

// Pictures for a share image. The library that draws it reads PNG and JPEG,
// while ours are often AVIF, WebP or GIF, so each is fetched, scaled down and
// turned into a JPEG first. One that is missing, slow or broken is left out:
// a share image with fewer pictures beats none.

const TIMEOUT = 4000;
const MIN_SIDE = 40;
const MAX_BYTES = 12_000_000;

async function read(src: string): Promise<Buffer | null> {
  // The demo covers, which are files of the site itself.
  if (/^\/demo\/[\w/-]+\.\w+$/.test(src)) return readFile(path.join(process.cwd(), "public", src));
  // The licensed photos in /people/ are left out on purpose: a share image travels without the page
  // that credits them, so those creators appear by their initials there.
  // Otherwise our own storage and nothing else: this runs on our server, on addresses from the database.
  const own = SUPABASE_URL ? `${new URL(SUPABASE_URL).origin}/storage/v1/object/public/` : null;
  if (!own || !new URL(src).href.startsWith(own)) return null;
  const res = await fetch(src, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
  return Buffer.from(await res.arrayBuffer());
}

/** A picture as a data address, at most `size` pixels wide; "cover" crops it square, "contain" keeps its shape on white. */
export async function picture(src: string | undefined, size: number, fit: "cover" | "contain"): Promise<string | null> {
  if (!src) return null;
  try {
    const bytes = await read(src);
    if (!bytes) return null;
    const image = sharp(bytes, { limitInputPixels: 50_000_000 });
    // Shops answer some requests with a one-pixel stand-in, and a few are stored: that is no picture.
    const { width = 0, height = 0 } = await image.metadata();
    if (Math.min(width, height) < MIN_SIDE) return null;
    const jpeg = await image.rotate()
      .resize(size, size, { fit, background: "#ffffff" }).flatten({ background: "#ffffff" }).jpeg({ quality: 88 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

/** The first `want` pictures that can be read, in order; a few spares are tried so one broken file leaves no hole. */
export async function pictures(sources: string[], want: number, size: number): Promise<string[]> {
  const got = await Promise.all(sources.slice(0, want + 3).map((s) => picture(s, size, "cover")));
  return got.filter((p) => p !== null).slice(0, want);
}
