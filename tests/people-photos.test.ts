import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { PEOPLE_PHOTOS, creditOf } from "@/lib/people-photos";

const folder = new URL("../public/people/", import.meta.url);

test("no licensed photo without its credit, and no credit without its photo", () => {
  assert.deepEqual(readdirSync(folder).map((f) => `/people/${f}`).sort(), Object.keys(PEOPLE_PHOTOS).sort());
  for (const [address, credit] of Object.entries(PEOPLE_PHOTOS)) {
    assert.ok(existsSync(new URL(address.replace("/people/", ""), folder)));
    assert.ok(credit.author && credit.licence);
    for (const url of [credit.source, credit.licenceUrl]) assert.equal(new URL(url).protocol, "https:");
  }
});

test("a creator's own photo carries no credit", () => {
  assert.equal(creditOf(undefined), undefined);
  assert.equal(creditOf("https://x.supabase.co/storage/v1/object/public/images/a/b.jpg"), undefined);
  assert.equal(creditOf("/people/tim-ferriss.jpg")?.author, "Todd White");
});
