/**
 * How a visitor likes product lists shown: as cards with the review ("rows",
 * the designed layout) or as a compact grid of pictures and names ("grid";
 * Vini, 13 Dec 2026). The choice is remembered on the device, in localStorage,
 * so it needs no account and keeps the public pages static.
 *
 * Both layouts are in the page and CSS shows one, chosen by `data-products` on
 * <html>. The inline script below sets that attribute before first paint (as
 * the theme script does), so someone who chose the grid never sees the cards
 * flash first.
 */
export type ProductView = "rows" | "grid";

export const PRODUCT_VIEW_KEY = "fv-products";

export const productViewInitScript = `(function(){try{if(localStorage.getItem("${PRODUCT_VIEW_KEY}")==="grid")document.documentElement.setAttribute("data-products","grid");}catch(e){}})();`;

export function readProductView(): ProductView {
  return document.documentElement.getAttribute("data-products") === "grid" ? "grid" : "rows";
}

/** Show product lists this way now, on every page, and remember it. */
export function setProductView(view: ProductView) {
  try {
    if (view === "grid") localStorage.setItem(PRODUCT_VIEW_KEY, "grid");
    else localStorage.removeItem(PRODUCT_VIEW_KEY);
  } catch {
    // Private browsing without storage: the choice holds for this page only.
  }
  if (view === "grid") document.documentElement.setAttribute("data-products", "grid");
  else document.documentElement.removeAttribute("data-products");
}
