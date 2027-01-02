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

/**
 * The product wall behind sign-in and check-your-email, chosen the same way,
 * row by row. Under the scrim a white ground is only a grey square, so every
 * picture here fills its own.
 */
const WALL = [
  [
    "/tim.ferriss/food-drink/manukora-mgo-1000-m-nuka-honey",
    "/joe.rogan/tech-studio/velociraptor-1000",
    "/chris.williamson/outdoors-clothing/away-the-bigger-carry-on",
    "/kevin.rose/home-everyday/hinoki-incense",
    "/mkbhd/best-headphones-earbuds/powerbeats-pro-2",
    "/tim.ferriss/kitchen-coffee/made-in-silicone-universal-lid",
  ],
  [
    "/joe.rogan/tech-studio/tesla-model-s-plaid-s-apex",
    "/tim.ferriss/food-drink/oma-nourishing-seaweed-soup",
    "/joe.rogan/tech-studio/h-g-capisco",
    "/tim.ferriss/food-drink/vashon-island-coffee-dust",
    "/bryan.johnson/home-sleep/rhythm-light-machine",
    "/tim.ferriss/outdoors-clothing/mesh-stitch-button-up-sweater-polo",
  ],
  [
    "/joe.rogan/gym-recovery/theragun",
    "/tim.ferriss/food-drink/rozendal-fynbos-botanical-vinegar",
    "/lex.fridman/tech-audio/kinesis-advantage-keyboard",
    "/chris.williamson/outdoors-clothing/crocs",
    "/mkbhd/everyday-carry/anker-747-charger",
    "/kevin.rose/food-drink/oolong-tea",
  ],
  [
    "/tim.ferriss/home-sleep/hibi-incense-matches",
    "/tim.ferriss/food-drink/ruby-hibiscus-water",
    "/chris.williamson/home-sleep/ohm-resonance-lamp",
    "/peter.attia/fitness-recovery/goruck-padded-hip-belt",
    "/mkbhd/desk-setup/studio-display-xdr",
    "/tim.ferriss/home-sleep/four-sigmatic-body-butter",
  ],
  [
    "/sahil.bloom/desk-focus/ugmonk-analog-cards",
    "/bryan.johnson/recovery-health-tech/hpo-tech-hyperbaric-chamber",
    "/tim.ferriss/outdoors-clothing/pan-slings",
    "/tim.ferriss/tech-audio/paperlike-ipad-screen-protector",
    "/peter.attia/food-drink/ghia",
    "/joe.rogan/gym-recovery/echo-bike",
    "/andrew.huberman/skin-oral-care/zellie-s-xylitol-gum",
    "/bryan.johnson/recovery-health-tech/nuropod",
  ],
];

/** The products at these addresses. One that is no longer public is replaced by something several creators recommend, so a takedown never leaves a hole. */
async function chosen(addresses: string[]): Promise<HeroPicture[]> {
  const byAddress = new Map((await catalogue()).entries.map((e) => [e.href, e]));
  const spare = (await getMostMixed(40)).filter((i) => !i.book).map((i) => i.product).filter((p) => p.image && !p.sponsored && !addresses.includes(p.href));
  return addresses.flatMap((href) => {
    const own = byAddress.get(href);
    const entry = own?.image ? own : spare.shift();
    return entry?.image ? [{ name: entry.name, by: entry.creator.name, href: entry.href, image: entry.image }] : [];
  });
}

/** Ten pictures, or none. */
async function getHero(): Promise<HeroPicture[]> {
  "use cache";
  publicData();
  const pictures = await chosen(HERO);
  return pictures.length === HERO.length ? pictures : [];
}

/** The wall's pictures, row by row. With too few to fill it (the demo data) they come round again. */
export async function getWall(): Promise<string[][]> {
  "use cache";
  publicData();
  const { entries } = await catalogue();
  const found = (await chosen(WALL.flat())).map((p) => p.image);
  const pictures = found.length ? found : entries.flatMap((e) => (e.image ? [e.image] : []));
  let next = 0;
  return WALL.map((row) => row.flatMap(() => (pictures.length ? [pictures[next++ % pictures.length]] : [])));
}

/** What a visitor finds on the front page (A8): a mosaic of products, the creators, what they agree on, lists to start with, and one real review. */
export async function getFrontPage() {
  const [hero, creators, most, lists, example] = await Promise.all([getHero(), getFaces(), getMostMixed(8), getStartingLists(8), getExample()]);
  return { hero, creators, most, lists, example };
}
