import { sameBrand } from "../src/lib/brands/name.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { brandPage, isBrandSite } from "../src/lib/brands/site.ts";
import { applyBrands } from "../src/lib/brands/public.ts";

test("a page is the brand's own when its address carries the brand's name", () => {
  assert.ok(isBrandSite("Momentous", "https://www.livemomentous.com/products/creatine"));
  assert.ok(isBrandSite("Eight Sleep", "https://eightsleep.com/tim"));
  assert.ok(isBrandSite("RØDE", "https://rode.com/en/microphones"));
  assert.ok(!isBrandSite("Changing Seas", "https://www.wholefoodsmarket.com/product/salmon"));
  assert.ok(!isBrandSite("Focal", "https://headphones.com/products/focal-bathys")); // in the path, not the address
  assert.ok(!isBrandSite("On", "https://amazon.com/x"));                             // too short to tell
  assert.ok(!isBrandSite("Fellow", null));
});

test("the brand's own site is looked at first, never a marketplace", () => {
  assert.deepEqual(brandPage("Fellow", ["https://www.amazon.com/dp/B1", "https://shop.example/fellow", "https://fellowproducts.com/x"]), { url: "https://fellowproducts.com/x", own: true });
  assert.deepEqual(brandPage("Fellow", ["https://amzn.to/x", "https://shop.example/fellow"]), { url: "https://shop.example/fellow", own: false });
  assert.equal(brandPage("Fellow", ["https://www.amazon.com/dp/B1"]), undefined);
});

test("a product shows its brand's logo, else its own; one left off stays off; a book's author is no brand", () => {
  const products = ["shared", "own", "off", "book", "new"].map((id) => ({ id, brand: "X", brand_logo_url: "own.png" }));
  const brands = [{ id: "b", logo_url: "brand.png", badge: "logo" as const }];
  const links = [
    { id: "shared", brand_id: "b", show_brand_logo: true }, { id: "own", brand_id: "no-logo-yet", show_brand_logo: true },
    { id: "off", brand_id: "b", show_brand_logo: false }, { id: "book", brand_id: null, show_brand_logo: true },
  ];
  const [shared, own, off, book, fresh] = applyBrands(products, brands, links);
  assert.deepEqual([shared.brand_logo_url, (shared as { brand_badge?: string }).brand_badge], ["brand.png", "logo"]);
  assert.equal(own.brand_logo_url, "own.png");
  assert.equal(off.brand_logo_url, null);
  assert.equal((book as { brand_is_author?: boolean }).brand_is_author, true);
  assert.equal(fresh.brand_logo_url, "own.png");
});

test("two spellings of a brand are one brand, as the database has it", () => {
  assert.ok(sameBrand("WHOOP", "Whoop®"));
  assert.ok(sameBrand("Slow-Mag", " Slow  Mag "));
  assert.ok(sameBrand("", null));
  assert.ok(!sameBrand("Peak Design", "Peak"));
});
