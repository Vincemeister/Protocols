// When a product counts as recommended: a creator's own review by its publication here, a quoted one by its source.
import assert from "node:assert/strict";
import { test } from "node:test";
import { datedAt, fromSource, inListOrder, listEditedAt, touchedAt, wasEdited } from "../src/lib/data/dated.ts";

test("a curated review is dated by its source, and is never called edited", () => {
  const quoted = { published_at: "2026-12-05T03:30:00Z", updated_at: "2026-12-13T07:00:00Z", is_verbatim: true, source_published_at: "2026-11-20T22:12:00Z" };
  assert.equal(fromSource(quoted), true);
  assert.equal(datedAt(quoted), "2026-11-20T22:12:00Z");
  assert.equal(wasEdited(quoted), false);
});

test("a creator's own review keeps its own date, and says so when it was changed later", () => {
  const own = { published_at: "2026-11-27T09:00:00Z", updated_at: "2026-11-27T09:05:00Z", is_verbatim: false, source_published_at: null };
  assert.equal(fromSource(own), false);
  assert.equal(datedAt(own), "2026-11-27T09:00:00Z");
  assert.equal(wasEdited(own), false);
  assert.equal(wasEdited({ ...own, updated_at: "2026-12-02T09:00:00Z" }), true);
  // A quoted review whose source has no date falls back to when it was published here.
  assert.equal(datedAt({ ...own, is_verbatim: true }), "2026-11-27T09:00:00Z");
});

test("ordering by that date puts an older issue below a newer one, whenever each was approved", () => {
  const rows = [
    { name: "from January", published_at: "2026-12-06T00:00:00Z", updated_at: "2026-12-06T00:00:00Z", is_verbatim: true, source_published_at: "2026-01-10T01:00:00Z" },
    { name: "from November", published_at: "2026-12-05T00:00:00Z", updated_at: "2026-12-05T00:00:00Z", is_verbatim: true, source_published_at: "2026-11-21T01:00:00Z" },
  ];
  assert.deepEqual(rows.sort((a, b) => datedAt(b).localeCompare(datedAt(a))).map((r) => r.name), ["from November", "from January"]);
});

test("a curated page's list shows the latest recommendation first; a creator's own list keeps their order", () => {
  const row = (name: string, position: number, source: string | null, published_at: string | null = "2026-12-24T00:00:00Z") =>
    ({ name, position, review: { published_at, updated_at: "2026-12-24T00:00:00Z", is_verbatim: true, source_published_at: source } });
  const rows = [row("old", 0, "2021-03-01T00:00:00Z"), row("same day, second", 3, "2026-05-01T00:00:00Z"), row("new", 2, "2026-11-20T00:00:00Z"), row("same day, first", 1, "2026-05-01T00:00:00Z"), row("no date", 4, null, null)];
  const names = (status?: string) => inListOrder(rows, { curation_status: status }, (r) => r.review).map((r) => r.name);
  assert.deepEqual(names("curated"), ["new", "same day, first", "same day, second", "old", "no date"]);
  assert.deepEqual(names("claimed"), ["old", "same day, first", "new", "same day, second", "no date"]);
  assert.deepEqual(names(), names("claimed"));
});

test("a list was last edited when its words, a product or a review last changed, not when a source came out", () => {
  const list = { updated_at: "2026-12-24T05:00:00.5+00:00" };
  const review = (published_at: string, updated_at = published_at) => ({ touchedAt: touchedAt({ published_at, updated_at, is_verbatim: true, source_published_at: "2024-10-11T00:00:00Z" }) });
  assert.equal(listEditedAt(list, []), list.updated_at);
  assert.equal(listEditedAt(list, [review("2026-12-20T00:00:00Z")]), list.updated_at);
  assert.equal(listEditedAt(list, [review("2026-12-26T00:00:00Z"), review("2026-12-25T00:00:00Z")]), "2026-12-26T00:00:00Z");
  assert.equal(listEditedAt(list, [review("2026-12-20T00:00:00Z", "2026-12-27T00:00:00Z")]), "2026-12-27T00:00:00Z");
  // The same second, written with and without its fraction.
  assert.equal(listEditedAt(list, [review("2026-12-24T05:00:00+00:00")]), list.updated_at);
});
