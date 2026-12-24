import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import sharp from "sharp";

export const SIZE = { width: 1200, height: 630 };
export const TYPE = "image/jpeg";

// The drawing library cannot read the variable .woff2 files the pages use, so
// the same two families come from their static packages. Each path is written
// out in full: that is how the build knows to ship the file.
const at = (file: string) => readFile(path.join(process.cwd(), "node_modules/@fontsource", file));
const FONTS = [
  { name: "Outfit", weight: 400, load: () => at("outfit/files/outfit-latin-400-normal.woff") },
  { name: "Outfit", weight: 600, load: () => at("outfit/files/outfit-latin-600-normal.woff") },
  { name: "Outfit", weight: 700, load: () => at("outfit/files/outfit-latin-700-normal.woff") },
  { name: "Outfit Ext", weight: 400, load: () => at("outfit/files/outfit-latin-ext-400-normal.woff") },
  { name: "Outfit Ext", weight: 600, load: () => at("outfit/files/outfit-latin-ext-600-normal.woff") },
  { name: "Outfit Ext", weight: 700, load: () => at("outfit/files/outfit-latin-ext-700-normal.woff") },
  { name: "Atkinson", weight: 400, load: () => at("atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-400-normal.woff") },
  { name: "Atkinson Ext", weight: 400, load: () => at("atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-ext-400-normal.woff") },
] as const;

let fonts: Promise<{ name: string; weight: 400 | 600 | 700; style: "normal"; data: Buffer }[]> | undefined;
const loadFonts = () => (fonts ??= Promise.all(FONTS.map(async (f) => ({ name: f.name, weight: f.weight, style: "normal" as const, data: await f.load() }))));

/**
 * A drawing as a JPEG. WhatsApp ignores a share image over 600 KB, which a PNG
 * of nine photos easily is. Kept for an hour by the servers in front of the
 * site, and no longer: a page that is taken down must not live on in its image.
 */
export async function draw(element: ReactElement): Promise<Response> {
  const png = await new ImageResponse(element, { ...SIZE, fonts: await loadFonts() }).arrayBuffer();
  const jpeg = await sharp(Buffer.from(png)).jpeg({ quality: 86, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
  return new Response(new Uint8Array(jpeg), {
    headers: { "Content-Type": TYPE, "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=600" },
  });
}
