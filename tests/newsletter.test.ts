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
    // What stands before the first bullet is kept under our own label (it is often the week's sponsor).
    { heading: "Introduction", body: "Hi all,\n\nHere is the week's list.", product: false },
    { heading: "Tool I'm using", body: "The Mudtools Sherrill rib (https://example.com/rib). I have thrown with the same red rib for nine years.\n\nIt comes in six stiffnesses (https://example.com/a_(b)), colour-coded.", product: true },
    { heading: "Quote I'm pondering", body: "\"Slow is smooth.\"", product: false },
  ]);
  // A heading with nothing under it is dropped.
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

// The shapes below are the real export's, found on 6 Dec 2026 when the reader first met Vini's files.

test("the sign-off is left out, and what follows it is its own section, never part of the last bullet", () => {
  const { issues } = readNewsletter(`## Saturday, 07 March 2026, 9:00 AM WITA — 5-Bullet Friday — A scale

- **Source:** personal Gmail (someone@example.com)
- **From:** Mira Santoso <mira@example.com>

5-Bullet Friday

Hi all! This edition is brought to you by Kilnworks (https://example.com/kilnworks).

----------
Gadget I'm enjoying
----------

The Hario scale (https://example.com/scale). I weigh every dose on it.

You can pair it with the timer.

And, as always, please tell me which bullet you liked.

Have a wonderful weekend, all.

Much love to you and yours,

Mira

---- P.S. ----

Kilnworks has a deal this week (https://example.com/deal).

-----------------------------------------------------------------
P.P.S. One more thing: the studio sale ends Sunday.

---
`);
  assert.deepEqual(issues[0].sections, [
    { heading: "Introduction", body: "5-Bullet Friday\n\nHi all! This edition is brought to you by Kilnworks (https://example.com/kilnworks).", product: false },
    { heading: "Gadget I'm enjoying", body: "The Hario scale (https://example.com/scale). I weigh every dose on it.\n\nYou can pair it with the timer.", product: true },
    { heading: "P.S.", body: "Kilnworks has a deal this week (https://example.com/deal).\n\nP.P.S. One more thing: the studio sale ends Sunday.", product: false },
  ]);
  // The export's own lines about the email, the subscriber's address among them, are in no section.
  assert.ok(!JSON.stringify(issues[0].sections).includes("someone@example.com"));
});

test("the older layout: a bullet opens with a short line ending in a dash", () => {
  const { issues, skipped } = readNewsletter(`## Friday, 03 April 2020, 10:36 PM WITA — 5-Bullet Friday — April 3, 2020

- **From:** Mira Santoso <mira@example.com>

Hi All!

Here is your weekly dose.

Book I’m revisiting —
The Unknown Craftsman (https://example.com/book). I reread the
first essay every January, and in
2020 —
of all years, it helped.

It is short.

Quote I’m pondering —
“Slow is smooth.”

Have a wonderful weekend, all.

Mira

P.S. The kiln sale is on (https://example.com/sale).
`);
  assert.deepEqual(skipped, []);
  assert.deepEqual(issues[0].sections, [
    { heading: "Introduction", body: "Hi All!\n\nHere is your weekly dose.", product: false },
    // A wrapped line that happens to end in a dash is not a heading: only the first line after a blank one can be.
    { heading: "Book I’m revisiting", body: "The Unknown Craftsman (https://example.com/book). I reread the first essay every January, and in 2020 — of all years, it helped.\n\nIt is short.", product: true },
    { heading: "Quote I’m pondering", body: "“Slow is smooth.”", product: false },
    { heading: "P.S.", body: "P.S. The kiln sale is on (https://example.com/sale).", product: false },
  ]);
});

test("a special edition is filed with the rest, and two issues on one day stay two", () => {
  const issue = (stamp: string, name: string) => `## ${stamp} — ${name} — x\n\n-----\nBook I'm reading\n-----\n\nA book.\n\n`;
  const { issues } = readNewsletter(
    issue("Saturday, 03 January 2026, 9:00 AM WITA", "5-Bullet Friday") +
    issue("Saturday, 10 January 2026, 9:00 AM WITA", "5-Bullet Friday") +
    issue("Saturday, 17 January 2026, 9:00 AM WITA", "12-Bullet Friday") +
    issue("Saturday, 17 January 2026, 11:00 AM WITA", "“5-Bullet Friday” bonus"),
  );
  assert.deepEqual(issues.map((i) => i.externalId), ["5bf-2026-01-03", "5bf-2026-01-10", "5bf-2026-01-17", "5bf-2026-01-17-2"]);
  // The source keeps the issue's own name.
  assert.equal(issues[2].name, "12-Bullet Friday");
});

test("an export made from the emails' own formatting: emphasis stays in a section, and does not hide the sign-off", () => {
  const { issues, skipped } = readNewsletter(`## Saturday, 12 December 2026, 9:05 AM WITA — 5-Bullet Friday — A tumbler

- **From:** Mira Santoso <mira@example.com>

Hi all,

-----
Tumbler I'm using
-----

**Kinto Travel Tumbler** (https://example.com/tumbler). It has not leaked once, and I carry it *everywhere*.

***And, as always, please give me feedback.***

**Have a wonderful weekend, all.**

*Mira*

**P.S.** The kiln sale is on (https://example.com/sale).
`);
  assert.deepEqual(skipped, []);
  assert.deepEqual(issues[0].sections, [
    { heading: "Introduction", body: "Hi all,", product: false },
    { heading: "Tumbler I'm using", body: "**Kinto Travel Tumbler** (https://example.com/tumbler). It has not leaked once, and I carry it *everywhere*.", product: true },
    { heading: "P.S.", body: "**P.S.** The kiln sale is on (https://example.com/sale).", product: false },
  ]);
});
