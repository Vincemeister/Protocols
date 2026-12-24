import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGE_ROWS, readAll } from "@/lib/data/read-all";
import type { PublicList, PublicProduct, PublicProfile } from "@/lib/data/public";
import { searchOpen, siteUrl } from "@/lib/share/site";
import { listData, productData, profileData, toScript } from "@/lib/share/structured";
import { cut, listDescription, plainReview, productDescription, profileDescription, quoteFor, shortName, someNames, withoutEmoji } from "@/lib/share/text";

const BASE = "https://example.com";

test("the site's address: its domain, else Vercel's, and a preview names itself", () => {
  assert.equal(siteUrl({ NEXT_PUBLIC_SITE_HOST: "https://favolist.com/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" }), "https://favolist.com");
  assert.equal(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app", VERCEL_ENV: "production" }), "https://x.vercel.app");
  assert.equal(siteUrl({ NEXT_PUBLIC_SITE_HOST: "favolist.com", VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "x-git-y.vercel.app" }), "https://x-git-y.vercel.app");
  assert.equal(siteUrl({}), "http://localhost:3000");
});

test("search engines are invited only to the live site on its own domain", () => {
  assert.equal(searchOpen({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" }), false);
  assert.equal(searchOpen({ NEXT_PUBLIC_SITE_HOST: "favolist.com", VERCEL_ENV: "preview" }), false);
  assert.equal(searchOpen({ NEXT_PUBLIC_SITE_HOST: "favolist.com", VERCEL_ENV: "production" }), true);
});

test("a shared review is plain words: no address, no asterisks, no repeated name", () => {
  const review = "**Matic** (https://maticrobots.com/product?x=1). This is *quiet* (https://a.b/c).\n\nI love it.";
  assert.equal(plainReview(review, "Matic Robot Vacuum", "Matic"), "This is quiet. I love it.");
  // A label that is not the product's exact name goes too, with the shops after it; a bold start of a sentence stays.
  const label = "**Focal Bathys wireless, noise-cancelling headphones** (https://h.com/a) (Headphones.com (https://h.com/a?b=1), Amazon (https://a.com)). These are my current default.";
  assert.equal(plainReview(label, "Focal Bathys Headphones", "Focal"), "These are my current default.");
  assert.equal(plainReview("**The Pan from Our Place** (http://o.com/Tim) has become the one pan I use.", "Titanium Pan"), "The Pan from Our Place has become the one pan I use.");
});

test("emoji are left out of the drawn image, trademark signs and digits are not", () => {
  assert.equal(withoutEmoji("I love it 😂👍🏽 so much ❤️ in 2 sizes, NoCo®"), "I love it so much in 2 sizes, NoCo®");
});

test("the quoted lines are the creator's own, with print's quotation marks", () => {
  const review = "I could not stop thinking about “the rules” in this one, truly. From the description: “An inspiring guide.”";
  assert.equal(quoteFor({ name: "X", review }, 200), "I could not stop thinking about ‘the rules’ in this one, truly.");
  assert.equal(plainReview("Thanks to Maryanna Saenko ( (https://x.com/a)), and all.", "X"), "Thanks to Maryanna Saenko, and all.");
  assert.equal(shortName("From Strength to Strength: Finding Success, Happiness, and Deep Purpose"), "From Strength to Strength");
  assert.equal(shortName("Dune: Part Two"), "Dune: Part Two");
});

test("cutting keeps whole sentences, else whole words, and never adds any", () => {
  const text = "I have used this for ten years. It has never once let me down on the road. The strap is worn.";
  assert.equal(cut(text, 80), "I have used this for ten years. It has never once let me down on the road.");
  assert.equal(cut(text, 500), text);
  const words = cut("one two three four five six seven", 18);
  assert.equal(words, "one two three…");
  assert.ok(cut("It costs 3.5 grams, which Dr. Smith from the lab says is plenty for anyone at all", 40).endsWith("…"));
  assert.ok(cut("x".repeat(400), 160).length <= 160);
});

test("descriptions use the creator's own text first", () => {
  assert.equal(profileDescription({ name: "Mira", bio: "Trail runner.", lists: [], products: 3 }), "Trail runner.");
  assert.equal(
    profileDescription({ name: "Tim Ferriss", lists: ["Books", "Food & drink", "Supplements", "Home"], products: 207 }),
    "207 products Tim Ferriss recommends, each in their own words: Books, Food & drink, Supplements and more.",
  );
  assert.equal(listDescription({ name: "Audio", owner: "Tim", products: ["A", "B"] }), "2 products Tim recommends, each in their own words: A and B.");
  assert.equal(someNames(["A"]), "A");
  assert.ok(productDescription({ name: "Bag", review: "Good. ".repeat(100) }).length <= 160);
});

const profile = { id: "1", username: "tim", name: "Tim", links: [], followers: 0, following: 0 } as PublicProfile;
const list = { id: "l", slug: "audio", name: "Audio", href: "/tim/audio", productCount: 1, updatedAt: "2026-12-01T00:00:00Z", pictures: [] } as unknown as PublicList;
const product = {
  id: "p", slug: "mic", name: "Mic", brand: "Senn", href: "/tim/audio/mic", images: ["https://cdn.example.com/1.jpg"],
  review: "Works </script><b>well</b>.", datedAt: "2026-11-01T00:00:00Z",
} as unknown as PublicProduct;
const nodes = (data: Record<string, unknown>) => data["@graph"] as Record<string, unknown>[];

test("a creator's own review is a Review; a quoted one is a quotation with its source, never a Review", () => {
  assert.equal(nodes(productData({ profile, list, product }, BASE))[0]["@type"], "Review");
  const quoted = productData({ profile: { ...profile, curated: "Curated by Favolist" }, list, product: { ...product, source: { title: "5-Bullet Friday", url: "https://tim.blog/x" } } }, BASE);
  assert.ok(!JSON.stringify(quoted).includes('"Review"'));
  assert.equal((nodes(quoted)[0].mainEntity as Record<string, unknown>)["@type"], "Quotation");
  assert.ok(!JSON.stringify(quoted).match(/rating|price|offers/i));
});

test("a curated page is about its creator, not kept by them", () => {
  const page = { lists: [list], products: [product] };
  assert.equal(nodes(profileData({ ...page, profile }, BASE))[0]["@type"], "ProfilePage");
  const curated = nodes(profileData({ ...page, profile: { ...profile, curated: "x" } }, BASE))[0];
  assert.equal(curated["@type"], "CollectionPage");
  assert.equal((curated.about as Record<string, unknown>).alternateName, undefined);
  assert.equal(nodes(listData({ ...page, profile: { ...profile, curated: "x" }, list }, BASE))[0].author, undefined);
});

test("words in a review cannot close the script they are in", () => {
  const html = toScript(productData({ profile, list, product }, BASE));
  assert.ok(!html.includes("<"));
  assert.equal((nodes(JSON.parse(html))[0]).reviewBody, "Works </script><b>well</b>.");
});

test("tables longer than one answer are read to the end", async () => {
  const table = Array.from({ length: PAGE_ROWS * 2 + 5 }, (_, i) => i);
  let asked = 0;
  const all = await readAll(async (from, to) => { asked++; return { data: table.slice(from, to + 1), error: null }; });
  assert.deepEqual(all.data, table);
  assert.equal(asked, 3);
  const failed = await readAll<number>(async (from) => (from ? { data: null, error: { message: "down" } } : { data: table.slice(0, PAGE_ROWS), error: null }));
  assert.equal(failed.error?.message, "down");
  const together = await readAll(async (from, to) => ({ data: table.slice(from, to + 1), error: null }), 2);
  assert.deepEqual(together.data, table);
});
