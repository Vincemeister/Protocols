// What became of fetching one product's pictures, and how the curation
// screens say it. Pure, so that the browser and the tests can use it.

/** Why a page gave no pictures: the shop turns our server away, it has no such page, it was too slow, or it shows none (or no more than the product has). `lost`: the answer never reached this device (it went to sleep, or offline), which is not the shop's doing. */
export type NoPictures = "refused" | "gone" | "slow" | "none" | "lost";
export interface PictureAnswer { found: number; why?: NoPictures }

/** For one page the admin named. */
export const PAGE_TROUBLE: Record<NoPictures, string> = {
  refused: "That shop turns our server away. Try another page that shows the product.",
  gone: "There is no page at that address any more. Try another page that shows the product.",
  slow: "That page took too long to answer. Try again, or name another page.",
  none: "That page shows no pictures we can read. Try another page that shows the product.",
  lost: "The connection dropped. Try again.",
};

const REASONS: [NoPictures, string][] = [
  ["refused", "The shop turns our server away"],
  ["gone", "The page is gone"],
  ["slow", "Too slow to answer, try again"],
  ["none", "No more pictures on the page"],
  ["lost", "The connection dropped, try again"],
];

/** "The shop turns our server away: A, B and 3 more. The page is gone: C." */
export function sayMissing(missing: { name: string; why: NoPictures }[], show = 4): string {
  return REASONS.flatMap(([why, words]) => {
    const names = missing.filter((m) => m.why === why).map((m) => m.name);
    if (!names.length) return [];
    return [`${words}: ${names.slice(0, show).join(", ")}${names.length > show ? ` and ${names.length - show} more` : ""}.`];
  }).join(" ");
}
