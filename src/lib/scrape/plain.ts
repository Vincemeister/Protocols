import "server-only";
import sharp from "sharp";

/**
 * Whether a picture is a mark on an empty ground: a logo card, or an app
 * icon. Many sites set one as their sharing picture. Measured by how much of
 * it is one single colour, on a small copy.
 */
export async function isMostlyGround(bytes: Uint8Array): Promise<boolean> {
  try {
    const { data } = await sharp(bytes, { limitInputPixels: 50_000_000 }).flatten({ background: "#ffffff" }).resize(64, 64, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
    const counts = new Map<number, number>();
    const step = data.length / (64 * 64);
    for (let i = 0; i < data.length; i += step) {
      const colour = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
      counts.set(colour, (counts.get(colour) ?? 0) + 1);
    }
    return Math.max(...counts.values()) / (64 * 64) >= 0.8;
  } catch {
    return false;
  }
}
