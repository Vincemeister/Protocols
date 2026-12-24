import assert from "node:assert/strict";
import { test } from "node:test";
import { indexShared, namesOf, othersOf, rankShared } from "../src/lib/data/shared.ts";

const p = (id: string, creator: string, name = "Pod", image?: string) => ({ id, name, image, creator: { id: creator } });
const link = (id: string, item: string, book = false) => ({ id, item, book });

test("others: each other creator once, own words before a sponsor's read, sponsors apart", () => {
  const products = [p("1", "ann"), p("2", "ben"), p("3", "ben"), p("4", "cat"), p("5", "dan")];
  const ix = indexShared(products, { products: ["1", "2", "3", "4"].map((id) => link(id, "pod")), sponsored: ["2", "4"] });
  const others = othersOf(products[0], ix);
  assert.deepEqual([others.recommended.map((x) => x.id), others.sponsored.map((x) => x.id)], [["3"], ["4"]]);
  assert.deepEqual(othersOf(products[4], ix), { recommended: [], sponsored: [] });
});

test("ranking: two of their own accord at least, most first, newest breaks a tie", () => {
  const products = [
    p("a1", "ann", "Breath"), p("b1", "ann", "Awareness: The Masters"), p("b2", "ben", "Awareness", "/b.jpg"), p("a2", "ben", "Breath"),
    p("c1", "ann", "Creatine"), p("c2", "ben", "Momentous Creatine"), p("c3", "cat", "Creatine"), p("d1", "ann", "AG1"), p("d2", "ben", "AG1"),
  ];
  const ranked = rankShared(products, indexShared(products, {
    products: [...["a1", "a2"].map((i) => link(i, "a", true)), ...["b1", "b2"].map((i) => link(i, "b", true)), ...["c1", "c2", "c3"].map((i) => link(i, "c")), ...["d1", "d2"].map((i) => link(i, "d"))],
    sponsored: ["d2"],
  }));
  assert.deepEqual(ranked.map((r) => [r.name, r.by.length, r.product.id, r.book]), [["Momentous Creatine", 3, "c1", false], ["Breath", 2, "a1", true], ["Awareness", 2, "b2", true]]);
});

test("names", () => {
  assert.equal(namesOf(["A"]), "A");
  assert.equal(namesOf(["A", "B"]), "A and B");
  assert.equal(namesOf(["A", "B", "C"]), "A, B and C");
  assert.equal(namesOf(["A", "B", "C", "D"]), "A, B and 2 others");
});
