import assert from "node:assert/strict";
import { test } from "node:test";
import { dealChange, dealFields, typedAddress, type DealFields, type StoredDeal } from "@/lib/creator/deal-form";
import { dealNote } from "@/lib/me/deal-note";

const now = new Date("2027-01-10T09:00:00Z");
const found: StoredDeal = { code: null, link: "https://www.eightsleep.com/you?utm=x", benefit_text: "$350 off", last_seen_at: "2026-12-21T00:00:00Z", ends_on: null, limited: false };
const typed: StoredDeal = { code: "VINCE10", link: null, benefit_text: "10% off", last_seen_at: null, ends_on: null, limited: false };
const with_ = (row: StoredDeal | null, more: Partial<DealFields> = {}) => ({ ...dealFields(row), ...more });
const written = (...args: Parameters<typeof dealChange>) => { const c = dealChange(...args); assert.ok("values" in c, JSON.stringify(c)); return c.values; };

test("a product saved for another reason leaves its deal alone, also one that is only an address", () => {
  assert.equal(dealFields(found).code, "eightsleep.com/you");
  for (const row of [found, typed, { ...found, benefit_text: null }, { ...typed, ends_on: "2026-12-01" }, null]) assert.deepEqual(dealChange(row, with_(row), now), { keep: true });
});

test("a found deal saved on its own screen is still on: seen now, and checked further", () => {
  const v = written(found, with_(found), now, true);
  assert.equal(v.last_seen_at, now.toISOString());
  assert.ok(!("link" in v) && !("code" in v), "the address keeps what was behind it");
  assert.equal(written({ ...found, limited: true }, with_({ ...found, limited: true }), now, true).limited, true);
  assert.deepEqual(dealChange(typed, with_(typed), now, true), { keep: true });
});

test("other terms are still the same deal; another code or address is the creator's own", () => {
  const terms = written(found, with_(found, { benefit: "$400 off" }), now);
  assert.equal(terms.benefit_text, "$400 off");
  assert.equal(terms.last_seen_at, now.toISOString());
  const code = written(found, with_(found, { code: "YOU" }), now);
  assert.deepEqual([code.code, code.last_seen_at, "link" in code], ["YOU", null, false]);
  const address = written(typed, with_(typed, { code: "shop.com/you", ends: "2027-01-31" }), now);
  assert.deepEqual([address.code, address.link, address.ends_on, address.last_seen_at], [null, "https://shop.com/you", "2027-01-31", null]);
});

test("a last day is a day to come; an address needs its terms; an empty code removes the deal", () => {
  const ends = (day: string) => dealChange(null, { code: "A", benefit: "", ends: day }, now);
  assert.ok("fields" in ends("2027-01-08") && "fields" in ends("soon") && "fields" in ends("2027-13-01"));
  assert.equal(written(null, { code: "A", benefit: "", ends: "2027-01-10" }, now).ends_on, "2027-01-10");
  assert.ok("fields" in dealChange({ ...found, ends_on: "2026-12-30" }, with_({ ...found, ends_on: "2026-12-30" }), now, true));
  assert.ok("fields" in dealChange(null, { code: "shop.com/you", benefit: "", ends: "" }, now));
  assert.ok("fields" in dealChange(found, with_(found, { benefit: "" }), now));
  assert.deepEqual(dealChange(found, with_(found, { code: "" }), now), { remove: true });
  assert.deepEqual(dealChange(null, { code: "", benefit: "10% off", ends: "" }, now), { keep: true });
});

test("what is an address and what a code", () => {
  for (const a of ["shop.com/you", "https://www.shop.co.uk", "you.shop.com?x=1"]) assert.ok(typedAddress(a), a);
  for (const c of ["VINCE10", "SAVE.10", "20%OFF", "a b.com", "javascript:alert(1)", "you@shop.com"]) assert.equal(typedAddress(c), undefined, c);
});

test("a creator is told why a deal is off their page, or what to look at", () => {
  const base = { status: "active", last_seen_at: "2026-12-21T00:00:00Z", ends_on: null, limited: false, link_gone_at: null, check_result: null };
  const says = (more: object) => dealNote({ ...base, ...more }, now);
  assert.deepEqual(says({}), { text: "Last mentioned 21 Dec 2026" });
  assert.equal(says({ last_seen_at: null }), undefined);
  assert.equal(says({ last_seen_at: null, ends_on: "2027-01-31" })?.text, "Ends 31 Jan 2027");
  assert.match(says({ last_seen_at: null, ends_on: "2027-01-01", status: "expired" })!.text, /^Ended 1 Jan 2027/);
  assert.equal(says({ link_gone_at: "2027-01-04T02:00:00Z" })?.state, "off");
  assert.equal(says({ last_seen_at: "2025-06-01T00:00:00Z" })?.state, "off");
  assert.equal(says({ last_seen_at: "2026-05-01T00:00:00Z" })?.state, "look");
  assert.equal(says({ check_result: { link: "gone", gone_since: "2027-01-04T02:00:00Z" } })?.state, "look");
  assert.equal(says({ last_seen_at: "2027-01-05T00:00:00Z", check_result: { link: "gone", gone_since: "2027-01-04T02:00:00Z" } })?.state, undefined);
  const changed = { check_result: { changed: { date: "2027-01-04T00:00:00Z", line: "Now 40% off", url: "https://show.example.com" } } };
  assert.deepEqual(says(changed), { state: "look", text: "On 4 Jan 2027 you said: “Now 40% off”", href: "https://show.example.com" });
  assert.equal(says({ ...changed, last_seen_at: "2025-06-01T00:00:00Z" })?.state, "off");
});
