import type { CreatorSummary, CurationList, PublishedReview, QueuedCandidate } from "@/lib/seed/data";

// Made-up creators, products and words for the curation screens on /dev/screens.

const RIB = "Mudtools Sherrill rib. I have thrown with the same red rib for nine years. It bends exactly as far as my hand wants it to, and I have never found another that does.\n\nIt comes in six stiffnesses, colour-coded. Red is the softest, and the one to start with if you throw small. Mine has a nick on one edge from a kiln shelf, and I have come to rely on the nick.";

const creator = (id: string, name: string, username: string, n: Partial<CreatorSummary>): CreatorSummary =>
  ({ id, name, username, isPublic: false, waiting: 0, products: 0, sponsors: 0, ties: 0, toCheck: 0, published: 0, withoutPictures: 0, ...n });
export const CURATORS: CreatorSummary[] = [
  creator("p1", "Mira Santoso", "mira.makes", { waiting: 9, products: 8, sponsors: 2, ties: 2, toCheck: 2, published: 3, withoutPictures: 1 }),
  creator("p2", "Ketut Arta", "ketut.rides", { waiting: 74, products: 72, sponsors: 1, toCheck: 4 }),
  creator("p3", "Sebastian Holm", "seb.holm", { isPublic: true, waiting: 112, products: 89, ties: 3, published: 207, withoutPictures: 42 }),
];

export const CURATION_LISTS: CurationList[] = [
  { id: "l1", profileId: "p1", name: "Studio tools" },
  { id: "l2", profileId: "p1", name: "Books" },
  { id: "l3", profileId: "p1", name: "Kitchen & coffee" },
];

const waiting = (id: string, c: Partial<QueuedCandidate> & Pick<QueuedCandidate, "name" | "category" | "quote">): QueuedCandidate => ({
  id, profileId: "p1", username: "mira.makes", creator: "Mira Santoso", speaker: "creator", sameAs: c.name.toLowerCase(), url: "https://example.com/product",
  source: { title: "Clay Hours #112", url: "https://example.com/clay-hours-112", date: "2 Sep 2026" }, ...c,
});
export const WAITING: QueuedCandidate[] = [
  waiting("c1", { name: "Mudtools Sherrill rib", brand: "Mudtools", category: "Studio tools", passage: RIB, quote: "I have thrown with the same red rib for nine years.", hint: "bullet 3", source: { title: "The Slow Lane", date: "17 Oct 2026" } }),
  waiting("c2", { name: "Kiln Share", brand: "Kiln Share", category: "Studio tools", speaker: "sponsor_read", code: "MIRA", codeTerms: "15% off", quote: "I rented kiln space through them for two years before I had my own." }),
  waiting("c3", { name: "Giffin Grip", brand: "Giffin Tec", category: "Studio tools", doubt: "They only say “the grip”: the exact model is our guess.", quote: "The grip holds the pot while I trim, and I stopped ruining feet the week it arrived." }),
  waiting("c4", { name: "Slow Wheel", brand: "Slow Wheel", category: "Studio tools", tie: "Invested in the company, and says so.", quote: "It turns at the speed I think at. I put a little money into them because I wanted it to exist." }),
  waiting("c5", { name: "The Unknown Craftsman", brand: "Soetsu Yanagi", category: "Books", url: "https://www.amazon.com/dp/1568365209", quote: "I reread the first essay every January." }),
  waiting("c6", { name: "The Unknown Craftsman", brand: "Soetsu Yanagi", category: "Books", url: "https://www.amazon.com/dp/1568365209", quote: "The book I give to anyone who asks why a bowl should be plain.", source: { title: "The Slow Lane", date: "9 Jan 2025" } }),
  waiting("c7", { name: "Pioneer Pottery", brand: "Michael Cardew", category: "Books", confidence: 0.5, quote: "Someone put it in my hands and I did not sleep." }),
  waiting("c8", { name: "Moccamaster", brand: "Technivorm", category: "Kitchen & coffee", quote: "It has made every pot of coffee in this studio since 2016, and I have replaced one gasket. The switch is loud and I love it. If mine broke tonight I would order the same one before breakfast, in the same silly colour, and be annoyed for exactly one morning." }),
  waiting("c9", { name: "Hario Skerton", brand: "Hario", category: "Kitchen & coffee", speaker: "sponsor_read", codeUrl: "https://example.com/mira", codeTerms: "Free shipping", tie: "Paid partner since 2024.", quote: "I grind by hand because it is the only two minutes of the morning nobody can take from me." }),
];

export const PUBLISHED: PublishedReview[] = [
  { productId: "p1", username: "mira.makes", creator: "Mira Santoso", listId: "l1", list: "Studio tools", name: "Mudtools Sherrill rib", brand: "Mudtools", passage: RIB, review: "I have thrown with the same red rib for nine years. It bends exactly as far as my hand wants it to, and I have never found another that does.", source: { title: "The Slow Lane", date: "17 Oct 2026" }, url: "https://example.com/rib", images: ["slate", "umber", "sage", "plum"].map((t) => `/demo/covers/${t}.svg`), logo: "/demo/logos/symbol.svg", book: false, matched: true },
  { productId: "p2", username: "mira.makes", creator: "Mira Santoso", listId: "l1", list: "Studio tools", name: "Kiln Share", brand: "Kiln Share", review: "I rented kiln space through them for two years before I had my own.", source: { title: "Clay Hours #112", url: "https://example.com/clay-hours-112", date: "3 Sep 2026" }, url: "https://example.com/kiln", images: ["/demo/covers/sage.svg"], book: false, matched: true },
  { productId: "p3", username: "mira.makes", creator: "Mira Santoso", listId: "l2", list: "Books", name: "The Unknown Craftsman", brand: "Soetsu Yanagi", review: "I reread the first essay every January.", source: { title: "Clay Hours #112", url: "https://example.com/clay-hours-112", date: "3 Sep 2026" }, url: "https://www.amazon.com/dp/1568365209", images: [], book: true, matched: false },
];
