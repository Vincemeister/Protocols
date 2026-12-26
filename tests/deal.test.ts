import assert from "node:assert/strict";
import { test } from "node:test";
import { dealOf } from "@/lib/data/deal";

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
