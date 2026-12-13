"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/ui";

/**
 * A product card's pictures, swipeable where the card is (profile, list, feed),
 * so a visitor can look a product over the way a shop's category page lets
 * them, before opening it for the whole review (Vini, 13 Dec 2026).
 *
 * Every picture is a link to the product page, as the single picture was: a
 * tap opens the product, a sideways swipe moves to the next picture (the
 * browser never turns a scroll into a click). The scrolling is the browser's
 * own CSS scroll snapping, as in the product page's Gallery; arrows appear on
 * desktop while the pointer is over the picture.
 *
 * Not in the design system (its ProductCard shows one picture): the same
 * `.gallery` pieces as the product page's Gallery, styled in frame.css. Give
 * it a README at the next re-export.
 */
export function CardGallery({ images, name, href, ratio }: { images: string[]; name: string; href?: string; ratio?: CSSProperties["aspectRatio"] }) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const frame = ratio ? { aspectRatio: ratio } : undefined;

  function go(i: number) {
    const el = track.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: Math.max(0, Math.min(images.length - 1, i)) * el.clientWidth, behavior: calm ? "auto" : "smooth" });
  }

  function onScroll() {
    const el = track.current;
    if (!el) return;
    const now = Math.round(el.scrollLeft / el.clientWidth);
    if (now !== at) setAt(now);
  }

  return (
    <div className="gallery-stage card-gallery">
      <div className="gallery-track" ref={track} onScroll={onScroll} aria-label={`Pictures of ${name}`}>
        {images.map((src, i) => {
          const img = <img src={src} alt={i === 0 ? name : `${name}, picture ${i + 1}`} loading={i === 0 ? undefined : "lazy"} draggable={false} />;
          return href ? (
            <Link className="fv-product-image gallery-slide" style={frame} href={href} key={src} tabIndex={i === 0 ? undefined : -1} aria-label={i === 0 ? name : undefined}>{img}</Link>
          ) : (
            <div className="fv-product-image gallery-slide" style={frame} key={src}>{img}</div>
          );
        })}
      </div>
      <span className="gallery-count caption" aria-live="polite">{at + 1} / {images.length}</span>
      <button className="fv-icon-btn gallery-arrow gallery-prev" type="button" aria-label="Previous picture" disabled={at === 0} onClick={() => go(at - 1)}>
        <Icon name="chevron-left" />
      </button>
      <button className="fv-icon-btn gallery-arrow gallery-next" type="button" aria-label="Next picture" disabled={at === images.length - 1} onClick={() => go(at + 1)}>
        <Icon name="chevron-right" />
      </button>
    </div>
  );
}
