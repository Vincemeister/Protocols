import { mosaicLayout } from "@/lib/mosaic";
import type { Width } from "@/lib/picture";
import { Photo } from "./Photo";

interface CoverMosaicProps {
  /** The list's product pictures, in the list's order. */
  pictures: string[];
  shape?: "square" | "banner";
}

/**
 * A list's cover, made of its products' pictures. Not in the design system
 * yet (it shows a single cover photo): added on 27 Nov 2026 because covers
 * are no longer chosen by hand. Styled in app.css (`.cover-mosaic`); fold it
 * into ListCard at the next re-export.
 */
export function CoverMosaic({ pictures, shape = "square" }: CoverMosaicProps) {
  const { tiles, cols } = mosaicLayout(pictures.length, shape);
  if (!tiles) return null;
  // Nine small tiles need little; a banner of one picture spans the column.
  // One picture alone fills the cover, up to 280px on a desktop.
  const alone = shape === "square" && tiles === 1;
  const widths: Width[] = alone ? [480, 800] : shape === "banner" ? [tiles === 1 ? 1200 : 480] : [tiles === 9 ? 200 : 480];
  return (
    <div className="cover-mosaic" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} aria-hidden="true">
      {pictures.slice(0, tiles).map((src, i) => <Photo key={i} src={src} widths={widths} sizes={alone ? "(min-width: 992px) 280px, 50vw" : undefined} />)}
    </div>
  );
}
