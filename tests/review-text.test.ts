// Links in a review: read as written, shown by their site, never changed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewParts, withoutEmphasis, withoutLeadingName, withoutLinks } from "../src/lib/review-text.ts";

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

test("an opening that only repeats the product's name is not shown", () => {
  const cases: [string, string, string | undefined, string][] = [
    // review, product name, brand, what is shown
    ["Hario Scale. I weigh every dose on it.", "Hario Scale", "Hario", "I weigh every dose on it."],
    ["Hario Scale (https://example.com/scale?tag=mira-20). I weigh every dose on it.", "Hario Scale", "Hario", "I weigh every dose on it."],
    ["Kinto Travel Tumbler. It has not leaked once.", "Travel Tumbler", "Kinto", "It has not leaked once."],
    ["Kinto’s Travel Tumbler. It has not leaked once.", "Travel Tumbler", "Kinto", "It has not leaked once."],
    ["Mudtools – Sherrill Rib. Nine years with the same one.", "Sherrill Rib", "Mudtools", "Nine years with the same one."],
    ["The Unknown Craftsman by Soetsu Yanagi. I reread the first essay every January.", "The Unknown Craftsman", "Soetsu Yanagi", "I reread the first essay every January."],
    ["The Unknown Craftsman: A Japanese Insight into Beauty by Soetsu Yanagi. Short.", "The Unknown Craftsman", "Soetsu Yanagi", "Short."],
    ["Wall Mount for the Kiln Timer.\n\nIt keeps the bench clear.", "Wall Mount for the Kiln Timer", undefined, "It keeps the bench clear."],
    ["Lav Microphone. It plugs straight in.", "Lav Microphone (USB-C)", "Rode", "It plugs straight in."],
  ];
  for (const [review, name, brand, shown] of cases) assert.equal(withoutLeadingName(review, name, brand), shown, review);
});

test("a real first sentence stays, even when it names the product", () => {
  const stays: [string, string, string | undefined][] = [
    ["The Hario scale from my studio has become the one tool I use for practically everything. It is exact.", "Hario Scale", "Hario"],
    ["I weigh every dose on the Hario Scale. It is exact.", "Hario Scale", "Hario"],
    // capitalised, but not this product
    ["New York City. I bought it there.", "Hario Scale", "Hario"],
    // nothing would be left
    ["Hario Scale.", "Hario Scale", "Hario"],
    ["No full stop here", "Hario Scale", "Hario"],
  ];
  for (const [review, name, brand] of stays) assert.equal(withoutLeadingName(review, name, brand), review, review);
});

test("the creator's bold and italics are read from asterisks around words; a lone asterisk stays", () => {
  assert.deepEqual(reviewParts("**Kinto Travel Tumbler** (https://example.com/t). I carry it *everywhere*, see ***The Slow Lane***."), [
    { text: "Kinto Travel Tumbler", bold: true, italic: undefined },
    { url: "https://example.com/t", label: "example.com", bracketed: true },
    { text: ". I carry it " },
    { text: "everywhere", bold: undefined, italic: true },
    { text: ", see " },
    { text: "The Slow Lane", bold: true, italic: true },
    { text: "." },
  ]);
  // A footnote's asterisk, and asterisks with spaces inside them, are not emphasis.
  assert.deepEqual(reviewParts("Individual results may vary.*"), [{ text: "Individual results may vary.*" }]);
  assert.deepEqual(reviewParts("2 * 3 * 4"), [{ text: "2 * 3 * 4" }]);
  assert.equal(withoutEmphasis("**Bold**, *italic* and plain.*"), "Bold, italic and plain.*");
});

test("cards show the words alone, and a bold opening label is still recognised as the product's name", () => {
  const review = "**Kinto Travel Tumbler** (https://example.com/t). It has *not* leaked once.";
  assert.equal(withoutLinks(review), "Kinto Travel Tumbler. It has not leaked once.");
  assert.equal(withoutLeadingName(review, "Travel Tumbler", "Kinto"), "It has *not* leaked once.");
  assert.equal(withoutLeadingName("**Kinto Travel Tumbler.** It has not leaked once.", "Travel Tumbler", "Kinto"), "It has not leaked once.");
});

test("an author's initial does not end the label a review opens with", () => {
  assert.equal(
    withoutLeadingName("**A Wizard of Earthsea by Ursula K. Le Guin.** First and foremost, huge thanks.", "A Wizard of Earthsea", "Ursula K. Le Guin"),
    "First and foremost, huge thanks.",
  );
});

test("where the source says which words are the link, those words are it", () => {
  assert.deepEqual(reviewParts("Take [Mix (large)](https://a.com/x?ref=me) daily [1]."), [
    { text: "Take " }, { url: "https://a.com/x?ref=me", label: "Mix (large)", bracketed: false }, { text: " daily [1]." },
  ]);
  assert.equal(withoutLinks("Take [Mix](https://a.com/x) daily."), "Take Mix daily.");
});
