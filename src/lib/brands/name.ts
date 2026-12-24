/** Two spellings of one brand: "WHOOP" and "Whoop", "Slow-Mag" and "Slow Mag". The database has the same rule (private.brand_key). */
export const brandKey = (name: string | null | undefined) =>
  (name ?? "").replace(/[®™©]/g, "").toLowerCase().replace(/[\s_-]+/g, " ").trim();

export const sameBrand = (a: string | null | undefined, b: string | null | undefined) => brandKey(a) === brandKey(b);
