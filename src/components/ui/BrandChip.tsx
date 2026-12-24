"use client";

import { useEffect, useRef, useState } from "react";
import { groundOf, type Ground } from "@/lib/logo-ground";
import type { ShopMark } from "@/lib/shop-mark";
import { SHOP_NAMES } from "@/lib/shop-mark";

/** How a brand's badge looks: by the logo's shape, the logo alone, or the logo with the name beside it. */
export type BrandBadge = "auto" | "logo" | "logo_name";

export interface BrandChipProps {
  name: string;
  /**
   * 20px-tall logo. A wordmark (a logo that spells the brand out: Our Place,
   * Ninja) stands alone, as the design system draws the chip; a symbol (an
   * icon: Momentous's M, Eight Sleep's 8) gets the name beside it, or it
   * could not be read. Which one it is comes from its shape (see `WORDMARK`).
   */
  logo?: string;
  /** Beyond index.d.ts: the brand's own setting (Brands tab of the curation screen); "auto", by shape, when it has none. */
  badge?: BrandBadge;
  /** Beyond index.d.ts: for a book (no brand, so no logo), the mark of the shop its link leads to. It stands alone: the author's name is not shown in the chip (Vini, 14 Dec 2026). */
  mark?: ShopMark;
}

// The shop's own mark, as the Simple Icons set drew it (CC0), in the chip's ink so it reads in both themes.
const MARKS: Record<ShopMark, string> = {
  amazon: "M.045 18.02c.072-.116.187-.124.348-.022 3.636 2.11 7.594 3.166 11.87 3.166 2.852 0 5.668-.533 8.447-1.595l.315-.14c.138-.06.234-.1.293-.13.226-.088.39-.046.525.13.12.174.09.336-.12.48-.256.19-.6.41-1.006.654-1.244.743-2.64 1.316-4.185 1.726a17.617 17.617 0 01-10.951-.577 17.88 17.88 0 01-5.43-3.35c-.1-.074-.151-.15-.151-.22 0-.047.021-.09.051-.13zm6.565-6.218c0-1.005.247-1.863.743-2.577.495-.71 1.17-1.25 2.04-1.615.796-.335 1.756-.575 2.912-.72.39-.046 1.033-.103 1.92-.174v-.37c0-.93-.105-1.558-.3-1.875-.302-.43-.78-.65-1.44-.65h-.182c-.48.046-.896.196-1.246.46-.35.27-.575.63-.675 1.096-.06.3-.206.465-.435.51l-2.52-.315c-.248-.06-.372-.18-.372-.39 0-.046.007-.09.022-.15.247-1.29.855-2.25 1.82-2.88.976-.616 2.1-.975 3.39-1.05h.54c1.65 0 2.957.434 3.888 1.29.135.15.27.3.405.48.12.165.224.314.283.45.075.134.15.33.195.57.06.254.105.42.135.51.03.104.062.3.076.615.01.313.02.493.02.553v5.28c0 .376.06.72.165 1.036.105.313.21.54.315.674l.51.674c.09.136.136.256.136.36 0 .12-.06.226-.18.314-1.2 1.05-1.86 1.62-1.963 1.71-.165.135-.375.15-.63.045a6.062 6.062 0 01-.526-.496l-.31-.347a9.391 9.391 0 01-.317-.42l-.3-.435c-.81.886-1.603 1.44-2.4 1.665-.494.15-1.093.227-1.83.227-1.11 0-2.04-.343-2.76-1.034-.72-.69-1.08-1.665-1.08-2.94l-.05-.076zm3.753-.438c0 .566.14 1.02.425 1.364.285.34.675.512 1.155.512.045 0 .106-.007.195-.02.09-.016.134-.023.166-.023.614-.16 1.08-.553 1.424-1.178.165-.28.285-.58.36-.91.09-.32.12-.59.135-.8.015-.195.015-.54.015-1.005v-.54c-.84 0-1.484.06-1.92.18-1.275.36-1.92 1.17-1.92 2.43l-.035-.02zm9.162 7.027c.03-.06.075-.11.132-.17.362-.243.714-.41 1.05-.5a8.094 8.094 0 011.612-.24c.14-.012.28 0 .41.03.65.06 1.05.168 1.172.33.063.09.099.228.099.39v.15c0 .51-.149 1.11-.424 1.8-.278.69-.664 1.248-1.156 1.68-.073.06-.14.09-.197.09-.03 0-.06 0-.09-.012-.09-.044-.107-.12-.064-.24.54-1.26.806-2.143.806-2.64 0-.15-.03-.27-.087-.344-.145-.166-.55-.257-1.224-.257-.243 0-.533.016-.87.046-.363.045-.7.09-1 .135-.09 0-.148-.014-.18-.044-.03-.03-.036-.047-.02-.077 0-.017.006-.03.02-.063v-.06z",
};

/**
 * A logo at least this many times wider than tall is taken for a wordmark.
 * Symbols are about square (an M is 1.4, an 8 is 1); a written-out name is
 * 3 to 8. Free to tell: the browser has the picture anyway, so its shape is
 * read as it loads, with no server work and nothing stored. A logo whose file
 * is a square canvas with words inside reads as a symbol and keeps its name
 * beside it: the safe way to be wrong.
 */
const WORDMARK = 2.5;

export function BrandChip({ name, logo, mark, badge = "auto" }: BrandChipProps) {
  const img = useRef<HTMLImageElement>(null);
  const [wordmark, setWordmark] = useState(false);
  // Which logo has loaded. A logo loads when its card is scrolled near, and only then are its pixels read:
  // on a page of two hundred cards, reading them all at once was two hundred requests nobody had scrolled to.
  const [loaded, setLoaded] = useState<string>();
  const measure = () => {
    const el = img.current;
    if (!el || !el.naturalHeight) return;
    setWordmark(el.naturalWidth / el.naturalHeight >= WORDMARK);
    setLoaded(logo);
  };
  // A logo already loaded before React took over the page fires no load event; read it here.
  useEffect(() => {
    if (img.current?.complete) measure();
    // `measure` reads only the picture and `logo`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logo]);
  // A black logo on nothing would vanish on the dark theme's chip (and a white one on the light theme's):
  // that chip then takes the other theme's colours, which the tokens give to anything inside a data-theme.
  const [ground, setGround] = useState<{ logo: string; needs?: Ground }>();
  useEffect(() => {
    if (!logo || loaded !== logo) return;
    let current = true;
    void groundOf(logo).then((needs) => { if (current) setGround({ logo, needs }); });
    return () => { current = false; };
  }, [logo, loaded]);
  const alone = Boolean((mark && !logo) || (logo && name && (badge === "logo" || (badge === "auto" && wordmark))));
  const gap = name && !alone ? "var(--space-2)" : 0;
  return (
    <span className="fv-brand-chip" data-theme={logo && ground?.logo === logo ? ground.needs : undefined} title={mark && !logo ? SHOP_NAMES[mark] : name}>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- brand logos are tiny and vary in aspect ratio
        <img ref={img} loading="lazy" src={logo} alt={alone ? name : ""} onLoad={measure} style={{ height: 20, maxWidth: alone ? 112 : 64, objectFit: "contain", marginRight: gap }} />
      ) : mark ? (
        <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor" role="img" aria-label={SHOP_NAMES[mark]} style={{ marginRight: gap, flex: "none" }}>
          <path d={MARKS[mark]} />
        </svg>
      ) : null}
      {alone ? null : String(name || "").toUpperCase()}
    </span>
  );
}
