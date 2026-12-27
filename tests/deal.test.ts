import assert from "node:assert/strict";
import { test } from "node:test";
import { dealOf, dealState } from "@/lib/data/deal";

const row = { code: null, link: null, benefit_text: null };

test("a code is a deal, with or without terms, and wins over a link", () => {
  assert.deepEqual(dealOf({ ...row, code: "VINCE10" }), { code: "VINCE10" });
  assert.deepEqual(dealOf({ code: "HUBERMAN", link: "https://www.roka.com/huberman", benefit_text: "20% off" }), { code: "HUBERMAN" });
});

test("a link with terms is a deal, shown as the address one would say", () => {
  const deal = (link: string) => dealOf({ ...row, link, benefit_text: "Up to $200 off" })?.link;
  assert.deepEqual(deal("https://www.eightsleep.com/huberman"), { href: "https://www.eightsleep.com/huberman", address: "eightsleep.com/huberman" });
  assert.equal(deal("https://brilliant.org/DeepDive/")?.address, "brilliant.org/DeepDive");
  assert.equal(deal("https://a.com/x?utm_source=y")?.address, "a.com/x");
  assert.equal(deal("https://a.com/x?utm_source=y")?.href, "https://a.com/x?utm_source=y");
  assert.equal(deal("https://jaspr.co/")?.address, "jaspr.co");
});

test("a link without terms names no deal, nor does anything that is not a web address", () => {
  assert.equal(dealOf({ ...row, link: "https://plaud.ai/lex" }), undefined);
  assert.equal(dealOf({ ...row, benefit_text: "10% off" }), undefined);
  assert.equal(dealOf({ ...row, link: "javascript:alert(1)", benefit_text: "10% off" }), undefined);
  assert.equal(dealOf({ ...row, link: "eightsleep.com/tim", benefit_text: "10% off" }), undefined);
});

test("a deal ages by itself: ongoing for half a year, a limited one for six weeks, one with a last day until it is over", () => {
  const now = new Date("2026-12-27T06:00:00Z");
  const found = (last_seen_at: string, more = {}) => dealState({ status: "expired", last_seen_at, ...more }, now); // the stored status is not asked
  assert.equal(found("2026-08-17T00:00:00Z"), "active");
  assert.equal(found("2026-03-10T00:00:00Z"), "stale");
  assert.equal(found("2025-12-25T00:00:00Z"), undefined);
  assert.equal(found("2026-12-14T00:00:00Z", { limited: true }), "active");
  assert.equal(found("2026-11-03T00:00:00Z", { limited: true }), undefined);
  assert.equal(found("2026-11-20T00:00:00Z", { ends_on: "2026-11-30" }), undefined);
  assert.equal(found("2026-12-19T00:00:00Z", { ends_on: "2026-12-26" }), "active"); // still the 26th in Hawaii
  assert.equal(found("2026-12-19T00:00:00Z", { ends_on: "2027-01-06" }), "active");
});

test("a retired deal stays away, and one its creator typed in stays", () => {
  const now = new Date("2030-01-01T00:00:00Z");
  assert.equal(dealState({ status: "retired", last_seen_at: "2029-12-30T00:00:00Z" }, now), undefined);
  assert.equal(dealState({ status: "active", last_seen_at: null }, now), "active");
  assert.equal(dealState({ status: "expired" }, now), undefined);
});
