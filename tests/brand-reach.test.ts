import assert from "node:assert/strict";
import { test } from "node:test";
import { brandSlug, brandsOf, reachLine, reachText } from "../src/lib/data/brand-reach.ts";

const p = (creator: string, brand: string | undefined, sponsored = false, branded = true) => ({ brand, branded, sponsored, creator: { id: creator } });

test("a brand counts each creator once, over all its products and spellings", () => {
  const brands = brandsOf([
    p("ann", "Whoop"), p("ben", "WHOOP", true), p("cat", "WHOOP"), p("cat", "WHOOP", true), // cat also recommends it unpaid
    p("ann", "Sam Harris", false, false), p("ann", undefined), p("ann", "無印"),
  ]);
  assert.deepEqual([...brands.keys()], ["whoop"]); // no author, no nameless product, no name an address cannot hold
  const { name, href, creators, paid, products } = brands.get("whoop")!;
  assert.deepEqual([name, href, creators, paid, products.length], ["WHOOP", "/brand/whoop", 3, 1, 4]);
  assert.equal(brandSlug("Slow-Mag™"), brandSlug("Slow Mag"));
});

test("the sentence says how many were paid", () => {
  assert.equal(reachText({ creators: 1, paid: 0 }), "recommended by 1 creator");
  assert.equal(reachText({ creators: 1, paid: 1 }), "recommended by 1 creator, sponsored");
  assert.equal(reachText({ creators: 7, paid: 5 }), "recommended by 7 creators, 5 of them sponsored");
  assert.equal(reachText({ creators: 2, paid: 2 }), "recommended by 2 creators, both sponsored");
  assert.equal(reachText({ creators: 3, paid: 3 }), "recommended by 3 creators, all sponsored");
});

test("the line shows only when the brand reaches further than the product", () => {
  const brand = { name: "AG1", creators: 4, paid: 0 };
  assert.equal(reachLine(brand, 3), undefined);
  assert.equal(reachLine(brand, 2), "AG1 is recommended by 4 creators");
  assert.equal(reachLine(undefined, 0), undefined);
});
