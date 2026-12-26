// Which creators the app suggests: full pages, the fullest first.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FULL_PAGE, fullest } from "../src/lib/data/full.ts";

test("only creators with a full page are suggested, the fullest first", () => {
  const creators = [
    { name: "empty", products: 0 }, { name: "small", products: FULL_PAGE - 1 }, { name: "just full", products: FULL_PAGE },
    { name: "huberman", products: 55 }, { name: "tim", products: 207 },
  ];
  assert.deepEqual(fullest(creators).map((c) => c.name), ["tim", "huberman", "just full"]);
  assert.equal(creators[0].name, "empty", "the list it was given is left as it was");
  assert.deepEqual(fullest(creators.slice(0, 2)), []);
});
