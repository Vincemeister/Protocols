// The same product across creators (20261224110000_shared_items.sql), against a
// real Postgres. Its own database, so it can be read, and run, by itself; the
// set-up is the same as in database.test.ts.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";

const LAST = "20261224110000_shared_items.sql";
const dir = new URL("../supabase/migrations/", import.meta.url);
const standin = readFileSync(new URL("./database.test.ts", import.meta.url), "utf8").match(/SUPABASE_STANDIN = `([\s\S]*?)`;/)![1];

let db: PGlite;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const people: Record<string, { id: string; list: string; source: string }> = {};
const TEXT = "I use this every day and would buy it again.";

async function person(username: string, curated = true) {
  const id = (await one<{ id: string }>(
    `insert into profiles (username, display_name, curation_status, curated_note) values ($1, $4, $2, $3) returning id`,
    [username, curated ? "curated" : "claimed", curated ? "Curated" : null, username]))!.id;
  const list = (await one<{ id: string }>(`insert into lists (owner_id, name, slug) values ($1, 'Things', 'things') returning id`, [id]))!.id;
  const source = (await one<{ id: string }>(`insert into sources (profile_id, kind, title, external_id, raw_text) values ($1, 'podcast', 'Show', 'x', $2) returning id`, [id, TEXT]))!.id;
  people[username] = { id, list, source };
}
let n = 0;
/** Approve one candidate for someone; answers the product's id. */
async function approve(who: string, name: string, brand: string | null, kind = "physical", speaker = "creator") {
  const p = people[who];
  const c = (await one<{ id: string }>(
    `insert into candidates (profile_id, source_id, product_name, brand, item_kind, speaker, quote) values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [p.id, p.source, name, brand, kind, speaker, TEXT]))!.id;
  return (await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [c, p.list]))!.id;
}
const typeIn = async (who: string, name: string, brand: string | null, url: string | null = null) => (await one<{ id: string }>(
  `insert into products (list_id, owner_id, name, brand, source_url, slug) values ($1, $2, $3, $4, $5, $6) returning id`,
  [people[who].list, people[who].id, name, brand, url, `p-${++n}`]))!.id;
const product = async (id: string) => (await one<{ item_id: string | null; is_book: boolean | null; image_urls: string[]; image_url: string | null }>(`select item_id, is_book, image_urls, image_url from products where id = $1`, [id]))!;
const setPictures = (id: string, pictures: string[]) => db.query(`update products set image_urls = $2, image_url = $3 where id = $1`, [id, pictures, pictures[0]]);
const same = async (a: string, b: string) => { const [x, y] = [await product(a), await product(b)]; return x.item_id !== null && x.item_id === y.item_id; };

let before1: string, before2: string, touched: Date;

before(async () => {
  db = new PGlite({ extensions: { citext } });
  await db.exec(standin);
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files.filter((f) => f < LAST)) await db.exec(readFileSync(new URL(file, dir), "utf8"));
  // Two creators and one shared product from before the migration, to prove it links what is already there.
  for (const u of ["ann", "ben", "cat"]) await person(u);
  await person("own", false);
  before1 = await approve("ann", "Endure", "Alex Hutchinson", "book");
  before2 = await approve("ben", "Endure: Mind, Body", "Alex Hutchinson", "book", "sponsor_read");
  await setPictures(before1, ["/a.jpg", "/b.jpg"]);
  await db.exec(`update products set updated_at = '2026-01-01'`); // products_touch puts it back to now()
  touched = (await one<{ at: Date }>(`select max(updated_at) as at from products`))!.at;
  for (const file of files.filter((f) => f >= LAST)) await db.exec(readFileSync(new URL(file, dir), "utf8"));
});

test("products from before the migration are linked, marked and left undated", async () => {
  assert.ok(await same(before1, before2));
  assert.equal((await product(before1)).is_book, true);
  assert.deepEqual((await one(`select array_agg(sponsored order by product_id = $1 desc) as s from reviews where product_id in ($1, $2)`, [before1, before2]))?.s, [false, true]);
  assert.deepEqual((await one<{ at: Date }>(`select max(updated_at) as at from products`))!.at, touched);
});

test("the key forgives how a name is written, and nothing else", async () => {
  const key = async (name: string, brand: string | null, book = false) => (await one<{ k: string | null }>(`select private.item_key($1, $2, $3) as k`, [name, brand, book]))!.k;
  const alike: [string, string, string, string, boolean][] = [
    ["Can’t Hurt Me", "David Goggins", "Can't hurt me", "David Goggins", true],
    ["Awareness: Conversations with the Masters", "Anthony de Mello", "Awareness", "Anthony De Mello", true],
    ["From Strength to Strength", "Arthur C. Brooks", "From Strength to Strength: Finding Success", "Arthur Brooks", true],
    ["The Chimp Paradox", "Dr. Steve Peters", "Chimp Paradox", "Steve Peters", true],
    ["The Lessons of History", "Will and Ariel Durant", "The Lessons of History", "Ariel Durant", true],
    ["Altered Traits", "Daniel Goleman and Richard J. Davidson", "Altered Traits", "Daniel Goleman", true],
    ["In the Realm of Hungry Ghosts", "Gabor Maté", "In the Realm of Hungry Ghosts", "Gabor Mate", true],
    ["WHOOP", "WHOOP", "Whoop", "Whoop", false],
    ["Momentous Creatine", "Momentous", "Creatine", "Momentous", false],
    ["The Way", "The Way App", "The Way", "The Way", false],
    ["AG1 (Athletic Greens)", "AG1", "AG1", "AG1", false],
  ];
  for (const [a, b, c, d, book] of alike) assert.equal(await key(a, b, book), await key(c, d, book), a);
  assert.notEqual(await key("Endure", "Cameron Hanes", true), await key("Endure", "Alex Hutchinson", true));
  assert.notEqual(await key("Waking Up", "Sam Harris", true), await key("Waking Up", "Sam Harris"));
  assert.notEqual(await key("Ayo Glasses", "Ayo"), await key("ROKA Glasses", "ROKA"));
  assert.notEqual(await key("Eight Sleep Pod 5", "Eight Sleep"), await key("Eight Sleep Pod 6", "Eight Sleep"));
  assert.equal(await key("Water bottle", null), null);
  assert.equal(await key("本", "本"), null);
});

test("approving links a product by itself, and carries over book and sponsor", async () => {
  const a = await approve("ann", "Eight Sleep Pod 6", "Eight Sleep");
  const b = await approve("ben", "Pod 6", "Eight Sleep", "physical", "sponsor_read");
  assert.ok(await same(a, b));
  assert.equal((await product(a)).is_book, false);
  const paid = (id: string) => one<{ s: boolean }>(`select sponsored as s from reviews where product_id = $1`, [id]).then((r) => r!.s);
  assert.deepEqual([await paid(a), await paid(b)], [false, true]);
  // The creator recommends it unpaid as well: no longer only a sponsor's read.
  await approve("ben", "Pod 6", "Eight Sleep");
  assert.equal(await paid(b), false);
  // The passing item a book has between its insert and being marked a book is not left behind.
  assert.equal((await one<{ n: number }>(`select count(*)::int as n from private.items i where not exists (select 1 from products p where p.item_id = i.id)`))!.n, 0);
});

test("curated copies share pictures; a creator's own never change or spread", async () => {
  const a = await approve("ann", "AeroPress Original", "AeroPress");
  await setPictures(a, ["/1.jpg", "/2.jpg"]);
  const b = await approve("ben", "AeroPress Original", "AeroPress");
  assert.deepEqual(await product(b).then((p) => [p.image_url, p.image_urls]), ["/1.jpg", ["/1.jpg", "/2.jpg"]]);
  const mine = await typeIn("own", "AeroPress Original", "AeroPress");
  assert.ok(await same(a, mine));
  assert.deepEqual((await product(mine)).image_urls, []);
  await setPictures(mine, ["/mine.jpg"]);
  assert.deepEqual((await product(a)).image_urls, ["/1.jpg", "/2.jpg"]);
  // One fix, everywhere it is curated.
  await setPictures(b, ["/2.jpg", "/1.jpg"]);
  assert.deepEqual([(await product(a)).image_url, (await product(mine)).image_url], ["/2.jpg", "/mine.jpg"]);
  // Clearing one copy's pictures does not clear the others.
  await db.query(`update products set image_urls = '{}', image_url = null where id = $1`, [a]);
  assert.equal((await product(b)).image_url, "/2.jpg");
});

test("a book typed in by its creator is known by the ISBN in its Amazon address", async () => {
  const book = await typeIn("own", "Endure", "Alex Hutchinson", "https://www.amazon.com/dp/0062499866?tag=x-20");
  assert.ok(await same(book, before1));
  assert.equal((await product(await typeIn("own", "Kettle", "Fellow", "https://www.amazon.com/dp/B07XYZ1234"))).is_book, null);
});

test("renaming relinks; attaching a product to something else by hand is refused", async () => {
  const a = await approve("ann", "Kindle", "Amazon"), mine = await typeIn("own", "Kindel", "Amazon");
  assert.ok(!(await same(a, mine)));
  await db.query(`update products set item_id = (select item_id from products where id = $2) where id = $1`, [mine, a]);
  assert.ok(!(await same(a, mine)));
  await db.query(`update products set name = 'Kindle' where id = $1`, [mine]);
  assert.ok(await same(a, mine));
});

test("an admin joins what the key misses and splits what it gets wrong; nobody else can", async () => {
  const a = await approve("ann", "Waking Up", "Waking Up", "app"), b = await approve("ben", "Waking Up", "Sam Harris", "app");
  assert.ok(!(await same(a, b)));
  await assert.rejects(db.query(`select seed_same_item($1, $2)`, [a, b]), /not allowed/);
  await assert.rejects(db.query(`select seed_own_item($1)`, [a]), /not allowed/);
  const user = (await one<{ id: string }>(`insert into auth.users (email) values ('admin@example.com') returning id`))!.id;
  await db.query(`update profiles set auth_user_id = $1 where username = 'own'`, [user]);
  await db.query(`insert into private.admins (profile_id) values ($1)`, [people.own.id]);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
  await db.query(`select seed_same_item($1, $2)`, [a, b]);
  assert.ok(await same(a, b));
  // Later copies written the second way land on the same item.
  const c = await approve("cat", "Waking Up", "Sam Harris", "app");
  assert.ok(await same(a, c));
  await db.query(`select seed_own_item($1)`, [b]);
  assert.ok(!(await same(a, b)));
  assert.ok(await same(a, c));
});

test("visitors read the link but not the items; an item goes with its last product", async () => {
  await db.exec("set role anon");
  await assert.rejects(db.query(`select * from private.items`), /permission denied/);
  await db.query(`select item_id, is_book from products`);
  await db.exec("reset role");
  const id = await typeIn("own", "One of a kind", "Nobody");
  const item = (await product(id)).item_id;
  await db.query(`delete from products where id = $1`, [id]);
  assert.equal((await db.query(`select 1 from private.items where id = $1`, [item])).rows.length, 0);
  await db.query(`delete from profiles where username = 'cat'`);
});

test("'creators' is an address, not a username", async () => {
  await assert.rejects(db.query(`insert into profiles (username, display_name) values ('creators', 'x')`), /profiles_username_not_creators/);
  assert.equal((await one<{ ok: boolean }>(`select username_available('creators') as ok`))!.ok, false);
});
