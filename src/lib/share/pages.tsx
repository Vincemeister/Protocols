import "server-only";
import { ShareImage, SiteImage, type Person, type Shared } from "@/components/share/ShareImage";
import { getListPage, getProductPage, getProfilePage, getProtocolPage, type PublicProfile } from "@/lib/data/public";
import { plural } from "@/lib/format";
import { draw } from "./draw";
import { picture, pictures } from "./pictures";
import { quoteFor, shortName } from "./text";

// The share image of each public page. They read exactly what the page itself
// reads (public.ts), so a hidden profile or an unapproved product has no
// share image for the same reason it has no page.

const gone = () => new Response(null, { status: 404 });
/** Drawing can fail on words it has no letters for; the page then shares as the site does. */
async function show(page: Shared) {
  try {
    return await draw(<ShareImage page={page} />);
  } catch (error) {
    console.error(`Could not draw the share image (${page.kind}, ${page.person.username})`, error);
    return siteImage();
  }
}

const personOf = async (p: PublicProfile): Promise<Person> => ({ name: p.name, username: p.username, avatar: await picture(p.avatar, 224, "cover"), curated: !!p.curated });

export const siteImage = () => draw(<SiteImage />);

export async function profileImage(username: string) {
  const page = await getProfilePage(username);
  if (!page) return gone();
  const { profile, lists, products } = page;
  // One picture from each list in turn, so the squares show the range and not nine books.
  const turns = Math.max(0, ...lists.map((l) => l.pictures.length));
  const mixed = Array.from({ length: turns }, (_, i) => lists.flatMap((l) => l.pictures[i] ?? [])).flat();
  const [person, shots] = await Promise.all([personOf(profile), pictures(mixed, 7, 630)]);
  return show({ kind: "profile", person, facts: products.length ? `${plural(products.length, "product")}, and why` : `@${profile.username}`, pictures: shots });
}

export async function listImage(username: string, list: string) {
  const page = await getListPage(username, list);
  if (!page) return gone();
  const sources = page.list.pictures.length ? page.list.pictures : page.list.cover ? [page.list.cover] : [];
  const [person, shots] = await Promise.all([personOf(page.profile), pictures(sources, 7, 630)]);
  return show({ kind: "list", person, title: page.list.name, facts: plural(page.list.productCount, "product"), pictures: shots });
}

/** Drawn as a list is: its name, and the products of its steps as one square. */
export async function protocolImage(username: string, slug: string) {
  const page = await getProtocolPage(username, slug);
  if (!page) return gone();
  const { protocol } = page;
  const [person, shots] = await Promise.all([personOf(page.profile), pictures(protocol.products.flatMap((p) => p.image ?? []), 7, 630)]);
  return show({ kind: "list", person, title: protocol.name, facts: `Protocol · ${plural(protocol.steps.length, "step")}`, pictures: shots });
}

export async function productImage(username: string, list: string, slug: string) {
  const page = await getProductPage(username, list, slug);
  if (!page) return gone();
  const { product } = page;
  const [person, shot] = await Promise.all([personOf(page.profile), picture(product.image, 630, "contain")]);
  return show({ kind: "product", person, title: shortName(product.name), quote: quoteFor(product, shot ? 170 : 230), picture: shot });
}
