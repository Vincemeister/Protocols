// The newsletter reader: an exported file in, issues and whole sections out.
// The words here are invented; the shape is the export's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readNewsletter } from "../src/lib/seed/newsletter.ts";

const FILE = `# Friday Five, 2026

## Saturday, 10 January 2026, 9:05 AM WITA — 5-Bullet Friday — A rib and a book

Hi all,

Here is the week's list.

----------
Tool I'm using
----------

The Mudtools Sherrill rib (https://example.com/rib). I have thrown with the same
red rib for nine years.

It comes in six stiffnesses (https://example.com/a_(b)), colour-coded.

----------
Quote I'm pondering
----------

"Slow is smooth."

## Friday, 16 January 2026, 11:40 PM WITA — 5-Bullet Friday — Kilns — and a kettle

----------
Gadget I'm enjoying
----------
The Stagg kettle. It pours as slowly as I want it to.

----------
An empty one
----------

## Not a dated heading — 5-Bullet Friday — Oops

----------
Tool I'm using
----------

Something.

## Sunday, 18 January 2026, 8:00 AM WITA — The Slow Lane — No rules here

Just a letter, with no sections.
`;

test("an issue is filed by its local date and stamped in UTC", () => {
  const { issues } = readNewsletter(FILE);
  assert.deepEqual(issues.map((i) => [i.externalId, i.published, i.name, i.title]), [
    ["5bf-2026-01-10", "2026-01-10T01:05:00.000Z", "5-Bullet Friday", "A rib and a book"],
    // 11:40 at night in Bali is the afternoon of the same day in UTC; a dash in the title stays in the title.
    ["5bf-2026-01-16", "2026-01-16T15:40:00.000Z", "5-Bullet Friday", "Kilns — and a kettle"],
  ]);
});

test("a section is kept whole: every paragraph, on one line each, with its links where he put them", () => {
  const [first, second] = readNewsletter(FILE).issues;
  assert.deepEqual(first.sections, [
    { heading: "Tool I'm using", body: "The Mudtools Sherrill rib (https://example.com/rib). I have thrown with the same red rib for nine years.\n\nIt comes in six stiffnesses (https://example.com/a_(b)), colour-coded.", product: true },
    { heading: "Quote I'm pondering", body: "\"Slow is smooth.\"", product: false },
  ]);
  // The greeting before the first section is not a section, and a heading with nothing under it is dropped.
  assert.deepEqual(second.sections.map((s) => s.heading), ["Gadget I'm enjoying"]);
});

test("what cannot be read is named, not guessed", () => {
  const { skipped } = readNewsletter(FILE);
  assert.equal(skipped.length, 2);
  assert.match(skipped[0], /Not a dated heading.*date could not be read/);
  assert.match(skipped[1], /The Slow Lane.*no sections found/);
});

test("Windows line endings and a file with no issues", () => {
  assert.equal(readNewsletter(FILE.replace(/\n/g, "\r\n")).issues.length, 2);
  assert.deepEqual(readNewsletter("Just some notes.\n"), { issues: [], skipped: [] });
});

test("another newsletter is filed under its own name", () => {
  const { issues } = readNewsletter("## Monday, 02 February 2026, 7:15 AM UTC — The Slow Lane — One\n\n-----\nBook I'm reading\n-----\n\nA book.\n");
  assert.equal(issues[0].externalId, "the-slow-lane-2026-02-02");
  assert.equal(issues[0].published, "2026-02-02T07:15:00.000Z");
  assert.equal(issues[0].sections[0].product, true);
});
