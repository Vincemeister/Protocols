import "server-only";
import { publicLists } from "./catalogue";
import { publicData } from "./dataset";
import { isDemo } from "./demo";
import { catalogue } from "./public";

export interface Entry { path: string; at?: string; image?: string }

/**
 * Every public page worth finding: creators, lists and products that have
 * something on them. Built from what the pages themselves show, so a hidden
 * profile or an unapproved product cannot be in it; the demo profiles are left out.
 */
export async function getPublicPages(): Promise<Entry[]> {
  "use cache";
  publicData();
  const newest = (dates: string[]) => dates.reduce((a, b) => (a > b ? a : b));
  const { profiles, lists, entries } = await catalogue();
  return profiles.filter((c) => c.is_public && !isDemo(c.id)).flatMap((creator) => {
    const products = entries.filter((e) => e.creator.id === creator.id);
    if (!products.length) return [];
    const filled = publicLists(lists, creator.id).filter((l) => products.some((p) => p.list.id === l.id));
    return [
      { path: `/${creator.username}`, at: newest([...filled.map((l) => l.updated_at), ...products.map((p) => p.datedAt)]) },
      ...filled.map((l) => ({ path: `/${creator.username}/${l.slug}`, at: l.updated_at })),
      ...products.map((p) => ({ path: p.href, at: p.datedAt, image: p.image })),
    ];
  });
}
