// A creator answers back: what a request about a curated page may do, and who
// may finish a claim (supabase/migrations/20261224200100_page_requests.sql).
import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { emptyDatabase } from "./postgres.ts";

let db: PGlite;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
const fails = (sql: string, params: unknown[], message: RegExp) => assert.rejects(db.query(sql, params), message);

/** Run as a visitor (null) or as a signed-in user, the way the API would. */
async function as<T>(user: string | null, run: () => Promise<T>) {
  await db.exec(user ? `set request.jwt.claim.sub = '${user}'; set role authenticated` : "set role anon");
  try { return await run(); } finally { await db.exec("reset role; set request.jwt.claim.sub = ''"); }
}

const SHORT = "It lives in my carry-on.";
const WHOLE = "The Theragun mini. It lives in my carry-on. I have used it on every flight for two years.";
const BOOK = "I gift this book constantly.";
const ISSUE = `${WHOLE}\n\n${BOOK}`;

let n = 0;
let admin: string, page: string, name: string, list: string, issue: string, gun: string, book: string;

const user = async (email: string) => (await one<{ id: string }>(`insert into auth.users (email) values ($1) returning id`, [email]))!.id;
const candidate = async (product: string, quote: string, passage: string | null, source = issue) =>
  (await one<{ id: string }>(`insert into candidates (profile_id, source_id, product_name, speaker, quote, raw_excerpt) values ($1, $2, $3, 'creator', $4, $5) returning id`, [page, source, product, quote, passage]))!.id;
const approve = (id: string) => as(admin, async () => (await one<{ id: string }>(`select seed_approve($1, $2) as id`, [id, list]))!.id);
const ask = (values: { kind?: string; email?: string; note?: string | null; products?: string[]; shorter?: boolean; whole?: boolean }) => as(null, async () =>
  (await one<{ token: string }>(`select request_page_change($1, $2, $3, $4, $5, $6, $7) as token`,
    [name, values.kind ?? "changes", values.email ?? "Creator@Example.com", values.note ?? null, values.products ?? [], values.shorter ?? false, values.whole ?? false]))!.token);
const idOf = async (token: string) => (await one<{ id: string }>(`select id from page_requests where token = $1`, [token]))!.id;
const answer = async (token: string, decision: string, reply: string | null = null) => {
  const id = await idOf(token);
  return as(admin, async () => (await one<{ s: string }>(`select seed_answer_request($1, $2, $3) as s`, [id, decision, reply]))!.s);
};
const seen = () => as(null, async () => (await rows<{ name: string }>(`select p.name from products p where p.owner_id = $1 order by p.name`, [page])).map((r) => r.name));
const review = async (product: string) => (await one<{ body_text: string }>(`select body_text from reviews where product_id = $1`, [product]))!.body_text;
const state = (token: string) => as(null, async () => (await one<{ r: Record<string, unknown> | null }>(`select page_request($1) as r`, [token]))!.r);

before(async () => {
  db = await emptyDatabase();
  admin = await user("vini@example.com");
  await db.query(`insert into profiles (username, display_name, auth_user_id) values ('vini', 'Vini', $1)`, [admin]);
  await db.query(`insert into private.admins (profile_id) select id from profiles where username = 'vini'`);
});

// A fresh curated page for every test: two approved products, the first showing its whole passage.
beforeEach(async () => {
  name = `creator.${++n}`;
  page = (await one<{ id: string }>(`insert into profiles (username, display_name, curation_status, curated_note) values ($1, 'A Creator', 'curated', 'Curated by Favolist') returning id`, [name]))!.id;
  list = (await one<{ id: string }>(`insert into lists (owner_id, name, slug) values ($1, 'Things', 'things') returning id`, [page]))!.id;
  issue = (await one<{ id: string }>(`insert into sources (profile_id, kind, title, external_id, published_at, raw_text) values ($1, 'newsletter', 'A newsletter', 'one', '2026-10-01', $2) returning id`, [page, ISSUE]))!.id;
  gun = await approve(await candidate("Theragun mini", SHORT, WHOLE));
  book = await approve(await candidate("A good book", BOOK, null));
  await db.query(`update page_requests set created_at = now() - interval '2 hours'`);
});

test("a visitor can ask and follow their own request, and can read nobody else's", async () => {
  const token = await ask({ products: [gun], note: "  Please.  " });
  const r = await state(token);
  assert.equal(r?.status, "open");
  assert.equal(r?.email, "creator@example.com");
  assert.equal(r?.message, "Please.");
  assert.deepEqual(r?.products, ["Theragun mini"]);
  assert.match(String(r?.proof_code), /^favolist-[0-9a-f]{8}$/);
  assert.equal(await state("00000000-0000-4000-8000-000000000000"), null);
  await as(null, () => fails(`select * from page_requests`, [], /permission denied/));
  await as(null, () => fails(`select seed_requests()`, [], /permission denied/));
  // Asking changes nothing by itself.
  assert.deepEqual(await seen(), ["A good book", "Theragun mini"]);
  // Whoever runs Favolist gets a notification.
  assert.ok(await one(`select 1 from notifications n join profiles p on p.id = n.user_id where p.username = 'vini' and n.kind = 'request' and n.actor_id = $1`, [page]));
});

test("a request needs a curated public page, an address and something to do", async () => {
  await assert.rejects(ask({}), /nothing was asked/);
  await assert.rejects(ask({ shorter: true, email: "nonsense" }), /violates check constraint/);
  await assert.rejects(ask({ kind: "other", note: "x" }), /not a kind/);
  await as(null, () => fails(`select request_page_change('vini', 'claim', 'a@example.com')`, [], /not a curated page/));
  // Another page's product is not something to ask about here.
  const mine = gun;
  await db.query(`update products set owner_id = (select id from profiles where username = 'vini') where id = $1`, [mine]);
  await assert.rejects(ask({ products: [mine] }), /nothing was asked/);
});

test("ten an hour about one page, then it stops", async () => {
  for (let i = 0; i < 10; i++) await ask({ note: `${i}` });
  await assert.rejects(ask({ note: "one more" }), /too many requests/);
});

test("only an admin sees and answers requests", async () => {
  const token = await ask({ products: [gun] });
  const id = await idOf(token);
  const nosy = await user(`nosy${n}@example.com`);
  await as(nosy, async () => {
    assert.deepEqual((await one<{ r: unknown[] }>(`select seed_requests() as r`))!.r, []);
    await fails(`select seed_answer_request($1, 'accept')`, [id], /not allowed/);
  });
  const listed = await as(admin, async () => (await one<{ r: { id: string; products: string[] }[] }>(`select seed_requests() as r`))!.r);
  assert.deepEqual(listed.find((r) => r.id === id)?.products, ["Theragun mini"]);
});

test("a product taken down is gone for visitors, stays gone when it is mentioned again, and comes back on undo", async () => {
  const token = await ask({ products: [gun] });
  assert.equal(await answer(token, "accept", "Done, sorry about that."), "done");
  assert.deepEqual(await seen(), ["A good book"]);
  assert.equal((await as(null, () => rows(`select 1 from reviews where product_id = $1`, [gun]))).length, 0);
  assert.equal((await state(token))?.answer, "Done, sorry about that.");

  const later = (await one<{ id: string }>(`insert into sources (profile_id, kind, title, external_id, published_at, raw_text) values ($1, 'newsletter', 'A newsletter', 'two', '2026-11-01', $2) returning id`, [page, ISSUE]))!.id;
  const again = await candidate("Theragun mini", SHORT, WHOLE, later);
  await assert.rejects(approve(again), /asked for this product to be taken down/);
  assert.equal((await one<{ status: string }>(`select status from candidates where id = $1`, [again]))!.status, "pending");
  await assert.rejects(answer(token, "accept"), /already answered/);

  assert.equal(await answer(token, "undo"), "open");
  assert.deepEqual(await seen(), ["A good book", "Theragun mini"]);
  await approve(again);
});

test("shorter quotes: every review now and later is the short quote, until undone", async () => {
  assert.equal(await review(gun), WHOLE);
  const waiting = await candidate("Another massager", SHORT, WHOLE);
  const token = await ask({ shorter: true });
  await answer(token, "accept");
  assert.equal(await review(gun), SHORT);
  assert.equal(await review(book), BOOK);
  assert.equal(await review(await approve(waiting)), SHORT);
  // The admin's own editing and storing the issue again cannot lengthen it either.
  await as(admin, () => db.query(`select seed_set_review($1, $2)`, [gun, WHOLE]));
  assert.equal(await review(gun), SHORT);
  const stored = await as(admin, async () => (await one<{ r: { stored: boolean } }>(`select seed_import_source($1, 'newsletter', 'A newsletter', 'one', '2026-10-01', $2) as r`,
    [page, JSON.stringify([{ heading: "Gadget", body: WHOLE, product: true }, { heading: "Book", body: BOOK, product: true }])]))!.r);
  assert.equal(stored.stored, true);
  assert.equal(await review(gun), SHORT);
  await answer(token, "undo");
  assert.equal(await review(gun), WHOLE);
});

test("a page taken down stays down until the request is undone", async () => {
  const token = await ask({ whole: true });
  await answer(token, "accept");
  assert.deepEqual(await seen(), []);
  assert.equal((await as(null, () => rows(`select 1 from profiles where id = $1`, [page]))).length, 0);
  await fails(`update profiles set is_public = true where id = $1`, [page], /asked for this page to be taken down/);
  assert.equal((await state(token))?.status, "done");
  await answer(token, "undo");
  assert.equal((await seen()).length, 2);
});

test("a claim: the link, the admin's yes and the right address are all needed; then the page is theirs", async () => {
  const email = `creator${n}@example.com`;
  const creator = await user(email.replace("creator", "Creator"));
  const stranger = await user(`stranger${n}@example.com`);
  const claim = (who: string, token: string) => as(who, async () => (await one<{ r: { username: string } }>(`select claim_page($1) as r`, [token]))!.r);

  const down = await ask({ products: [book], shorter: true });
  await answer(down, "accept");
  const token = await ask({ kind: "claim", email });
  const rival = await ask({ kind: "claim", email: "rival@example.com" });
  await candidate("Never approved", SHORT, WHOLE);

  await assert.rejects(claim(creator, token), /not an approved claim/);
  assert.equal(await answer(token, "accept"), "approved");
  await as(null, () => fails(`select claim_page($1)`, [token], /permission denied/));
  await assert.rejects(claim(stranger, token), /another address/);
  await assert.rejects(claim(creator, rival), /not an approved claim/);
  await assert.rejects(claim(creator, down), /not an approved claim/);

  assert.equal((await claim(creator, token)).username, name);
  assert.deepEqual(await one(`select curation_status, curated_note, auth_user_id from profiles where id = $1`, [page]), { curation_status: "claimed", curated_note: null, auth_user_id: creator });
  assert.equal((await state(rival))?.status, "closed");
  assert.equal((await state(down))?.status, "closed");
  await assert.rejects(answer(down, "undo"), /claimed/);
  await assert.rejects(claim(creator, token), /not an approved claim/);
  assert.equal((await rows(`select 1 from candidates where profile_id = $1 and status = 'pending'`, [page])).length, 0);

  // What they had asked down waits for them as a draft; visitors still do not see it.
  assert.deepEqual(await seen(), ["Theragun mini"]);
  await as(creator, async () => {
    assert.equal((await rows(`select 1 from products where owner_id = $1`, [page])).length, 2);
    // Saved unchanged, a quoted review stays a quotation; rewritten, it is their own.
    await db.query(`update reviews set body_text = $2 where product_id = $1`, [gun, `${SHORT}  `]);
    assert.equal((await one<{ v: boolean }>(`select is_verbatim as v from reviews where product_id = $1`, [gun]))!.v, true);
    await db.query(`insert into reviews (product_id, body_text) values ($1, 'I stopped using it, honestly.') on conflict (product_id) do update set body_text = excluded.body_text`, [gun]);
    assert.deepEqual(await one(`select is_verbatim, source_title from reviews where product_id = $1`, [gun]), { is_verbatim: false, source_title: null });
    await db.query(`update reviews set published_at = now() where product_id = $1`, [book]);
  });
  assert.deepEqual(await seen(), ["A good book", "Theragun mini"]);
});

test("someone who already has a page cannot take over a second one; an undone approval no longer counts", async () => {
  const email = `busy${n}@example.com`;
  const busy = await user(email);
  await db.query(`insert into profiles (username, display_name, auth_user_id) values ($1, 'Busy', $2)`, [`busy.${n}`, busy]);
  const token = await ask({ kind: "claim", email });
  await answer(token, "accept");
  await as(busy, () => fails(`select claim_page($1)`, [token], /already has a page/));
  await db.query(`delete from profiles where username = $1`, [`busy.${n}`]);
  await answer(token, "undo");
  await as(busy, () => fails(`select claim_page($1)`, [token], /not an approved claim/));
});
