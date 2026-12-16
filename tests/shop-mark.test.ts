import { test } from "node:test";
import assert from "node:assert/strict";
import { chipOf, shopMarkOf } from "../src/lib/shop-mark.ts";

test("a book on Amazon carries Amazon's mark", () => {
  assert.equal(shopMarkOf("https://www.amazon.com/dp/B00918JQ0C?tag=offsitoftimfe-20", "Books"), "amazon");
  assert.equal(shopMarkOf("https://www.amazon.co.uk/Some-Title/dp/0679754474", "Favourites"), "amazon");
});

test("anything else does not", () => {
  assert.equal(shopMarkOf("https://www.amazon.com/dp/B06XQRW121", "Gadgets"), undefined);
  assert.equal(shopMarkOf("https://www.phaidon.com/store/art/some-book", "Books"), undefined);
  assert.equal(shopMarkOf("https://notamazon.com/dp/0679754474", "Books"), undefined);
  assert.equal(shopMarkOf(null, "Books"), undefined);
  assert.equal(shopMarkOf("not an address", "Books"), undefined);
});

test("a book's chip never shows its author: the shop's mark, or nothing", () => {
  assert.deepEqual(chipOf({ brand: "John McPhee", url: "https://www.amazon.com/dp/B00918JQ0C" }, "Books"), { mark: "amazon" });
  assert.deepEqual(chipOf({ brand: "Larry McMurtry", url: "https://www.audible.com/pd/Lonesome-Dove-Audiobook/B07BGQ2ZQ3" }, "Books"), {});
  assert.deepEqual(chipOf({ brand: "Someone", url: null }, "Books"), {});
  assert.deepEqual(chipOf({ brand: "Fellow", url: "https://fellowproducts.com/x" }, "Kitchen & coffee"), { name: "Fellow" });
  assert.deepEqual(chipOf({ brand: "Fellow", logo: "https://x/logo.png", url: "https://fellowproducts.com/x" }, "Books"), { name: "Fellow" });
});
