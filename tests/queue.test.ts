import assert from "node:assert/strict";
import { test } from "node:test";
import type { QueuedCandidate } from "../src/lib/seed/data";
import { inBulk, isKind, productsIn, suggestedList, toCheck } from "../src/lib/seed/queue";

const lists = [{ id: "a", profileId: "p", name: "Gadgets" }, { id: "b", profileId: "p", name: "Books" }];
const one = (c: Partial<QueuedCandidate>): QueuedCandidate => ({
  id: "1", profileId: "p", username: "u", creator: "U", name: "Thing", category: "Books", speaker: "creator", quote: "q", sameAs: "thing", source: { title: "s" }, ...c,
});

test("a candidate goes to the list named like its category, whatever the case, else to the first", () => {
  assert.equal(suggestedList(one({ category: "books" }), lists), "b");
  assert.equal(suggestedList(one({ category: "Cars" }), lists), "a");
  assert.equal(suggestedList(one({}), []), undefined);
});

test("what needs a look: a noted doubt, a low confidence, no list; a sponsor or a stake alone does not", () => {
  assert.equal(toCheck(one({ doubt: "Model is a guess." }), lists), "Model is a guess.");
  assert.match(toCheck(one({ confidence: 0.55 }), lists)!, /not sure/);
  assert.equal(toCheck(one({ confidence: 0.6 }), lists), undefined);
  assert.match(toCheck(one({ category: "Cars" }), lists)!, /Cars/);
  assert.equal(toCheck(one({ speaker: "sponsor_read", tie: "Invested." }), lists), undefined);
});

test("approving in bulk leaves what needs a look, unless that is what is being looked at", () => {
  const all = [one({ id: "1" }), one({ id: "2", doubt: "Hm." }), one({ id: "3", speaker: "sponsor_read" })];
  assert.deepEqual(inBulk(all, "all", lists).map((c) => c.id), ["1", "3"]);
  const checking = all.filter((c) => isKind(c, "check", lists));
  assert.deepEqual(inBulk(checking, "check", lists).map((c) => c.id), ["2"]);
});

test("mentions of one product count as one", () => {
  assert.equal(productsIn([{ sameAs: "x" }, { sameAs: "x" }, { sameAs: "y" }]), 2);
});
