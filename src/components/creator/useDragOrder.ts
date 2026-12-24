"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/**
 * Reorder a grid of tiles by picking one up and dragging it into place, the
 * way icons are moved on a phone's home screen. Used for a product's pictures
 * (the creator's details screen and the curation queue's Published tab).
 *
 * - Touch: press and hold a moment, then drag. A quick swipe still scrolls
 *   the page, so the grid never traps a thumb.
 * - Mouse: press and move.
 * - The other tiles make room as the held one passes over them (`move` is
 *   called with the new order straight away), and letting go leaves it there.
 * - A drag never counts as a tap: the click that ends it is swallowed, so a
 *   tile's own tap action (choosing or dropping a picture) is not triggered.
 *
 * Each tile spreads `bind(key)` onto its element. The held tile follows the
 * finger with a CSS transform; its place in the grid is the order itself.
 */
export function useDragOrder({ keys, move, drop, disabled }: {
  keys: string[];
  /** The order as it changes while a tile is held. */
  move: (next: string[]) => void;
  /** The order once the tile is let go, for a screen that saves by itself. */
  drop?: (final: string[]) => void;
  disabled?: boolean;
}) {
  const [held, setHeld] = useState<string | null>(null);
  const live = useRef({ keys, move, drop });
  useEffect(() => { live.current = { keys, move, drop }; }, [keys, move, drop]);

  const drag = useRef<{
    key: string; el: HTMLElement; pointer: number; startX: number; startY: number;
    grabX: number; grabY: number; x: number; y: number; active: boolean; timer?: ReturnType<typeof setTimeout>;
    /** The order last asked for, which React may not have drawn yet. */
    next?: string[];
  } | null>(null);
  const swallowClick = useRef(false);

  /** Puts the held tile under the pointer, wherever the grid has moved it to. */
  function follow() {
    const d = drag.current;
    if (!d?.active) return;
    d.el.style.transform = "";
    const home = d.el.getBoundingClientRect();
    d.el.style.transform = `translate(${d.x - d.grabX - home.left}px, ${d.y - d.grabY - home.top}px) scale(1.06)`;
  }

  // After the order changes the held tile sits in a new cell: follow again.
  useEffect(follow, [keys]);

  function start() {
    const d = drag.current;
    if (!d) return;
    d.active = true;
    const box = d.el.getBoundingClientRect();
    d.grabX = d.startX - box.left;
    d.grabY = d.startY - box.top;
    try { d.el.setPointerCapture(d.pointer); } catch { /* the pointer is already gone */ }
    setHeld(d.key);
    navigator.vibrate?.(10);
    follow();
  }

  function end() {
    const d = drag.current;
    if (!d) return;
    clearTimeout(d.timer);
    if (d.active) {
      live.current.drop?.(d.next ?? live.current.keys); // also when let go before the new order is drawn
      swallowClick.current = true;
      // A click only follows a mouse release; on touch nothing would clear the flag.
      setTimeout(() => { swallowClick.current = false; }, 0);
    }
    d.el.style.transform = "";
    drag.current = null;
    setHeld(null);
  }

  // While a tile is held on a touch screen, the finger must not scroll the page.
  // React's touch handlers are passive, so this one is added by hand.
  useEffect(() => {
    const stop = (e: TouchEvent) => { if (drag.current?.active) e.preventDefault(); };
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, []);

  function bind(key: string) {
    return {
      "data-drag-key": key,
      "data-held": held === key ? "true" : undefined,
      onPointerDown(e: ReactPointerEvent<HTMLElement>) {
        if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
        drag.current = {
          key, el: e.currentTarget, pointer: e.pointerId, startX: e.clientX, startY: e.clientY,
          grabX: 0, grabY: 0, x: e.clientX, y: e.clientY, active: false,
        };
        if (e.pointerType !== "mouse") drag.current.timer = setTimeout(start, 250);
      },
      onPointerMove(e: ReactPointerEvent<HTMLElement>) {
        const d = drag.current;
        if (!d || d.pointer !== e.pointerId) return;
        d.x = e.clientX;
        d.y = e.clientY;
        const far = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
        if (!d.active) {
          if (e.pointerType !== "mouse") {
            // A finger that moves before the hold is up is scrolling: let it.
            if (far > 8) { clearTimeout(d.timer); drag.current = null; }
            return;
          }
          if (far <= 5) return;
          start(); // and go on: a quick mouse may already be over another tile
        }
        follow();
        // Until the last change is drawn, the tiles on screen are still in the old order: asking
        // what is under the pointer would find the tile just passed and swap the two back.
        if (d.next && d.next.join() !== live.current.keys.join()) return;
        // Which tile is under the finger? The held one is moved aside for the question.
        d.el.style.visibility = "hidden";
        const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-drag-key]");
        d.el.style.visibility = "";
        const target = over?.dataset.dragKey;
        const { keys: now, move: onMove } = live.current;
        if (!target || target === d.key || !now.includes(target)) return;
        const next = now.filter((k) => k !== d.key);
        next.splice(now.indexOf(target), 0, d.key);
        d.next = next;
        onMove(next);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onClickCapture(e: React.MouseEvent) {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
      onContextMenu(e: React.MouseEvent) {
        // A long press on a phone would otherwise open the picture's menu.
        if (drag.current) e.preventDefault();
      },
      onDragStart(e: React.DragEvent) { e.preventDefault(); },
    };
  }

  return { bind, held };
}
