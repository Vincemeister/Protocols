// Draws the home-screen icons from the mark (design-system/assets/Logos/
// favolist-mark.svg) and writes them to public/brand/. Run by hand after the
// mark changes: `node scripts/build-app-icons.mjs`. The outputs are committed.
//
// The mark is seven squares, so this needs no image library: it reads the
// <rect>s, scales them, and writes the PNG bytes itself (zlib ships with Node).
//
// Sizes: 192 and 512 are what Android asks of an installable site, 180 is
// iOS's home-screen size. Each has the mark on white with the brand book's
// clear space (one small square, 26/128 of the mark, on every side). The
// "maskable" one is for Android's shaped icons, which may crop to a circle:
// there the mark stays inside the middle 56%, the largest square a circle of
// 80% leaves whole.
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const root = new URL("..", import.meta.url);
const svg = readFileSync(new URL("design-system/assets/Logos/favolist-mark.svg", root), "utf8");
const rects = [...svg.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" fill="#([0-9a-f]{6})"/g)]
  .map(([, x, y, w, h, fill]) => ({ x: +x, y: +y, w: +w, h: +h, rgb: [0, 2, 4].map((i) => parseInt(fill.slice(i, i + 2), 16)) }));
if (rects.length !== 7) throw new Error("The mark should be seven squares; the SVG has changed shape.");

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii"); data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

/** A square PNG of `size` pixels: white, with the mark filling `share` of its width, centred. */
function icon(size, share) {
  const px = Buffer.alloc(size * size * 3, 0xff);
  const scale = (size * share) / 128, offset = (size * (1 - share)) / 2;
  for (const r of rects) {
    const x0 = Math.round(offset + r.x * scale), x1 = Math.round(offset + (r.x + r.w) * scale);
    const y0 = Math.round(offset + r.y * scale), y1 = Math.round(offset + (r.y + r.h) * scale);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set(r.rgb, (y * size + x) * 3);
  }
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) px.copy(rows, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3); // each row starts with filter byte 0
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const CLEAR = 128 / (128 + 2 * 26); // the mark with one small square of clear space on every side
for (const [name, size, share] of [["app-icon-180", 180, CLEAR], ["app-icon-192", 192, CLEAR], ["app-icon-512", 512, CLEAR], ["app-icon-maskable-512", 512, 0.56]]) {
  writeFileSync(new URL(`public/brand/${name}.png`, root), icon(size, share));
  console.log(`public/brand/${name}.png`);
}
