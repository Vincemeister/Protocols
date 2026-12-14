"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui";
import { readProductView, setProductView, type ProductView } from "@/lib/product-view";

// Every switch on the page re-reads the attribute when one of them changes it.
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Cards with reviews, or the compact grid (see `@/lib/product-view`). Two icon
 * buttons, the pressed one in ink, as the heart and bookmark are pressed.
 * useSyncExternalStore reads a value that lives outside React (here, an
 * attribute on <html> set before paint) and gives the server's answer ("rows")
 * while hydrating, so the markup matches.
 */
export function ViewSwitch() {
  const view = useSyncExternalStore(subscribe, readProductView, () => "rows" as ProductView);
  function choose(next: ProductView) {
    setProductView(next);
    listeners.forEach((fn) => fn());
  }
  return (
    <div className="view-switch" role="group" aria-label="Show products as">
      <button className="fv-icon-btn" type="button" aria-label="Cards with reviews" aria-pressed={view === "rows"} onClick={() => choose("rows")}>
        <Icon name="rows-3" />
      </button>
      <button className="fv-icon-btn" type="button" aria-label="Compact grid" aria-pressed={view === "grid"} onClick={() => choose("grid")}>
        <Icon name="layout-grid" />
      </button>
    </div>
  );
}
