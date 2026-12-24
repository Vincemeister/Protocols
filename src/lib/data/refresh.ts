import "server-only";
import { revalidateTag, updateTag } from "next/cache";
import { PUBLIC_DATA, creatorTag } from "./dataset";

// After a write: which finished public pages are made anew, and when. Only
// for Server Actions (updateTag works nowhere else).
//
// Next has two ways. updateTag throws a page away, so its next visitor waits
// while it is made again (2 to 9 seconds, measured on the live site).
// revalidateTag marks it as old: the next visitor gets it at once as it was,
// and it is made again behind them.

/**
 * An ordinary save: these creators' own pages are thrown away, so the change
 * shows on them at once. Every other page (the feed, search, other creators'
 * suggestions) is only marked as old. Null, when it is not known whose pages
 * changed, refreshes everything.
 */
export function refreshCreators(profileIds: string[] | null) {
  if (!profileIds) return refreshEverything();
  for (const id of profileIds) updateTag(creatorTag(id));
  revalidateTag(PUBLIC_DATA, "catalogue");
}

/**
 * Every public page, thrown away. For whatever takes something down, hides it,
 * shows it or gives it another address: nobody may still be served what was
 * there before, not even once.
 */
export function refreshEverything() {
  updateTag(PUBLIC_DATA);
}
