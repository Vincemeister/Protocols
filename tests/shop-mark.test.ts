import { test } from "node:test";
import assert from "node:assert/strict";
import { shopMarkOf } from "../src/lib/shop-mark.ts";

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
