// Links in a review: read as written, shown by their site, never changed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewParts, withoutLinks } from "../src/lib/review-text.ts";

test("an address in brackets after its words is a link, and the address is left exactly as written", () => {
  const url = "https://www.amazon.com/dp/0062301233?tag=someone-20";
  assert.deepEqual(reviewParts(`I reread this book (${url}) every January.`), [
    { text: "I reread this book" },
    { url, label: "amazon.com", bracketed: true },
    { text: " every January." },
  ]);
});

test("an address on its own is a link too, and the sentence keeps its full stop", () => {
  assert.deepEqual(reviewParts("More at https://example.com/kettle."), [
    { text: "More at " },
    { url: "https://example.com/kettle", label: "example.com", bracketed: false },
    { text: "." },
  ]);
});

test("brackets inside an address belong to it; ordinary brackets are ordinary text", () => {
  assert.deepEqual(reviewParts("The rib (https://example.com/wiki/Rib_(tool)) and the kiln (the small one)."), [
    { text: "The rib" },
    { url: "https://example.com/wiki/Rib_(tool)", label: "example.com", bracketed: true },
    { text: " and the kiln (the small one)." },
  ]);
  assert.deepEqual(reviewParts("No links here."), [{ text: "No links here." }]);
});

test("only web addresses are links", () => {
  assert.deepEqual(reviewParts("Run javascript:alert(1) or mailto:someone@example.com? No."), [{ text: "Run javascript:alert(1) or mailto:someone@example.com? No." }]);
});

test("without links: a card shows the words, and paragraphs stay apart", () => {
  assert.equal(withoutLinks("The rib (https://example.com/rib). I use it daily.\n\nMore at https://example.com/kettle."), "The rib. I use it daily.\n\nMore at example.com.");
});
