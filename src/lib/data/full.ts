// Which creators are worth suggesting: those with a full page (Vini, 24 Dec:
// "from full lists like Tim Ferriss or Huberman"). Nobody is picked by name,
// so a creator is suggested by themselves once enough of their products are
// public. Pure, so it can be tested without the data loader.

/** Public products from which a page counts as full. Below it a creator can be found and followed, and is not suggested. */
export const FULL_PAGE = 10;

export const isFull = (products: number) => products >= FULL_PAGE;

/** Full pages only, the fullest first; equally full ones keep their order. */
export function fullest<T extends { products: number }>(creators: T[]): T[] {
  return creators.filter((c) => isFull(c.products)).sort((a, b) => b.products - a.products);
}
