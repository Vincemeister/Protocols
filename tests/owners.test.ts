import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ownersOfBrand, ownersOfProducts } from "@/lib/data/owners";

interface Row { id: string; owner_id: string; item_id: string | null; brand_id: string | null }

/** Just enough of a database client: one table, `in` and `eq`, and a note of every question. */
function fake(rows: Row[], error: unknown = null) {
  const asked: { column: string; values: string[] }[] = [];
  const answer = (column: keyof Row, values: string[]) => {
    asked.push({ column, values });
    return Promise.resolve({ data: error ? null : rows.filter((r) => values.includes(r[column] ?? "")), error });
  };
  const from = () => ({ select: () => ({ in: answer, eq: (column: keyof Row, value: string) => answer(column, [value]) }) });
  return { db: { from } as unknown as SupabaseClient, asked };
}

const rows: Row[] = [
  { id: "1", owner_id: "tim", item_id: "ag1", brand_id: "b" },
  { id: "2", owner_id: "andrew", item_id: "ag1", brand_id: "b" },
  { id: "3", owner_id: "tim", item_id: null, brand_id: null },
  { id: "4", owner_id: "kevin", item_id: "pod", brand_id: null },
];

test("a product refreshes its creator and whoever has the same product, nobody else", async () => {
  assert.deepEqual(await ownersOfProducts(fake(rows).db, ["1"]), ["tim", "andrew"]);
  assert.deepEqual(await ownersOfProducts(fake(rows).db, ["3"]), ["tim"]);
  assert.deepEqual(await ownersOfProducts(fake(rows).db, ["hidden"]), [], "a hidden creator's product has no public page");
  assert.deepEqual(await ownersOfProducts(fake(rows).db, []), []);
});

test("a long run is asked about a hundred products at a time", async () => {
  const { db, asked } = fake(rows);
  await ownersOfProducts(db, Array.from({ length: 250 }, (_, i) => `p${i}`));
  assert.deepEqual(asked.map((a) => a.values.length), [100, 100, 50]);
});

test("a brand's logo refreshes everyone who shows it", async () => {
  assert.deepEqual(await ownersOfBrand(fake(rows).db, "b"), ["tim", "andrew"]);
});

test("when it cannot be asked the answer is null, which refreshes everything", async () => {
  assert.equal(await ownersOfProducts(fake(rows, { message: "down" }).db, ["1"]), null);
  assert.equal(await ownersOfBrand(fake(rows, { message: "down" }).db, "b"), null);
});
