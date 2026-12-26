// Protocols: quoted word for word from one source, and what a visitor may see
// of them (supabase/migrations/20261227000000_protocols.sql).
import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { emptyDatabase } from "./postgres.ts";

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const add = async (sql: string, params: unknown[] = []) => (await rows<{ id: string }>(`${sql} returning id`, params))[0].id;

/** Run as a visitor, the way the API would. */
async function asVisitor<T>(run: () => Promise<T>) {
  await db.exec("set role anon");
  try { return await run(); } finally { await db.exec("reset role"); }
}

const PAGE = "Here are 2 steps.\n\nFloss\nUse floss (https://example.com/floss) daily.\n\n- morning\n- night\n\nDentist\nGo twice a year.";
let n = 0;
let owner: string, source: string, protocol: string, floss: string, step: string;

const product = async (profile: string, name: string) => {
  const list = await add(`insert into lists (owner_id, name, slug) values ($1, 'Teeth', $2)`, [profile, `teeth-${++n}`]);
  const id = await add(`insert into products (list_id, owner_id, name, slug) values ($1, $2, $3, 'thing')`, [list, profile, name]);
  await db.query(`insert into reviews (product_id, body_text, published_at) values ($1, 'Good.', now())`, [id]);
  return id;
};
const addStep = (position: number, title: string, body: string | null) =>
  add(`insert into protocol_steps (protocol_id, position, title, body) values ($1, $2, $3, $4)`, [protocol, position, title, body]);
const count = async (table: string) => (await rows<{ n: number }>(`select count(*)::int n from ${table}`))[0].n;
const seen = () => asVisitor(async () => [await count("protocols"), await count("protocol_steps"), await count("protocol_step_products")]);

before(async () => { db = await emptyDatabase(); });
beforeEach(async () => {
  await db.exec("delete from profiles");
  owner = await add(`insert into profiles (username, display_name, curation_status, curated_note) values ($1, 'A Creator', 'curated', 'Curated by Favolist')`, [`creator.${++n}`]);
  source = await add(`insert into sources (profile_id, kind, title, external_id, raw_text) values ($1, 'web', 'My routine', 'one', $2)`, [owner, PAGE]);
  protocol = await add(`insert into protocols (owner_id, slug, name, intro, is_verbatim, source_id, published_at) values ($1, 'teeth', 'Teeth', 'Here are 2 steps.', true, $2, now())`, [owner, source]);
  step = await addStep(1, "Floss", "Use floss (https://example.com/floss) daily.\n\n- morning\n- night");
  await addStep(2, "Dentist", "Go twice a year.");
  floss = await product(owner, "Floss");
  await db.query(`insert into protocol_step_products (step_id, product_id) values ($1, $2)`, [step, floss]);
});

test("a visitor sees a public protocol whole", async () => {
  assert.deepEqual(await seen(), [1, 2, 1]);
});

test("every word is the source's", async () => {
  await assert.rejects(addStep(3, "Floss", "Use floss weekly."), /not word for word/);
  await assert.rejects(addStep(3, "My tip", "Go twice a year."), /not word for word/);
  await assert.rejects(db.query(`update protocol_steps set body = 'Go once a year.' where position = 2`), /not word for word/);
  await assert.rejects(db.query(`update protocols set intro = 'Here are 3 steps.'`), /introduction is not word for word/);
  await assert.rejects(db.query(`update protocols set outro = 'Good luck.'`), /closing words are not word for word/);
});

test("one protocol keeps to one source, of its own creator", async () => {
  const other = await add(`insert into sources (profile_id, kind, title, external_id, raw_text) values ($1, 'web', 'Older', 'two', 'Here are 2 steps. Floss')`, [owner]);
  await assert.rejects(db.query(`update protocols set source_id = $1`, [other]), /step is not word for word/);
  const stranger = await add(`insert into profiles (username, display_name) values ('stranger', 'S')`);
  const theirs = await add(`insert into sources (profile_id, kind, title, external_id, raw_text) values ($1, 'web', 'Same', 'x', $2)`, [stranger, PAGE]);
  await assert.rejects(db.query(`update protocols set source_id = $1`, [theirs]), /source of the same creator/);
  await assert.rejects(db.query(`insert into protocol_step_products (step_id, product_id) values ($1, $2)`, [step, await product(stranger, "Theirs")]), /same creator/);
});

test("deleting the source leaves the protocol standing", async () => {
  await db.query(`delete from sources where id = $1`, [source]);
  assert.deepEqual(await seen(), [1, 2, 1]);
});

test("a draft, and a hidden page's protocols, are not public", async () => {
  await db.exec("update protocols set published_at = null");
  assert.deepEqual(await seen(), [0, 0, 0]);
  await db.exec("update protocols set published_at = now(); update profiles set is_public = false");
  assert.deepEqual(await seen(), [0, 0, 0]);
});

test("what the creator asked for holds: a product down, or less of their writing", async () => {
  const ask = (what: string) => db.query(`insert into page_requests (profile_id, kind, email, status, ${what}) values ($1, 'changes', 'a@b.co', 'done', ${what === "less_text" ? "true" : `array['${floss}']::uuid[]`})`, [owner]);
  await ask("product_ids");
  assert.deepEqual(await seen(), [1, 2, 0]);
  await ask("less_text");
  assert.deepEqual(await seen(), [0, 0, 0]);
  await db.exec("update page_requests set status = 'open'");
  assert.deepEqual(await seen(), [1, 2, 1]);
});

test("the API cannot write them, and no list takes the tab's address", async () => {
  await assert.rejects(asVisitor(() => db.query(`insert into protocols (owner_id, slug, name) values ($1, 'x', 'X')`, [owner])), /permission denied/);
  await assert.rejects(db.query(`insert into lists (owner_id, name, slug) values ($1, 'Protocols', 'protocols')`, [owner]), /lists_slug_not_protocols/);
});
