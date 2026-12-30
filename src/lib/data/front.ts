import "server-only";
import { publicData } from "./dataset";
import { getExample, getMostMixed } from "./discover";
import { catalogue, getFaces, getStartingLists } from "./public";

/**
 * The pictures of the front page's mosaic, chosen by eye: they have to look
 * good side by side, which nothing in the data says. Several creators, no
 * sponsored product, none its creator has a stake in, and mostly pictures with
 * a ground of their own, so that they read as squares. The first eight are the
 * large squares in reading order, then the two small ones.
 */
const HERO = [
  "/tim.ferriss/food-drink/manukora-mgo-1000-m-nuka-honey",
  "/joe.rogan/tech-studio/tesla-model-s-plaid-s-apex",
  "/mkbhd/desk-setup/logitech-mx-master-4",
  "/tim.ferriss/outdoors-clothing/mesh-stitch-button-up-sweater-polo",
  "/chris.williamson/outdoors-clothing/crocs",
  "/tim.ferriss/food-drink/oma-nourishing-seaweed-soup",
  "/bryan.johnson/home-sleep/rhythm-light-machine",
  "/tim.ferriss/home-sleep/hibi-incense-matches",
  "/mkbhd/best-phones/iphone-duo",
  "/peter.attia/fitness-recovery/keiser-m3i-indoor-bike",
];

export interface HeroPicture { name: string; by: string; href: string; image: string }

/** Ten pictures, or none. One that is no longer public is replaced by something several creators recommend, so a takedown never leaves a hole. */
async function getHero(): Promise<HeroPicture[]> {
  "use cache";
  publicData();
  const byAddress = new Map((await catalogue()).entries.map((e) => [e.href, e]));
  const spare = (await getMostMixed(40)).filter((i) => !i.book).map((i) => i.product).filter((p) => p.image && !HERO.includes(p.href));
  const pictures = HERO.flatMap((href) => {
    const chosen = byAddress.get(href);
    const entry = chosen?.image ? chosen : spare.shift();
    return entry?.image ? [{ name: entry.name, by: entry.creator.name, href: entry.href, image: entry.image }] : [];
  });
  return pictures.length === HERO.length ? pictures : [];
}

/** What a visitor finds on the front page (A8): a mosaic of products, the creators, what they agree on, lists to start with, and one real review. */
export async function getFrontPage() {
  const [hero, creators, most, lists, example] = await Promise.all([getHero(), getFaces(), getMostMixed(8), getStartingLists(8), getExample()]);
  return { hero, creators, most, lists, example };
}
