// Many logos are drawn in black on nothing, for a white page, and vanish on
// the dark theme's badge; a few are white on nothing and vanish on the light
// one. The browser reads the logo's own pixels and, when hardly any of it
// would show, says which theme's badge it needs. Free, and nothing is stored.

export type Ground = "light" | "dark";

/** How bright `surface-raised` is in each theme (relative luminance): #ffffff and #1f0c11. */
const LIGHT = 1, DARK = 0.006;
/** Contrast a logo's part needs to be made out (black and navy fall short on the dark badge, brown and green do not), and how much of the logo must have it. */
const CONTRAST = 2, ENOUGH = 0.2;
/** With less see-through than this the logo brings its own background and shows anywhere. */
const SEE_THROUGH = 0.05;

const channel = (v: number) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);

/** `pixels`: red, green, blue, alpha for each pixel, as a canvas gives them. */
export function groundFor(pixels: Uint8ClampedArray): Ground | undefined {
  let drawn = 0, onLight = 0, onDark = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const bright = 0.2126 * channel(pixels[i]) + 0.7152 * channel(pixels[i + 1]) + 0.0722 * channel(pixels[i + 2]);
    drawn += 1;
    if ((LIGHT + 0.05) / (bright + 0.05) >= CONTRAST) onLight += 1;
    if ((bright + 0.05) / (DARK + 0.05) >= CONTRAST) onDark += 1;
  }
  if (!drawn || 1 - drawn / (pixels.length / 4) < SEE_THROUGH) return undefined;
  if (onDark / drawn < ENOUGH && onLight > onDark) return "light";
  if (onLight / drawn < ENOUGH && onDark > onLight) return "dark";
  return undefined;
}

const known = new Map<string, Promise<Ground | undefined>>();

/** Read a logo once per page, however many cards show it. A server that does not let its pictures be read leaves the badge as it is. */
export function groundOf(src: string): Promise<Ground | undefined> {
  let answer = known.get(src);
  if (!answer) {
    answer = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onerror = () => resolve(undefined);
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 64;
          canvas.height = Math.max(8, Math.min(64, Math.round((64 * img.naturalHeight) / (img.naturalWidth || 64))));
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(groundFor(ctx.getImageData(0, 0, canvas.width, canvas.height).data));
        } catch {
          resolve(undefined);
        }
      };
      img.src = src;
    });
    known.set(src, answer);
  }
  return answer;
}
