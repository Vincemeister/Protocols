import "server-only";
import sharp from "sharp";

// Screenshots side by side, the way an app store shows them (see "Showcase
// pictures" in src/lib/scrape/apps.ts). The shape is a card's (4:3), so a card
// and the product page show all of it, and a square tile its middle. The
// ground is left clear: the frame's own colour shows, in either theme.

const WIDTH = 1600, HEIGHT = 1200, MARGIN = 64, GAP = 48;

export async function drawShowcase(shots: Uint8Array[]): Promise<Uint8Array | null> {
  const read = await Promise.all(shots.map(async (bytes) => {
    try {
      const { width, height } = await sharp(bytes, { limitInputPixels: 50_000_000 }).metadata();
      return width && height ? { bytes, ratio: width / height } : null;
    } catch {
      return null;
    }
  }));
  const good = read.filter((s) => s !== null);
  if (!good.length) return null;
  // One that is wide already, or the only one that could be had, needs no company.
  if (good.length === 1 || good[0].ratio >= 1) return good[0].bytes;
  const tall = good.filter((s) => s.ratio < 1);
  const ratios = tall.reduce((sum, s) => sum + s.ratio, 0);
  const room = WIDTH - 2 * MARGIN - GAP * (tall.length - 1);
  const height = Math.floor(Math.min(HEIGHT - 2 * MARGIN, room / ratios));
  const widths = tall.map((s) => Math.round(s.ratio * height));
  let left = Math.round((WIDTH - widths.reduce((a, b) => a + b, 0) - GAP * (tall.length - 1)) / 2);
  const top = Math.round((HEIGHT - height) / 2);
  const layers = [];
  for (const [i, shot] of tall.entries()) {
    layers.push({ input: await sharp(shot.bytes).resize(widths[i], height, { fit: "fill" }).png().toBuffer(), left, top });
    left += widths[i] + GAP;
  }
  const drawn = await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers).webp({ quality: 86 }).toBuffer();
  return new Uint8Array(drawn);
}
