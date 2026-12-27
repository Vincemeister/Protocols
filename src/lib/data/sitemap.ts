import "server-only";
import { publicLists } from "./catalogue";
import { loadProtocolAddresses, publicData } from "./dataset";
import { listEditedAt } from "./dated";
import { isDemo } from "./demo";
import { catalogue } from "./public";

export interface Entry { path: string; at?: string; image?: string }

/**
 * Every public page worth finding: creators, lists, protocols and products that have
 * something on them. Built from what the pages themselves show, so a hidden
 * profile or an unapproved product cannot be in it; the demo profiles are left out.
 */
export async function getPublicPages(): Promise<Entry[]> {
  "use cache";
  publicData();
  const newest = (dates: string[]) => dates.reduce((a, b) => (a > b ? a : b));
  const [{ profiles, lists, entries }, protocols] = await Promise.all([catalogue(), loadProtocolAddresses()]);
  return profiles.filter((c) => c.is_public && !isDemo(c.id)).flatMap((creator) => {
    const products = entries.filter((e) => e.creator.id === creator.id);
    if (!products.length) return [];
    const filled = publicLists(lists, creator.id).flatMap((l) => {
      const inList = products.filter((p) => p.list.id === l.id);
      return inList.length ? [{ slug: l.slug, editedAt: listEditedAt(l, inList) }] : [];
    });
    return [
      { path: `/${creator.username}`, at: newest([...filled.map((l) => l.editedAt), ...products.map((p) => p.datedAt)]) },
      ...filled.map((l) => ({ path: `/${creator.username}/${l.slug}`, at: l.editedAt })),
      ...protocols.filter((p) => p.owner_id === creator.id).map((p) => ({ path: `/${creator.username}/protocols/${p.slug}`, at: p.updated_at })),
      ...products.map((p) => ({ path: p.href, at: p.datedAt, image: p.image })),
    ];
  });
}
