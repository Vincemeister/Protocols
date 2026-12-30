import assert from "node:assert/strict";
import test from "node:test";
import { readIntent, readWhy, writeIntent } from "@/lib/auth/intent";
import { nextForNewcomer, safeNext, signInHref } from "@/lib/auth/next";
import { stepsBack } from "@/lib/nav/back";

const from = (...paths: (string | null)[]) => stepsBack(paths, paths.length - 1);

test("Back returns to the page one came from", () => {
  assert.equal(from("/", "/tim.ferriss/books/awareness"), 1);
  assert.equal(from("/search", "/tim.ferriss"), 1);
});

test("Back has nowhere to go on a page opened directly", () => {
  assert.equal(from("/tim.ferriss/books"), null);
  assert.equal(from(null, "/tim.ferriss/books"), null);
});

test("Back skips forms and sign-in, and the page itself", () => {
  // Own list, edited, and back on it: Back leads to where the list was opened from.
  assert.equal(from("/me", "/me/books", "/lists/1/edit", "/me/books"), 3);
  assert.equal(from("/tim.ferriss", "/sign-in", "/tim.ferriss/books"), 2);
  assert.equal(from("/create", "/me/products"), null);
});

test("Back leaves a screen with tabs instead of stepping through them", () => {
  assert.equal(from("/search", "/most-recommended", "/most-recommended/books"), 2);
  assert.equal(from("/me", "/me/products", "/me/books"), 1); // a profile's tabs are pages to return to
});

test("a creator whose name starts like one of our screens is not taken for it", () => {
  assert.equal(from("/listsofvince", "/listsofvince/books"), 1);
});

test("sign-in only ever returns to this site", () => {
  assert.equal(safeNext("/tim.ferriss/books?x=1"), "/tim.ferriss/books?x=1");
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/\t/evil.example", "/.//evil.example", "javascript:alert(1)", "", null, "/sign-in", "/auth/callback?code=1"]) {
    assert.equal(safeNext(bad), null, String(bad));
  }
  assert.equal(signInHref("/saved"), "/sign-in?next=%2Fsaved");
  assert.equal(signInHref("//evil.example"), "/sign-in");
  assert.equal(signInHref(), "/sign-in");
});

test("a newcomer goes back to a creator's page, not to their own empty screens", () => {
  assert.equal(nextForNewcomer("/tim.ferriss"), "/tim.ferriss");
  for (const own of ["/saved", "/create?list=1", "/welcome", "/"]) assert.equal(nextForNewcomer(own), null, own);
});

test("a follow or save that waits for sign-in is read back whole, and nothing else is", () => {
  const id = "3f0c1d2e-1111-4222-8333-444455556666";
  assert.deepEqual(readIntent(writeIntent({ kind: "follow", id })), { kind: "follow", id });
  for (const bad of ["", null, "follow:", `delete:${id}`, `follow:${id};x`, "follow:../../etc"]) assert.equal(readIntent(bad), null, String(bad));
  assert.equal(signInHref("/tim.ferriss", "follow"), "/sign-in?next=%2Ftim.ferriss&why=follow");
  assert.equal(signInHref("/", "save"), "/sign-in?why=save");
  assert.equal(readWhy("anything"), undefined);
});
