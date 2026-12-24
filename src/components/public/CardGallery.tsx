"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { CARD, Icon, Photo } from "@/components/ui";
import { useSlides } from "./useSlides";

/**
 * A product card's pictures, swipeable where the card is (profile, list, feed),
 * so a visitor can look a product over the way a shop's category page lets
 * them, before opening it for the whole review (Vini, 13 Dec 2026). Fingers,
 * trackpads and a mouse drag all swipe (`useSlides`); the arrows stay for a
 * mouse that would rather click.
 *
 * Every picture is a link to the product page, as the single picture was: a
 * tap opens the product, a sideways swipe moves to the next picture (the
 * browser never turns a scroll or a drag into a click). Arrows appear on
 * desktop while the pointer is over the picture.
 *
 * Not in the design system (its ProductCard shows one picture): the same
 * `.gallery` pieces as the product page's Gallery, styled in frame.css. Give
 * it a README at the next re-export.
 */
export function CardGallery({ images, name, href, ratio, eager }: { images: string[]; name: string; href?: string; ratio?: CSSProperties["aspectRatio"]; eager?: boolean }) {
  const { track, at, go, onScroll } = useSlides(images.length);
  // Each picture is put in just before it is reached: most cards are scrolled past without a swipe.
  const [seen, setSeen] = useState(0);
  if (at > seen) setSeen(at);
  const frame = ratio ? { aspectRatio: ratio } : undefined;

  return (
    <div className="gallery-stage card-gallery">
      <div className="gallery-track" ref={track} onScroll={onScroll} aria-label={`Pictures of ${name}`}>
        {images.map((src, i) => {
          const img = i <= seen + 2 ? <Photo src={src} {...CARD} eager={eager && i === 0} alt={i === 0 ? name : `${name}, picture ${i + 1}`} draggable={false} /> : null;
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
