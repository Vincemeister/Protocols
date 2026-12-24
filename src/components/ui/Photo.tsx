import type { ComponentProps } from "react";
import { sized, sizes, type Width } from "@/lib/picture";

interface PhotoProps extends Omit<ComponentProps<"img">, "src" | "srcSet" | "loading"> {
  src: string;
  /** The widths to choose from, smallest first; with more than one, `sizes` says how wide it is shown. */
  widths: readonly Width[];
  /** Load at once, for a picture seen as the page opens. Every other waits until it is scrolled near. */
  eager?: boolean;
}

/** A card across the column (640px at most). */
export const CARD: Pick<PhotoProps, "widths" | "sizes"> = { widths: [800, 1200], sizes: "(min-width: 640px) 640px, 100vw" };

/** A stored picture at the size it is shown (src/lib/picture.ts). Not in the design system: an <img> and nothing more. */
export function Photo({ src, widths, sizes: shown, eager, alt = "", ...rest }: PhotoProps) {
  // `loading` and `sizes` come before `src`, so a browser reading along knows them before it starts to load.
  return (
    // eslint-disable-next-line @next/next/no-img-element -- resized by /api/picture
    <img loading={eager ? undefined : "lazy"} decoding="async" sizes={widths.length > 1 ? shown : undefined} srcSet={widths.length > 1 ? sizes(src, widths) : undefined} src={sized(src, widths[0])} alt={alt} {...rest} />
  );
}
