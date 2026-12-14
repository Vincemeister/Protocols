"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The moving parts of a sideways picture track (the product page's Gallery
 * and a card's CardGallery): which picture is showing, going to one, and
 * swiping with a mouse.
 *
 * Fingers and trackpads already swipe: the track is the browser's own
 * scrolling with CSS scroll snapping. A mouse cannot scroll sideways, so here
 * a press-and-drag moves the track with the pointer and, on release, settles
 * on the next or previous picture, as Instagram's pictures do on a phone.
 * A drag never counts as a click, so a picture that is a link only opens on
 * a real click.
 *
 * A hook is a function whose name starts with "use": React keeps its state
 * (here `at`) between renders of the component that calls it.
 */
export function useSlides(count: number) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  // Where the track is, for the drag listeners (which outlive any one render).
  const atRef = useRef(0);

  function go(i: number) {
    const el = track.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: Math.max(0, Math.min(count - 1, i)) * el.clientWidth, behavior: calm ? "auto" : "smooth" });
  }

  function onScroll() {
    const el = track.current;
    if (!el) return;
    const now = Math.round(el.scrollLeft / el.clientWidth);
    if (now !== atRef.current) {
      atRef.current = now;
      setAt(now);
    }
  }

  // Mouse dragging. Listeners are attached by hand (not as JSX props) so the
  // click that ends a drag can be stopped before a link inside sees it.
  useEffect(() => {
    const el = track.current;
    if (!el || count < 2) return;
    let startX = 0, startLeft = 0, from = 0, dragging = false, moved = false;

    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      startLeft = el.scrollLeft;
      from = atRef.current;
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 6) return;
      if (!moved) {
        moved = true;
        el.setPointerCapture(e.pointerId);
        // Snapping would fight the pointer; it comes back on release.
        el.style.scrollSnapType = "none";
        el.style.cursor = "grabbing";
      }
      el.scrollLeft = startLeft - dx;
    };
    const up = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      const dx = e.clientX - startX;
      const width = el.clientWidth;
      // A short flick is enough: an eighth of the picture's width, or past halfway.
      const step = Math.abs(dx) > Math.min(80, width / 8) ? (dx < 0 ? 1 : -1) : 0;
      el.style.scrollSnapType = "";
      el.style.cursor = "";
      go(from + step);
    };
    const click = (e: MouseEvent) => {
      if (!moved) return;
      moved = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // Pictures and links would otherwise start the browser's own drag-and-drop.
    const noDrag = (e: DragEvent) => e.preventDefault();

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("click", click, true);
    el.addEventListener("dragstart", noDrag);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("dragstart", noDrag);
    };
    // `go` reads only refs and `count`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  return { track, at, go, onScroll };
}
