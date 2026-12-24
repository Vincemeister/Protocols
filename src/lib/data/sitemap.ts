import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { PUBLIC_DATA } from "./dataset";
import { isDemo } from "./demo";
import { getCreators, getProfilePage } from "./public";

export interface Entry { path: string; at?: string; image?: string }

/**
 * Every public page worth finding: creators, lists and products that have
 * something on them. Built from what the pages themselves show, so a hidden
 * profile or an unapproved product cannot be in it; the demo profiles are left out.
 */
export async function getPublicPages(): Promise<Entry[]> {
  "use cache";
  cacheTag(PUBLIC_DATA);
  cacheLife("minutes");
  const newest = (dates: string[]) => dates.reduce((a, b) => (a > b ? a : b));
  const entries: Entry[] = [];
  for (const creator of (await getCreators()).filter((c) => !isDemo(c.id))) {
    const page = await getProfilePage(creator.username);
    if (!page?.products.length) continue;
    const lists = page.lists.filter((l) => l.productCount);
    entries.push(
      { path: `/${creator.username}`, at: newest([...lists.map((l) => l.updatedAt), ...page.products.map((p) => p.datedAt)]) },
      ...lists.map((l) => ({ path: l.href, at: l.updatedAt })),
      ...page.products.map((p) => ({ path: p.href, at: p.datedAt, image: p.image })),
    );
  }
  return entries;
}
