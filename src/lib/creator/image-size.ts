// A picture's width and height, read from the first bytes of its file. Pure,
// so it can be tested without a network or an image library.

/** Null when the size cannot be told (an unusual file); the caller then takes the picture as it is. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  try {
    if (text(1, 4) === "PNG") return { width: view.getUint32(16), height: view.getUint32(20) };
    if (text(0, 3) === "GIF") return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return webpSize(view, text(12, 16));
    if (view.getUint16(0) === 0xffd8) return jpegSize(view);
    if (text(4, 8) === "ftyp") return avifSize(view, bytes);
  } catch {
    // The file ends before its size does.
  }
  return null;
}

/** WebP has three layouts, each with the size in its own place. */
function webpSize(view: DataView, kind: string) {
  if (kind === "VP8 ") return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  if (kind === "VP8L") {
    const bits = view.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (kind === "VP8X") return { width: (view.getUint32(24, true) & 0xffffff) + 1, height: (view.getUint32(26, true) >>> 8) + 1 };
  return null;
}

/** A JPEG is a row of segments; the "start of frame" one holds the size. */
function jpegSize(view: DataView) {
  for (let at = 2; at < view.byteLength; ) {
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) { at += 1; continue; } // padding
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** AVIF: the largest "ispe" (image extent) box; smaller ones belong to tiles or a thumbnail. */
function avifSize(view: DataView, bytes: Uint8Array) {
  let best: { width: number; height: number } | null = null;
  for (let i = 0; i + 16 <= Math.min(bytes.length, 65536); i++) {
    if (bytes[i] !== 0x69 || bytes[i + 1] !== 0x73 || bytes[i + 2] !== 0x70 || bytes[i + 3] !== 0x65) continue;
    const found = { width: view.getUint32(i + 8), height: view.getUint32(i + 12) };
    if (!best || found.width * found.height > best.width * best.height) best = found;
  }
  return best;
}
