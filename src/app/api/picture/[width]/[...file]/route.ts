import sharp from "sharp";
import { FILE, WIDTHS, storedAt } from "@/lib/picture";
import { SUPABASE_URL } from "@/lib/supabase/env";

// GET /api/picture/480/<folder>/<file>: a stored picture, at most that wide,
// as WebP. The addresses are made by sized() in src/lib/picture.ts. Only our
// own storage, only its file names and only a few widths are accepted, so
// nobody can use this to fetch or resize anything else.

const MAX_BYTES = 8 * 1024 * 1024;
const YEAR = 31536000, WEEK = 7 * 86400;

export async function GET(_request: Request, { params }: { params: Promise<{ width: string; file: string[] }> }) {
  const { width, file } = await params;
  const path = file.join("/");
  const wide = WIDTHS.find((w) => String(w) === width);
  if (!SUPABASE_URL || !wide || !FILE.test(path)) return new Response(null, { status: 404 });
  const original = storedAt(SUPABASE_URL) + path;
  try {
    const res = await fetch(original, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (res.status === 400 || res.status === 404) return new Response(null, { status: 404 }); // storage says 400 for a file that is gone
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error(`storage answered ${res.status}`);
    const small = await sharp(await res.arrayBuffer(), { limitInputPixels: 50_000_000 })
      .rotate().resize({ width: wide, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    return new Response(new Uint8Array(small), {
      headers: {
        "Content-Type": "image/webp",
        // A file never changes under its name, so a browser may keep it. The network in front of the
        // site keeps it for a week: a deleted picture is not to live on there for a year.
        "Cache-Control": `public, max-age=${YEAR}, immutable`,
        "Vercel-CDN-Cache-Control": `max-age=${WEEK}`,
      },
    });
  } catch (error) {
    // Too slow or unreadable: the picture as it is beats none.
    console.error("Could not resize a picture", path, error);
    return new Response(null, { status: 302, headers: { Location: original, "Cache-Control": "public, max-age=60" } });
  }
}
