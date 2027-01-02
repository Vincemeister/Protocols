import "server-only";
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { showcaseShots } from "@/lib/scrape/apps";
import { safeFetch } from "@/lib/scrape/safe-fetch";
import { imageSize } from "./image-size";
import { drawShowcase } from "./showcase";

// Pictures always end up in our own storage (the "images" bucket), never as a
// link to someone else's server: a store can move or block a hotlinked file
// at any time, and the creator's page would lose its pictures.

const MAX_BYTES = 8 * 1024 * 1024;
/**
 * A found picture with a side shorter than this (in pixels) is no picture of
 * a product: Amazon, for one, answers with a blank one-pixel GIF when it will
 * not give the cover. A logo may be a small icon, so it has a lower bar.
 */
const MIN_PICTURE = 40;
export const MIN_LOGO = 16;

/** What the bytes really are, whatever the sender claimed. */
export function sniffImage(bytes: Uint8Array): { type: string; ext: string } | null {
  const hex = (n: number) => Array.from(bytes.slice(0, n)).map((b) => b.toString(16).padStart(2, "0")).join("");
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (hex(3) === "ffd8ff") return { type: "image/jpeg", ext: "jpg" };
  if (hex(8) === "89504e470d0a1a0a") return { type: "image/png", ext: "png" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { type: "image/webp", ext: "webp" };
  if (ascii(0, 3) === "GIF") return { type: "image/gif", ext: "gif" };
  if (ascii(4, 8) === "ftyp" && /avif|avis/.test(ascii(8, 12))) return { type: "image/avif", ext: "avif" };
  return null;
}

async function store(db: SupabaseClient, uid: string, bytes: Uint8Array) {
  const kind = sniffImage(bytes);
  if (!kind || bytes.byteLength > MAX_BYTES) return null;
  const path = `${uid}/${randomUUID()}.${kind.ext}`;
  const { error } = await db.storage.from("images").upload(path, bytes, { contentType: kind.type, cacheControl: "31536000" });
  if (error) {
    console.error("Image upload failed", error.message);
    return null;
  }
  return db.storage.from("images").getPublicUrl(path).data.publicUrl;
}

/** The longest side a stored picture has: what a phone photo is scaled to in the browser. */
const LONGEST = 1600;
/** A file under this size is kept as the shop served it. */
const LIGHT = 400 * 1024;

/**
 * A found picture, no larger than it is ever shown: shops other than Shopify
 * and WordPress cannot be asked for a size, and some serve files of several
 * megabytes. Small files, GIFs (they may move) and anything unreadable stay as they came.
 */
export async function scaledDown(bytes: Uint8Array): Promise<Uint8Array> {
  const kind = sniffImage(bytes);
  if (!kind || kind.ext === "gif") return bytes;
  const size = imageSize(bytes);
  if (bytes.byteLength <= LIGHT && !(size && Math.max(size.width, size.height) > LONGEST)) return bytes;
  try {
    const small = await sharp(bytes, { limitInputPixels: 50_000_000 })
      .rotate().resize({ width: LONGEST, height: LONGEST, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
    return small.byteLength < bytes.byteLength ? new Uint8Array(small) : bytes;
  } catch {
    return bytes;
  }
}

/** A picture the creator picked from their device (already scaled down in the browser). */
export async function storeImageFile(db: SupabaseClient, uid: string, file: FormDataEntryValue | null) {
  if (!(file instanceof Blob) || file.size === 0) return null;
  return store(db, uid, new Uint8Array(await file.arrayBuffer()));
}

/** A picture found on the product's page, as it would be stored. Null when it cannot be had, or is too small to be one. */
async function readImage(url: string, min = MIN_PICTURE): Promise<Uint8Array | null> {
  const get = (address: string) => safeFetch(address, { signal: AbortSignal.timeout(8000), accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", maxBytes: MAX_BYTES });
  try {
    // An app's screenshots, one address for several: drawn side by side, without any that would not come.
    const shots = showcaseShots(url);
    if (shots) {
      const got = await Promise.all(shots.map((shot) => get(shot).then((r) => (r.status === 200 ? r.body : null)).catch(() => null)));
      const drawn = await drawShowcase(got.filter((b) => b !== null));
      return drawn ? await scaledDown(drawn) : null;
    }
    const res = await get(url);
    if (res.status !== 200) return null;
    const size = imageSize(res.body);
    if (size && Math.min(size.width, size.height) < min) return null;
    return await scaledDown(res.body);
  } catch {
    return null;
  }
}

/** One found picture, fetched once and copied into our storage. */
export async function storeImageFromUrl(db: SupabaseClient, uid: string, url: string, min = MIN_PICTURE) {
  const bytes = await readImage(url, min);
  return bytes ? store(db, uid, bytes).catch(() => null) : null;
}

/** The box a drawn logo is made to fit: three times the widest brand chip. */
const LOGO_WIDTH = 480, LOGO_HEIGHT = 240;

/** An SVG logo as a PNG, its empty edges cut off. Null when nothing can be seen in it (a drawing that points elsewhere) or it is no logo's shape. */
export async function drawLogo(svg: Uint8Array): Promise<Uint8Array | null> {
  try {
    // Drawn large first, so that a logo of 20 pixels is sharp; `trim` then finds its real edges.
    const { width = 0, height = 0 } = await sharp(svg).metadata();
    if (!width || !height) return null;
    const density = Math.min(2400, Math.max(72, 72 * Math.min((2 * LOGO_WIDTH) / width, (2 * LOGO_HEIGHT) / height)));
    const drawn = sharp(svg, { density, limitInputPixels: 50_000_000 }).ensureAlpha();
    const { channels } = await sharp(await drawn.clone().png().toBuffer()).stats();
    if (channels.slice(0, 3).every((c) => c.stdev === 0) && channels[3].stdev === 0) return null; // one flat colour, or nothing
    const { data, info } = await sharp(await drawn.png().toBuffer()).trim().resize({ width: LOGO_WIDTH, height: LOGO_HEIGHT, fit: "inside", withoutEnlargement: true }).png().toBuffer({ resolveWithObject: true });
    return info.width > info.height * 16 || info.height > info.width * 4 ? null : new Uint8Array(data);
  } catch {
    return null;
  }
}

/** The first of these addresses that gives a logo, copied into our storage. */
export async function storeLogo(db: SupabaseClient, uid: string, urls: string[]): Promise<string | null> {
  for (const url of urls) {
    const bytes = await readLogo(url);
    const stored = bytes ? await store(db, uid, bytes).catch(() => null) : null;
    if (stored) return stored;
  }
  return null;
}

async function readLogo(url: string): Promise<Uint8Array | null> {
  const drawing = url.match(/^data:image\/svg\+xml;base64,(.+)$/)?.[1];
  if (drawing) return drawLogo(new Uint8Array(Buffer.from(drawing, "base64")));
  try {
    const { status, body } = await safeFetch(url, { signal: AbortSignal.timeout(8000), accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8", maxBytes: MAX_BYTES });
    if (status !== 200) return null;
    if (/^\s*(<\?xml|<!--|<!DOCTYPE svg|<svg)/i.test(Buffer.from(body.slice(0, 200)).toString().replace(/^\uFEFF/, ""))) return await drawLogo(body);
    const size = imageSize(body);
    return !sniffImage(body) || (size && Math.min(size.width, size.height) < MIN_LOGO) ? null : await scaledDown(body);
  } catch {
    return null;
  }
}

/**
 * A page's pictures, in its order, each once: shops file one picture under
 * several addresses, so what is compared is the picture itself. `further` is
 * the smallest side of any but the first; `book` leaves out quote cards.
 */
export async function storeGallery(db: SupabaseClient, uid: string, urls: string[], { further, book = false }: { further: number; book?: boolean }): Promise<string[]> {
  const read = await Promise.all(urls.map((url, i) => readImage(url, i ? further : undefined)));
  const stored = await Promise.all(gallery(read, book).map((bytes) => store(db, uid, bytes).catch(() => null)));
  return stored.filter((address): address is string => Boolean(address));
}

/** Which of the pictures that came are kept: no doubles, and for a book no quote cards. */
export function gallery(read: (Uint8Array | null)[], book: boolean): Uint8Array[] {
  const seen = new Set<string>();
  return read.filter((bytes): bytes is Uint8Array => {
    if (!bytes) return false;
    const mark = createHash("sha256").update(bytes).digest("hex");
    if (seen.has(mark)) return false;
    // Amazon ends many books' galleries with a reader's sentence on a 16:9 card. No cover or page has that shape.
    const size = book && seen.size ? imageSize(bytes) : null;
    if (size && Math.abs(size.width / size.height - 16 / 9) < 0.01) return false;
    seen.add(mark);
    return true;
  });
}
