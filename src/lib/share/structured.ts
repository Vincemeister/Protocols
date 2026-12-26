import type { PublicList, PublicProduct, PublicProfile, PublicProtocol } from "@/lib/data/public";
import { absolute } from "./site";
import { listDescription, plainReview, profileDescription } from "./text";

// Structured data (schema.org, as JSON-LD): the same facts the page shows, in
// the form search engines read. Two rules shape it:
//
// - No stars. Nobody gives any here, so none are claimed.
// - A quoted review is not marked up as a review. Google asks sites not to
//   mark up reviews taken from elsewhere, and a curated creator has not
//   reviewed anything on Favolist. It is a Quotation, with its source.

type Json = Record<string, unknown>;

const person = (p: Pick<PublicProfile, "name" | "username" | "avatar">, base: string): Json => ({
  "@type": "Person", name: p.name, url: absolute(`/${p.username}`, base), image: p.avatar ? absolute(p.avatar, base) : undefined,
});

const crumbs = (items: [string, string][], base: string): Json => ({
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: absolute(path, base) })),
});

const graph = (...nodes: Json[]): Json => ({ "@context": "https://schema.org", "@graph": nodes });

export function siteData(name: string, description: string, base: string): Json {
  return graph({ "@type": "WebSite", name, description, url: absolute("/", base) });
}

export function profileData(page: { profile: PublicProfile; lists: PublicList[]; products: unknown[] }, base: string): Json {
  const { profile, lists, products } = page;
  const url = absolute(`/${profile.username}`, base);
  const about = {
    ...person(profile, base),
    alternateName: profile.curated ? undefined : `@${profile.username}`,
    description: profile.bio,
    sameAs: profile.links.length ? profile.links.map((l) => l.url) : undefined,
  };
  const facts = {
    "@id": url, url, name: profile.name,
    description: profileDescription({ name: profile.name, bio: profile.bio, lists: lists.map((l) => l.name), products: products.length }),
    hasPart: lists.filter((l) => l.productCount).map((l) => ({ "@type": "CollectionPage", name: l.name, url: absolute(l.href, base) })),
  };
  // "ProfilePage" says the person keeps this page. A curated creator does not, yet: theirs is a collection about them.
  return graph(profile.curated ? { "@type": "CollectionPage", ...facts, about } : { "@type": "ProfilePage", ...facts, mainEntity: about });
}

export function listData(page: { profile: PublicProfile; list: PublicList; products: PublicProduct[] }, base: string): Json {
  const { profile, list, products } = page;
  const url = absolute(list.href, base);
  return graph(
    {
      "@type": "CollectionPage", "@id": url, url, name: `${list.name} by ${profile.name}`, dateModified: list.updatedAt,
      description: listDescription({ name: list.name, intro: list.intro, owner: profile.name, products: products.map((p) => p.name) }),
      [profile.curated ? "about" : "author"]: person(profile, base),
      mainEntity: {
        "@type": "ItemList", numberOfItems: products.length,
        itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, url: absolute(p.href, base) })),
      },
    },
    crumbs([[profile.name, `/${profile.username}`], [list.name, list.href]], base),
  );
}

/** Not a HowTo: that is instructions to follow, and this is what one person does. */
export function protocolData(page: { profile: PublicProfile; protocol: PublicProtocol }, base: string): Json {
  const { profile, protocol } = page;
  const url = absolute(protocol.href, base);
  return graph(
    {
      "@type": "WebPage", "@id": url, url, name: `${protocol.name}, a protocol by ${profile.name}`, dateModified: protocol.updatedAt,
      [profile.curated ? "about" : "author"]: person(profile, base),
      citation: protocol.source ? { "@type": "CreativeWork", name: protocol.source.title, url: protocol.source.url } : undefined,
      mainEntity: {
        "@type": "ItemList", numberOfItems: protocol.steps.length,
        itemListElement: protocol.steps.map((s, i) => ({ "@type": "ListItem", position: i + 1, name: s.title })),
      },
    },
    crumbs([[profile.name, `/${profile.username}`], ["Protocols", `/${profile.username}/protocols`], [protocol.name, protocol.href]], base),
  );
}

export function productData(page: { profile: PublicProfile; list: PublicList; product: PublicProduct }, base: string): Json {
  const { profile, list, product } = page;
  const url = absolute(product.href, base);
  const item: Json = {
    "@type": "Product", name: product.name,
    // A book's "brand" is its author; it is not said to be a brand, as on the page itself.
    brand: product.brand && !product.brandHidden && !product.brandMark ? { "@type": "Brand", name: product.brand } : undefined,
    image: product.images.length ? product.images.map((i) => absolute(i, base)) : undefined,
  };
  const words = plainReview(product.review, product.name, product.brand);
  const node: Json = product.source || profile.curated
    ? {
        "@type": "WebPage", "@id": url, url, name: `${product.name}, recommended by ${profile.name}`, about: item,
        mainEntity: {
          "@type": "Quotation", text: words, spokenByCharacter: person(profile, base), dateCreated: product.datedAt,
          isPartOf: product.source ? { "@type": "CreativeWork", name: product.source.title, url: product.source.url } : undefined,
        },
      }
    : { "@type": "Review", "@id": url, url, itemReviewed: item, author: person(profile, base), datePublished: product.datedAt, reviewBody: words };
  return graph(node, crumbs([[profile.name, `/${profile.username}`], [list.name, list.href], [product.name, product.href]], base));
}

/** For a <script>: "<" is escaped, so words in a review can never close the tag. */
export const toScript = (data: Json) => JSON.stringify(data).replace(/</g, "\\u003c");
