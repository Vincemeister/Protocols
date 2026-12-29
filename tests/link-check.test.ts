// The product-link check: what counts as gone, and what the database makes of
// it (supabase/migrations/20261229110000_link_checks.sql).
import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { sentHome, sortLinks, type LinkRow } from "@/lib/links/attention";
import { emptyDatabase } from "./postgres.ts";

test("a product's address that ends at the front page has been sent home; a front page has not", () => {
  assert.ok(sentHome("https://shop.example.com/products/mug", "https://shop.example.com/"));
  assert.ok(sentHome("https://shop.example.com/products/mug", "https://shop.example.com/en-us/"));
  assert.ok(sentHome("https://shop.example.com/products/mug", "https://www.shop.example.com/index.html?x=1"));
  assert.ok(!sentHome("https://shop.example.com/", "https://www.shop.example.com/en"));
  assert.ok(!sentHome("https://shop.example.com/products/mug", "https://shop.example.com/products/mug-2"));
});

test("a link needs a person only when it was gone on two visits days apart", () => {
  const row = (state: LinkRow["state"], gone: string | null, checked: string): LinkRow => ({ product_id: "p", display_name: "A", name: "Mug", address: "/a/b/mug", link: "https://www.shop.example.com/mug", state, gone_since: gone, checked_at: checked });
  const view = sortLinks([row("gone", "2027-01-04T04:00:00Z", "2027-01-11T04:00:00Z"), row("gone", "2027-01-11T04:00:00Z", "2027-01-11T04:00:00Z"), row("unread", null, "2027-01-04T04:00:00Z"), row("open", null, "2027-01-04T04:00:00Z")]);
  assert.deepEqual(view.attention.map((l) => [l.site, l.problem, l.since]), [["shop.example.com", "gone", "4 Jan 2027"]]);
  assert.deepEqual([view.unsure, view.unread, view.fine, view.lastRun], [1, 1, 1, "11 Jan 2027"]);
});

let db: PGlite;
let admin: string, page: string, list: string, n = 0;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
async function as<T>(user: string | null, run: () => Promise<T>) {
  await db.exec(user ? `set request.jwt.claim.sub = '${user}'; set role authenticated` : "set role anon");
  try { return await run(); } finally { await db.exec("reset role; set request.jwt.claim.sub = ''"); }
}
const pass = async () => (await one<{ p: string }>(`select private.new_deal_pass() as p`))!.p;
const work = async (p?: string) => { const key = p ?? await pass(); return as(null, async () => (await one<{ w: { product: string; link: string }[] | null }>(`select link_check_work($1) as w`, [key]))!.w); };
const save = async (answers: object[], p?: string) => { const key = p ?? await pass(); return as(null, async () => (await one<{ ok: boolean }>(`select link_check_save($1, $2) as ok`, [key, JSON.stringify(answers)]))!.ok); };
const add = async (link: string) => (await one<{ id: string }>(`insert into products (list_id, owner_id, name, slug, source_url) values ($1, $2, 'Thing', $3, $4) returning id`, [list, page, `thing-${++n}`, link]))!.id;
const later = (days: number) => db.query(`update private.product_links set checked_at = checked_at - make_interval(days => $1), gone_since = gone_since - make_interval(days => $1)`, [days]);
const listed = () => as(admin, () => rows<{ product_id: string; state: string; gone_since: Date | null }>(`select product_id, state, gone_since from seed_links()`));

before(async () => {
  db = await emptyDatabase();
  admin = (await one<{ id: string }>(`insert into auth.users (email) values ('vini@example.com') returning id`))!.id;
  await db.query(`insert into profiles (username, display_name, auth_user_id) values ('vini', 'Vini', $1)`, [admin]);
  await db.query(`insert into private.admins (profile_id) select id from profiles where username = 'vini'`);
});
beforeEach(async () => {
  await db.exec(`delete from profiles where username <> 'vini'`);
  page = (await one<{ id: string }>(`insert into profiles (username, display_name, curation_status, curated_note) values ('creator', 'A Creator', 'curated', 'Curated by Favolist') returning id`))!.id;
  list = (await one<{ id: string }>(`insert into lists (owner_id, name, slug) values ($1, 'Things', 'things') returning id`, [page]))!.id;
});

test("without a pass there is nothing to see or save, and a pass works once", async () => {
  const link = "https://shop.example.com/mug", id = await add(link);
  assert.equal(await work("0".repeat(64)), null);
  assert.equal(await save([], "0".repeat(64)), false);
  const p = await pass();
  assert.deepEqual(await work(p), [{ product: id, link }]);
  assert.equal(await save([{ product: id, link, state: "open", http: 200 }], p), true);
  assert.equal(await save([], p), false);
  await assert.rejects(as(null, () => db.query(`select * from seed_links()`)), /permission denied/);
  await assert.rejects(as(null, () => db.query(`select seed_set_link($1, 'https://a.example.com/b')`, [id])), /permission denied/);
});

test("a working link is opened monthly, a dead one again within the week; Amazon and claimed pages never", async () => {
  const fine = await add("https://shop.example.com/a"), dead = await add("https://shop.example.com/b");
  await add("https://www.amazon.co.uk/dp/B000000000"); await add("https://amzn.to/3abc"); await add("https://a.co/d/1");
  assert.equal((await work())!.length, 2);
  await save([{ product: fine, link: "https://shop.example.com/a", state: "open", http: 200 }, { product: dead, link: "https://shop.example.com/b", state: "gone", http: 404 }]);
  assert.deepEqual(await work(), []);
  await later(7);
  assert.deepEqual((await work())!.map((l) => l.product), [dead]);
  await later(21);
  assert.equal((await work())!.length, 2);
  await db.query(`update profiles set curation_status = 'claimed' where id = $1`, [page]);
  assert.deepEqual(await work(), []);
});

test("gone since the first of the visits in a row; being turned away in between changes nothing, opening clears it", async () => {
  const link = "https://shop.example.com/b", id = await add(link);
  const visit = (state: string) => save([{ product: id, link, state }]);
  const since = async () => { const at = (await listed())[0].gone_since; return at && Math.round((Date.now() - new Date(at).getTime()) / 86_400_000); };
  await visit("gone"); await later(7); await visit("unread"); await later(7); await visit("home");
  assert.equal(await since(), 14);
  await visit("open");
  assert.equal(await since(), null);
});

test("the admin's answers: a new link is checked afresh, a link that works is left in peace", async () => {
  const link = "https://shop.example.com/b", id = await add(link);
  await save([{ product: id, link, state: "gone", http: 404 }]); await later(7);
  await as(admin, () => db.query(`select seed_link_works($1)`, [id]));
  assert.deepEqual((await listed()).map((l) => l.state), ["open"]);
  assert.deepEqual(await work(), []);
  await as(admin, () => db.query(`select seed_set_link($1, 'https://www.Other.example.com:443/c?ref=x')`, [id]));
  assert.deepEqual(await one(`select source_url, source_domain from products where id = $1`, [id]), { source_url: "https://www.Other.example.com:443/c?ref=x", source_domain: "other.example.com" });
  assert.deepEqual(await listed(), []);
  assert.equal((await work())!.length, 1);
  // An answer about the old address, still under way when the link was changed, is passed over.
  await save([{ product: id, link, state: "gone", http: 404 }]);
  assert.deepEqual(await listed(), []);
  for (const bad of ["javascript:alert(1)", "https://nodots/x", "https://a.example.com/b c"]) await assert.rejects(as(admin, () => db.query(`select seed_set_link($1, $2)`, [id, bad])), /not a web address/);
});
