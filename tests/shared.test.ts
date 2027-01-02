import assert from "node:assert/strict";
import { test } from "node:test";
import { countText, indexShared, othersOf, rankShared } from "../src/lib/data/shared.ts";

const p = (id: string, creator: string, name = "Pod", image?: string) => ({ id, name, image, creator: { id: creator } });
const link = (id: string, item: string, book = false) => ({ id, item, book });

test("others: each other creator once, own words before a sponsor's read, the paid ones last and marked", () => {
  const products = [p("1", "ann"), p("4", "cat"), p("2", "ben"), p("3", "ben"), p("5", "dan")];
  const ix = indexShared(products, { products: ["1", "2", "3", "4"].map((id) => link(id, "pod")), sponsored: ["2", "4"] });
  const others = othersOf(products[0], ix);
  assert.deepEqual(others.map((x) => [x.product.id, x.sponsored]), [["3", false], ["4", true]]);
  assert.deepEqual(othersOf(products[4], ix), []);
});

test("ranking: two creators at least, sponsored ones counted and last, most first; fewer sponsored, then newest, breaks a tie", () => {
  const products = [
    p("a1", "ann", "Breath"), p("b1", "ann", "Awareness: The Masters"), p("b2", "ben", "Awareness", "/b.jpg"), p("a2", "ben", "Breath"),
    p("c1", "ann", "Creatine"), p("c2", "ben", "Momentous Creatine"), p("c3", "cat", "Creatine"), p("d1", "ann", "AG1", "/d.jpg"), p("d2", "ben", "AG1", "/d.jpg"),
  ];
  const ranked = rankShared(products, indexShared(products, {
    products: [...["a1", "a2"].map((i) => link(i, "a", true)), ...["b1", "b2"].map((i) => link(i, "b", true)), ...["c1", "c2", "c3"].map((i) => link(i, "c")), ...["d1", "d2"].map((i) => link(i, "d"))],
    sponsored: ["d1"],
  }));
  assert.deepEqual(ranked.map((r) => [r.name, r.by.length, r.paid, r.product.id, r.book]), [["Momentous Creatine", 3, 0, "c1", false], ["Breath", 2, 0, "a1", true], ["Awareness", 2, 0, "b2", true], ["AG1", 2, 1, "d2", false]]);
});

test("how many, and how many of them sponsored", () => {
  assert.equal(countText(9, 6), "9 creators, 6 sponsored");
  assert.equal(countText(3, 0), "3 creators");
  assert.equal(countText(2, 2), "2 creators, all sponsored");
});
