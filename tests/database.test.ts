// The database's own rules, run against a real Postgres (PGlite: Postgres
// compiled to run inside Node, nothing to install or start). Every migration
// in supabase/migrations is applied in order to an empty database first, so
// this also proves they apply cleanly from scratch.
//
// Supabase brings a few things of its own (the auth and storage schemas, the
// anon / authenticated roles); tests/postgres.ts stands in for them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, test } from "node:test";
import { dealState } from "@/lib/data/deal";
import type { PGlite } from "@electric-sql/pglite";
import { dir, emptyDatabase } from "./postgres.ts";

let db: PGlite;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const fails = (sql: string, params: unknown[], message: RegExp) => assert.rejects(db.query(sql, params), message);

// Tim's profile, one list, and a newsletter issue to quote from.
let tim: string, books: string, issue: string;
const ISSUE_TEXT = `1. What I’m reading —
The Art of Learning by Josh Waitzkin. I’ve read this book three times.  It is the single best book on
meta-learning I know, and I gift it constantly.

2. Gadget I’m enjoying — the Theragun mini. It lives in my carry-on. Use code TIM for 10% off at example.com/tim.`;

// The passage a candidate is taken from (kept for whoever approves), and a longer review made of its words.
const PASSAGE = "The Art of Learning by Josh Waitzkin. I’ve read this book three times. It is the single best book on meta-learning I know, and I gift it constantly.";
const LONGER = "I’ve read this book three times.\n\nIt is the single best book on meta-learning I know, and I gift it constantly.";

before(async () => {
  db = await emptyDatabase();
  tim = (await one<{ id: string }>(
    `insert into profiles (username, display_name, curation_status, curated_note) values ('tim.ferriss', 'Tim Ferriss', 'curated', 'Curated by Favolist from Tim''s public newsletter and podcast · not yet claimed') returning id`,
  ))!.id;
  books = (await one<{ id: string }>(`insert into lists (owner_id, name, slug) values ($1, 'Books', 'books') returning id`, [tim]))!.id;
  issue = (await one<{ id: string }>(
    `insert into sources (profile_id, kind, title, url, published_at, external_id, raw_text) values ($1, 'newsletter', '5-Bullet Friday', null, '2026-10-17T12:00:00Z', 'msg-1', $2) returning id`,
    [tim, ISSUE_TEXT],
  ))!.id;
});

const candidate = (quote: string, extra: Record<string, unknown> = {}) => {
  const row = { profile_id: tim, source_id: issue, product_name: "The Art of Learning", brand: "Josh Waitzkin", speaker: "creator", item_kind: "book", quote, ...extra };
  const keys = Object.keys(row);
  return db.query<{ id: string; dedupe_key: string }>(`insert into candidates (${keys.join(", ")}) values (${keys.map((_, i) => `$${i + 1}`).join(", ")}) returning id, dedupe_key`, Object.values(row));
};

test("a curated profile must say that it is curated, and cannot have a sign-in", async () => {
  await fails(`insert into profiles (username, display_name, curation_status) values ('no.note', 'No Note', 'curated')`, [], /profiles_curated_is_labelled/);
  const user = (await one<{ id: string }>(`insert into auth.users (email) values ('a@example.com') returning id`))!.id;
  await fails(`insert into profiles (username, display_name, curation_status, curated_note, auth_user_id) values ('has.login', 'Has Login', 'curated', 'Curated', $1)`, [user], /profiles_curated_has_no_sign_in/);
});

test("a quote must be in its source word for word; line breaks and curly quotes do not count as differences", async () => {
  // straight apostrophes and single spaces, where the email has curly ones, a line break and a double space
  const ok = await candidate("I've read this book three times. It is the single best book on meta-learning I know, and I gift it constantly.");
  assert.equal(ok.rows[0].dedupe_key, "josh waitzkin the art of learning");

  await assert.rejects(candidate("I've read this book four times."), /not word for word/);          // a changed word
  await assert.rejects(candidate("i've read this book three times."), /not word for word/);         // case counts
  await assert.rejects(candidate("I've read this book three times. I gift it constantly."), /not word for word/); // sentences joined across a gap
  await assert.rejects(candidate("   "), /needs a quote/);
});

test("a quote may be long, up to 20,000 characters; beyond that it is refused even when it is word for word", async () => {
  const page = Array.from({ length: 3000 }, (_, i) => `word${i}`).join(" ");
  assert.ok(page.length > 20000);
  const source = (await one<{ id: string }>(`insert into sources (profile_id, kind, title, external_id, raw_text) values ($1, 'web', 'Books', 'page-1', $2) returning id`, [tim, page]))!.id;
  await assert.rejects(candidate(page, { source_id: source }), /longer than 20000 characters/);
  const long = page.split(" ").slice(0, 400).join(" ");
  assert.ok(long.split(" ").length > 80 && long.length <= 20000);
  await candidate(long, { source_id: source, product_name: "Four hundred words" });
});

test("a candidate cannot quote another profile's source", async () => {
  const other = (await one<{ id: string }>(`insert into profiles (username, display_name) values ('someone', 'Someone') returning id`))!.id;
  await assert.rejects(candidate("I gift it constantly.", { profile_id: other }), /different profiles/);
});

test("approving publishes the quote as the review, with its source; nothing else does", async () => {
  const pending = (await one<{ id: string }>(`select id from candidates where product_name = 'The Art of Learning' and status = 'pending'`))!.id;
  // Before approval the visitor sees nothing of it.
  await db.exec("set role anon");
  assert.equal((await db.query(`select 1 from products`)).rows.length, 0);
  await fails(`select 1 from candidates`, [], /permission denied/);
  await fails(`select 1 from sources`, [], /permission denied/);
  await fails(`select approve_candidate($1, $2)`, [pending, books], /permission denied/);
  await db.exec("reset role");

  const product = (await one<{ id: string }>(`select approve_candidate($1, $2, 'vini') as id`, [pending, books]))!.id;
  await fails(`select approve_candidate($1, $2)`, [pending, books], /already approved/);

  await db.exec("set role anon");
  const seen = await one<Record<string, unknown>>(
    `select p.name, p.slug, p.brand, r.body_text, r.is_verbatim, r.source_title, r.source_url, r.quote_start_hint, r.published_at is not null as published
     from products p join reviews r on r.product_id = p.id where p.id = $1`, [product]);
  const curated = await one<Record<string, unknown>>(`select curation_status, curated_note from profiles where username = 'tim.ferriss'`);
  await db.exec("reset role");
  assert.deepEqual(seen, {
    name: "The Art of Learning", slug: "the-art-of-learning", brand: "Josh Waitzkin",
    body_text: "I've read this book three times. It is the single best book on meta-learning I know, and I gift it constantly.",
    is_verbatim: true, source_title: "5-Bullet Friday", source_url: null, quote_start_hint: null, published: true,
  });
  assert.equal(curated?.curation_status, "curated");

  // A second product of the same name in the same list gets its own address (another author's: the same book would join the first).
  const again = (await candidate("I gift it constantly.", { brand: "Another Author" })).rows[0].id;
  const second = (await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [again, books]))!.id;
  assert.equal((await one<{ slug: string }>(`select slug from products where id = $1`, [second]))?.slug, "the-art-of-learning-2");
});

test("a guest's words are never approved as the host's review; a claimed profile is closed to the pipeline", async () => {
  const guest = (await candidate("It lives in my carry-on.", { speaker: "guest", product_name: "Theragun mini", brand: "Therabody" })).rows[0].id;
  await fails(`select approve_candidate($1, $2)`, [guest, books], /guest/);
  await db.query(`select reject_candidate($1, 'vini', 'guest pick')`, [guest]);
  assert.equal((await one<{ status: string }>(`select status from candidates where id = $1`, [guest]))?.status, "rejected");

  const claimed = (await one<{ id: string }>(`insert into profiles (username, display_name) values ('real.creator', 'Real Creator') returning id`))!.id;
  const list = (await one<{ id: string }>(`insert into lists (owner_id, name, slug) values ($1, 'Mine', 'mine') returning id`, [claimed]))!.id;
  const src = (await one<{ id: string }>(`insert into sources (profile_id, kind, title, external_id, raw_text) values ($1, 'web', 'Page', 'p', 'I use this daily.') returning id`, [claimed]))!.id;
  const c = (await candidate("I use this daily.", { profile_id: claimed, source_id: src })).rows[0].id;
  await fails(`select approve_candidate($1, $2)`, [c, list], /claimed/);
});

test("codes: a sponsor read makes a sponsor code; seen again keeps it active; half a year without a mention mutes it, a year hides it", async () => {
  const c = (await candidate("It lives in my carry-on.", { speaker: "sponsor_read", product_name: "Theragun mini", brand: "Therabody", item_kind: "physical", code: "TIM", code_url: "https://example.com/tim", code_terms: "10% off" })).rows[0].id;
  const gadgets = (await one<{ id: string }>(`insert into lists (owner_id, name, slug) values ($1, 'Gadgets', 'gadgets') returning id`, [tim]))!.id;
  const product = (await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [c, gadgets]))!.id;
  const code = () => one<{ status: string; kind: string; last_seen: string }>(`select status::text, kind::text, to_char(last_seen_at at time zone 'UTC', 'YYYY-MM-DD') as last_seen from referral_codes where product_id = $1`, [product]);
  assert.deepEqual(await code(), { status: "active", kind: "sponsor", last_seen: "2026-10-17" });

  // The Codes tab counts it while it is active.
  const count = () => one<{ active_codes: number }>(`select active_codes from profile_code_counts where profile_id = $1`, [tim]);
  assert.equal((await count())?.active_codes, 1);

  await db.query(`select refresh_code_status('2027-04-10T00:00:00Z')`);   // under six months on
  assert.equal((await code())?.status, "active");
  await db.query(`select refresh_code_status('2027-05-10T00:00:00Z')`);   // nearly seven
  assert.equal((await code())?.status, "stale");
  assert.equal(await count(), undefined);                                  // off the Codes tab
  await db.query(`select refresh_code_status('2027-11-01T00:00:00Z')`);   // over a year
  assert.equal((await code())?.status, "expired");

  // A later episode mentions it again: active, with the new date. A hint that matches another sponsor's product touches nothing.
  const episode = (await one<{ id: string }>(`insert into sources (profile_id, kind, title, url, published_at, external_id, raw_text) values ($1, 'podcast', 'The Tim Ferriss Show #900', 'https://tim.blog/x', '2027-01-28T00:00:00Z', 'ep-900', 'use code TIM') returning id`, [tim]))!.id;
  assert.equal((await one<{ n: number }>(`select touch_code($1, 'tim', $2, 'athletic greens') as n`, [tim, episode]))?.n, 0);
  assert.equal((await one<{ n: number }>(`select touch_code($1, 'tim', $2, 'thera') as n`, [tim, episode]))?.n, 1);
  assert.deepEqual(await code(), { status: "active", kind: "sponsor", last_seen: "2027-01-28" });

  // Retired is the creator's word and wins over everything.
  await db.query(`update referral_codes set status = 'retired' where product_id = $1`, [product]);
  await db.query(`select touch_code($1, 'TIM', $2)`, [tim, episode]);
  await db.query(`select refresh_code_status('2027-02-01T00:00:00Z')`);
  assert.equal((await code())?.status, "retired");
});

test("deals: an end date or a limited time comes over from the queue, a later mention renews it, and the pages count as the database does", async () => {
  const c = (await candidate("It lives in my carry-on.", { speaker: "sponsor_read", product_name: "Winter bag", brand: "Bagmaker", item_kind: "physical", code: "WINTER", code_terms: "30% off", deal_ends: "2026-11-30" })).rows[0].id;
  const gadgets = (await one<{ id: string }>(`select id from lists where owner_id = $1 and slug = 'gadgets'`, [tim]))!.id;
  const product = (await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [c, gadgets]))!.id;
  const deal = () => one<{ status: string; ends: string | null; limited: boolean }>(`select status::text, ends_on::text as ends, limited from referral_codes where product_id = $1`, [product]);
  const on = async (day: string) => { await db.query(`select refresh_code_status($1)`, [day]); return (await deal())?.status; };
  assert.equal((await deal())?.ends, "2026-11-30");
  assert.equal(await on("2026-11-30T23:00:00Z"), "active");
  assert.equal(await on("2026-12-01T11:59:00Z"), "active");   // still 30 November in the last time zone
  assert.equal(await on("2026-12-01T12:00:00Z"), "expired");

  // Corrected in the queue: the product follows.
  await db.query(`update candidates set deal_ends = null, deal_limited = true where id = $1`, [c]);
  assert.deepEqual([(await deal())?.ends, (await deal())?.limited], [null, true]);
  assert.equal(await on("2026-11-27T00:00:00Z"), "active");
  assert.equal(await on("2026-12-10T00:00:00Z"), "expired");  // six weeks, never muted

  // Mentioned again a year later, with a new last day; then once more after it, without one.
  const issue = async (id: string, day: string) => (await one<{ id: string }>(`insert into sources (profile_id, kind, title, published_at, external_id, raw_text) values ($1, 'podcast', $2, $3, $2, 'code WINTER') returning id`, [tim, id, day]))!.id;
  await db.query(`select touch_code($1, 'WINTER', $2, null, '2027-11-29', false)`, [tim, await issue("w1", "2027-11-10T00:00:00Z")]);
  assert.deepEqual([(await deal())?.ends, (await deal())?.limited], ["2027-11-29", false]);
  await db.query(`select touch_code($1, 'WINTER', $2)`, [tim, await issue("w0", "2026-11-01T00:00:00Z")]);
  assert.equal((await deal())?.ends, "2027-11-29");           // an older mention changes nothing
  await db.query(`select touch_code($1, 'WINTER', $2)`, [tim, await issue("w2", "2028-02-01T00:00:00Z")]);
  assert.equal((await deal())?.ends, null);

  // The same rule twice, in SQL and in TypeScript.
  const seen = "2026-01-10T08:00:00.000Z";
  for (const status of ["active", "expired", "retired"]) for (const last_seen_at of [seen, null]) for (const ends_on of [null, "2026-02-01"]) for (const limited of [false, true])
    for (const days of [0, 22, 23, 24, 41.9, 42.1, 182.9, 183.1, 364.9, 365.1]) {
      const at = new Date(Date.parse(seen) + days * 86_400_000);
      const stored = (await one<{ s: string }>(`select private.deal_status($1, $2, $3, $4, $5)::text as s`, [status, last_seen_at, ends_on, limited, at.toISOString()]))!.s;
      assert.equal(dealState({ status, last_seen_at, ends_on, limited }, at), stored === "active" || stored === "stale" ? stored : undefined, JSON.stringify({ status, last_seen_at, ends_on, limited, days }));
    }
  await db.query(`select refresh_code_status()`);
});

test("a code its creator typed in has no last-seen date, and the freshness rule leaves it alone", async () => {
  const mine = (await one<{ id: string }>(`select id from profiles where username = 'real.creator'`))!.id;
  const list = (await one<{ id: string }>(`select id from lists where owner_id = $1`, [mine]))!.id;
  const product = (await one<{ id: string }>(`insert into products (list_id, owner_id, name, slug) values ($1, $2, 'Sling', 'sling') returning id`, [list, mine]))!.id;
  await db.query(`insert into referral_codes (product_id, code) values ($1, 'VINCE10')`, [product]);
  await db.query(`select refresh_code_status('2030-01-01T00:00:00Z')`);
  assert.deepEqual(await one(`select status::text, kind::text from referral_codes where product_id = $1`, [product]), { status: "active", kind: "personal" });
});

// ---------------------------------------------------------------------------
// The curation queue in the app (20261203000200_seed_admin.sql)
// ---------------------------------------------------------------------------

/** Run `work` as a signed-in user, the way the API does: the authenticated role, with that user's id in the token. */
async function as<T>(authUser: string | null, work: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${authUser ? "authenticated" : "anon"}; select set_config('request.jwt.claim.sub', '${authUser ?? ""}', false);`);
  try { return await work(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}

test("the curation queue: only an admin sees it, approves from it, and gives the product its pictures", async () => {
  const signIn = async (email: string, username: string) => {
    const user = (await one<{ id: string }>(`insert into auth.users (email) values ($1) returning id`, [email]))!.id;
    const profile = (await one<{ id: string }>(`insert into profiles (username, display_name, auth_user_id) values ($1, $2, $3) returning id`, [username, username, user]))!.id;
    return { user, profile };
  };
  const vini = await signIn("vini@example.com", "vini");
  const other = await signIn("other@example.com", "nosy.creator");
  await db.query(`insert into private.admins (profile_id) values ($1)`, [vini.profile]);

  const pending = (await candidate("It is the single best book on meta-learning I know, and I gift it constantly.", { product_name: "The Art of Learning (queue)", category: "Books", raw_excerpt: PASSAGE })).rows[0].id;
  const edited = (await candidate("It lives in my carry-on.", { product_name: "Theragun mini (queue)", brand: "Therabody" })).rows[0].id;
  await candidate("It lives in my carry-on.", { speaker: "guest", product_name: "A guest's pick" });

  // Someone else: no queue, no lists, no approving, and they cannot make themselves an admin.
  await as(other.user, async () => {
    assert.equal((await one<{ ok: boolean }>(`select am_i_admin() as ok`))?.ok, false);
    assert.equal((await db.query(`select * from seed_queue()`)).rows.length, 0);
    assert.equal((await db.query(`select * from seed_lists()`)).rows.length, 0);
    await fails(`select seed_approve($1, $2)`, [pending, books], /not allowed/);
    await fails(`select seed_reject($1)`, [pending], /not allowed/);
    await fails(`select seed_set_review($1, $2)`, [pending, "Anything"], /not allowed/);
    assert.equal((await db.query(`select * from seed_published()`)).rows.length, 0);
    await fails(`insert into private.admins (profile_id) values ($1)`, [other.profile], /permission denied/);
  });
  await as(null, () => fails(`select * from seed_queue()`, [], /permission denied/));

  // (a claimed creator's product, looked up as the owner of the database: a draft is invisible to everyone else)
  const theirs = (await one<{ id: string }>(`select p.id from products p join profiles o on o.id = p.owner_id where o.username = 'real.creator'`))!.id;

  // The admin: the creator's pending candidates (never a guest's), with their source.
  await as(vini.user, async () => {
    assert.equal((await one<{ ok: boolean }>(`select am_i_admin() as ok`))?.ok, true);
    const queue = (await db.query<{ id: string; product_name: string; source_title: string; username: string; passage: string | null }>(`select id, product_name, source_title, username, passage from seed_queue()`)).rows;
    assert.ok(queue.some((q) => q.id === pending && q.source_title === "5-Bullet Friday" && q.username === "tim.ferriss" && q.passage === PASSAGE));
    assert.ok(!queue.some((q) => q.product_name === "A guest's pick"));
    assert.ok((await db.query<{ name: string }>(`select name from seed_lists()`)).rows.some((l) => l.name === "Books"));

    const product = (await one<{ id: string }>(`select seed_approve($1, $2) as id`, [pending, books]))!.id;
    await db.query(`select seed_set_pictures($1, $2, $3)`, [product, ["https://x.supabase.co/storage/v1/object/public/images/u/a.jpg", "https://x.supabase.co/storage/v1/object/public/images/u/b.jpg"], null]);
    assert.deepEqual(await one(`select image_url, array_length(image_urls, 1) as n from products where id = $1`, [product]), { image_url: "https://x.supabase.co/storage/v1/object/public/images/u/a.jpg", n: 2 });
    assert.equal((await db.query(`select 1 from seed_queue() where id = $1`, [pending])).rows.length, 0);

    // Not a creator's own product, even for an admin.
    await fails(`select seed_set_pictures($1, $2)`, [theirs, ["https://x/a.jpg"]], /may change/);

    // A published review can be made longer, with the source's own words only; paragraphs are kept.
    assert.equal((await one<{ passage: string }>(`select passage from seed_published() where product_id = $1`, [product]))?.passage, PASSAGE);
    await db.query(`select seed_set_review($1, $2)`, [product, LONGER]);
    await fails(`select seed_set_review($1, $2)`, [product, "The best book ever written."], /word for word/);
    await fails(`select seed_set_review($1, $2)`, [theirs, "Anything"], /may change/);
    assert.equal((await one<{ review: string }>(`select review from seed_published() where product_id = $1`, [product]))?.review, LONGER);

    // Approving with the review edited on the screen: refused unless word for word, and then nothing is approved.
    await fails(`select seed_approve($1, $2, null, $3)`, [edited, books, "It lives in my suitcase."], /word for word/);
    const second = (await one<{ id: string }>(`select seed_approve($1, $2, null, $3) as id`, [edited, books, "It lives in my carry-on. Use code TIM for 10% off at example.com/tim."]))!.id;
    assert.equal((await one<{ review: string }>(`select review from seed_published() where product_id = $1`, [second]))?.review, "It lives in my carry-on. Use code TIM for 10% off at example.com/tim.");
  });
  assert.equal((await one<{ body_text: string }>(`select r.body_text from reviews r join candidates c on c.matched_product_id = r.product_id where c.id = $1`, [pending]))?.body_text, LONGER);
  assert.equal((await one<{ reviewed_by: string }>(`select reviewed_by from candidates where id = $1`, [pending]))?.reviewed_by, "vini");
});

test("whole passages: approving publishes the passage whatever the old setting says; the old switches still work", async () => {
  // Invented words, in two paragraphs, as a newsletter section would be stored.
  const KETTLE = "Tool I’m using — the Stagg kettle. It pours as slowly as I want it to.\n\nI have had it for two years. It has never leaked, and the handle stays cool.";
  const SHORT = "It pours as slowly as I want it to.";
  const source = (await one<{ id: string }>(
    `insert into sources (profile_id, kind, title, published_at, external_id, raw_text) values ($1, 'newsletter', '5-Bullet Friday', '2026-11-21T12:00:00Z', 'msg-kettle', $2) returning id`,
    [tim, KETTLE],
  ))!.id;
  const make = async (name: string, quote: string, passage?: string) =>
    (await candidate(quote, { source_id: source, product_name: name, brand: "Fellow", item_kind: "physical", ...(passage ? { raw_excerpt: passage } : {}) })).rows[0].id;
  const first = await make("Stagg kettle (off)", SHORT, KETTLE);
  const bare = await make("Stagg kettle (no passage)", "It has never leaked, and the handle stays cool.");
  const wrong = await make("Stagg kettle (wrong passage)", SHORT, "Something he never wrote.");
  const whole = await make("Stagg kettle (on)", SHORT, KETTLE);
  const edited = await make("Stagg kettle (edited)", SHORT, KETTLE);

  // The extraction's short quote is kept from the start.
  assert.equal((await one<{ short_quote: string }>(`select short_quote from candidates where id = $1`, [first]))?.short_quote, SHORT);

  const vini = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'vini'`))!.auth_user_id;
  const other = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'nosy.creator'`))!.auth_user_id;
  const claimed = (await one<{ id: string }>(`select id from profiles where username = 'real.creator'`))!.id;
  // Approve as the screen does (no review passed unless one was edited), and read a review back as the Published tab does.
  const approve = async (of: string, text: string | null = null) => (await one<{ id: string }>(`select seed_approve($1, $2, null, $3) as id`, [of, books, text]))!.id;
  const review = async (product: string) => (await one<{ review: string }>(`select review from seed_published() where product_id = $1`, [product]))?.review;

  // Nobody but an admin sees or changes any of it.
  await as(other, async () => {
    assert.equal((await db.query(`select * from seed_profiles()`)).rows.length, 0);
    await fails(`select seed_set_whole_passage($1, true)`, [tim], /not allowed/);
    await fails(`select * from seed_use_passages(true)`, [], /not allowed/);
  });
  await as(null, () => fails(`select * from seed_profiles()`, [], /permission denied/));

  await as(vini, async () => {
    // The old setting is off to begin with, and no longer matters: approving publishes the passage.
    assert.deepEqual((await db.query(`select username, whole_passage from seed_profiles()`)).rows, [{ username: "tim.ferriss", whole_passage: false }]);
    const firstProduct = await approve(first);
    assert.equal(await review(firstProduct), KETTLE);

    // The setting itself can still be stored, only for profiles the pipeline publishes to.
    await db.query(`select seed_set_whole_passage($1, true)`, [tim]);
    await fails(`select seed_set_whole_passage($1, true)`, [claimed], /publishes to/);
    assert.equal((await one<{ whole_passage: boolean }>(`select whole_passage from seed_profiles()`))?.whole_passage, true);
    const wholeProduct = await approve(whole);
    assert.equal(await review(wholeProduct), KETTLE);

    // No passage stored: the short quote. A review edited on the screen still wins over the setting.
    const bareProduct = await approve(bare);
    assert.equal(await review(bareProduct), "It has never leaked, and the handle stays cool.");
    const editedProduct = await approve(edited, SHORT);
    assert.equal(await review(editedProduct), SHORT);

    // A passage that is not in the source is refused like any other quote, and nothing is approved.
    await fails(`select seed_approve($1, $2)`, [wrong, books], /word for word/);
    const wrongProduct = await approve(wrong, SHORT);

    // Everything published, at once: the passage where there is a true one, the rest left alone.
    const up = (await one<{ changed: number; skipped: number }>(`select * from seed_use_passages(true)`))!;
    assert.ok(up.changed >= 1 && up.skipped >= 2);
    assert.equal(await review(firstProduct), KETTLE);
    assert.equal(await review(editedProduct), KETTLE);
    assert.equal(await review(bareProduct), "It has never leaked, and the handle stays cool.");
    assert.equal(await review(wrongProduct), SHORT);

    // And back: the short quotes the extraction proposed.
    const down = (await one<{ changed: number; skipped: number }>(`select * from seed_use_passages(false)`))!;
    assert.ok(down.changed >= 3);
    assert.equal(await review(firstProduct), SHORT);
    assert.equal(await review(wholeProduct), SHORT);
  });
  // The candidate follows its review, so the two never disagree.
  assert.equal((await one<{ quote: string }>(`select quote from candidates where id = $1`, [whole]))?.quote, SHORT);
});

test("sources read by the app: an issue is stored with its whole sections, and passages are filled from them", async () => {
  const vini = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'vini'`))!.auth_user_id;
  const other = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'nosy.creator'`))!.auth_user_id;
  const claimed = (await one<{ id: string }>(`select id from profiles where username = 'real.creator'`))!.id;
  // Invented words again, in the shape the newsletter reader hands over.
  const PRESS = "The Aeropress. I make one cup every morning.\n\nIt has survived four moves and a drop onto concrete.";
  const fresh = JSON.stringify([
    { heading: "Tool I’m using", body: PRESS, product: true },
    { heading: "Quote I’m pondering", body: "Slow is smooth.", product: false },
  ]);
  const load = (external: string, sections: string) =>
    one<{ answer: { stored: boolean; sections?: number; passages?: number; reason?: string } }>(
      `select seed_import_source($1, 'newsletter', '5-Bullet Friday', $2, '2026-11-28T01:00:00Z', $3::jsonb) as answer`, [tim, external, sections],
    );

  // Only an admin, and only into a profile the pipeline publishes to.
  await as(other, async () => {
    await fails(`select seed_import_source($1, 'newsletter', '5-Bullet Friday', 'x', null, $2::jsonb)`, [tim, fresh], /not allowed/);
    assert.equal((await db.query(`select * from seed_sources()`)).rows.length, 0);
  });
  await as(null, () => fails(`select * from seed_sources()`, [], /permission denied/));

  await as(vini, async () => {
    await fails(`select seed_import_source($1, 'newsletter', '5-Bullet Friday', 'x', null, $2::jsonb)`, [claimed, fresh], /publishes to/);
    await fails(`select seed_import_source($1, 'newsletter', '5-Bullet Friday', 'x', null, '[]'::jsonb)`, [tim], /at least one section/);

    // A new issue: stored whole, its sections in order.
    assert.deepEqual((await load("5bf-2026-11-28", fresh))!.answer, { stored: true, sections: 2, passages: 0, reviews: 0 });

    // An issue already stored, with candidates taken from it. A file without their words changes nothing…
    const without = JSON.stringify([{ heading: "Tool I’m using", body: "The Stagg kettle. It is fine.", product: true }]);
    assert.equal((await load("msg-kettle", without))!.answer.stored, false);
    // …and one with them replaces the text and gives each candidate its whole section.
    const fuller = JSON.stringify([{ heading: "Tool I’m using", body: "The Stagg kettle. It pours as slowly as I want it to.\n\nI have had it for two years. It has never leaked, and the handle stays cool.\n\nI bought a second one for the cabin.", product: true }]);
    const again = (await load("msg-kettle", fuller))!.answer;
    assert.equal(again.stored, true);
    assert.equal(again.passages, 5);

    // Published reviews follow on the next "use the whole passage for all".
    await db.query(`select * from seed_use_passages(true)`);
    assert.ok((await db.query<{ review: string }>(`select review from seed_published()`)).rows.some((r) => r.review.endsWith("I bought a second one for the cabin.")));

    const stored = (await one<{ sources: number; with_sections: number }>(`select sources, with_sections from seed_sources() where username = 'tim.ferriss'`))!;
    assert.ok(stored.sources >= 3 && stored.with_sections === 2);
  });

  // Visitors and creators cannot read sections; a new candidate needs only its short quote.
  await as(other, () => fails(`select * from source_sections`, [], /permission denied/));
  const source = (await one<{ id: string }>(`select id from sources where external_id = '5bf-2026-11-28'`))!.id;
  const made = (await candidate("I make one cup every morning.", { source_id: source, product_name: "Aeropress", brand: "Aeropress", item_kind: "physical" })).rows[0].id;
  assert.equal((await one<{ raw_excerpt: string }>(`select raw_excerpt from candidates where id = $1`, [made]))?.raw_excerpt, PRESS);
  assert.equal((await one<{ raw_text: string }>(`select raw_text from sources where id = $1`, [source]))?.raw_text, "Tool I’m using\n\n" + PRESS + "\n\n\nQuote I’m pondering\n\nSlow is smooth.");
});

test("emphasis: asterisks are not words; a quote may carry its source's bold and italics or leave them out", async () => {
  const vini = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'vini'`))!.auth_user_id;
  // Invented words, as the export made from the emails' HTML shows them.
  const BODY = "**Kinto Travel Tumbler** (https://example.com/tumbler?tag=mira-20). It has not leaked once, and I carry it *everywhere*.";
  await as(vini, () => db.query(
    `select seed_import_source($1, 'newsletter', '5-Bullet Friday', '5bf-2026-12-18', '2026-12-18T01:00:00Z', $2::jsonb)`,
    [tim, JSON.stringify([{ heading: "What I’m carrying", body: BODY, product: true }])],
  ));
  const source = (await one<{ id: string }>(`select id from sources where external_id = '5bf-2026-12-18'`))!.id;
  const make = (quote: string, name: string) => candidate(quote, { source_id: source, product_name: name, brand: "Kinto", item_kind: "physical" });
  // Without emphasis and without the address, with the emphasis, and exactly as stored: all allowed.
  const plain = (await make("Kinto Travel Tumbler. It has not leaked once, and I carry it everywhere.", "Tumbler (plain)")).rows[0].id;
  assert.equal((await one<{ raw_excerpt: string }>(`select raw_excerpt from candidates where id = $1`, [plain]))?.raw_excerpt, BODY);
  await make("It has not leaked once, and I carry it *everywhere*.", "Tumbler (italics)");
  await make(BODY, "Tumbler (all)");
  // A changed word is still refused, and so is a changed address.
  await fails(insertCandidate("It has not leaked twice, and I carry it *everywhere*.", source), [], /word for word/);
  await fails(insertCandidate("**Kinto Travel Tumbler** (https://example.com/tumbler). It has not leaked once", source), [], /word for word/);
});

test("a sponsor's passage ends where the deal starts; the rest stays word for word", async () => {
  const vini = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'vini'`))!.auth_user_id;
  // Invented words in the shape of a sponsor's bullet: why, then the offer.
  const WHY = "**Kilnworks Shelf Set** (https://example.com/shelves). I have fired on these shelves for two years, and not one has warped.\n\nThey are lighter than they look.";
  const DEAL = "**Go to** Kilnworks.com/Mira (https://example.com/mira) to save 20% with code MIRA. This offer is valid through November 30.*";
  const sections = JSON.stringify([{ heading: "Sponsor", body: WHY + " " + DEAL, product: true }]);
  const store = () => as(vini, () => db.query(
    `select seed_import_source($1, 'newsletter', '5-Bullet Friday', '5bf-2026-12-25', '2026-12-25T01:00:00Z', $2::jsonb)`, [tim, sections]));
  await store();
  const source = (await one<{ id: string }>(`select id from sources where external_id = '5bf-2026-12-25'`))!.id;
  const passage = async (id: string) => (await one<{ raw_excerpt: string }>(`select raw_excerpt from candidates where id = $1`, [id]))?.raw_excerpt;
  const row = { source_id: source, product_name: "Shelf Set", brand: "Kilnworks", item_kind: "physical", speaker: "sponsor_read" };

  // Named at the start: the passage is the section up to the offer. The marker is written plain, the source has it in bold with an address.
  const cut = (await candidate("I have fired on these shelves for two years", { ...row, deal_from: "Go to Kilnworks.com/Mira to save" })).rows[0].id;
  assert.equal(await passage(cut), WHY);
  // Named afterwards: the passage it already has is cut; storing the issue again keeps it cut.
  const later = (await candidate("not one has warped", { ...row, product_name: "Shelf Set (later)" })).rows[0].id;
  assert.equal(await passage(later), WHY + " " + DEAL);
  await db.query(`update candidates set deal_from = 'Go to Kilnworks.com/Mira' where id = $1`, [later]);
  assert.equal(await passage(later), WHY);
  await store();
  assert.equal(await passage(later), WHY);
  // Taken back: the whole section again.
  await db.query(`update candidates set deal_from = null where id = $1`, [later]);
  assert.equal(await passage(later), WHY + " " + DEAL);
  // The marker is the source's own words, or it is refused; one that is in the source but not in this passage changes nothing.
  await fails(`update candidates set deal_from = 'Head over to Kilnworks' where id = $1`, [later], /start of the deal/);
  // What the cut leaves is one stretch of the source, so it passes as a review.
  await db.query(`update candidates set quote = raw_excerpt where id = $1`, [cut]);
});

test("storing an issue brings its published reviews up to date: a fuller copy replaces a poorer one, a shortened review is left alone", async () => {
  const vini = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'vini'`))!.auth_user_id;
  // Invented words. The first copy of the issue lost what followed a "<"; the second has it, with emphasis and a deal at the end.
  const POOR = "Loop Quiet earplugs. I wear them on every flight. They cost and they are worth it.";
  const FULL = "**Loop Quiet earplugs** (https://example.com/loop). I wear them on *every* flight. They cost <$40 and they are worth it.";
  const DEAL = "Use code MIRA for 15% off through Friday.";
  const store = (body: string) => as(vini, async () => (await one<{ a: { stored: boolean; reviews?: number } }>(
    `select seed_import_source($1, 'newsletter', '5-Bullet Friday', '5bf-2027-01-08', '2027-01-08T01:00:00Z', $2::jsonb) as a`,
    [tim, JSON.stringify([{ heading: "What I’m wearing", body, product: true }, { heading: "Quote I’m pondering", body: "Slow is smooth.", product: false }])],
  ))!.a);
  await store(POOR);
  const source = (await one<{ id: string }>(`select id from sources where external_id = '5bf-2027-01-08'`))!.id;
  const row = { source_id: source, brand: "Loop", item_kind: "physical" };
  const followed = (await candidate("I wear them on every flight.", { ...row, product_name: "Quiet earplugs" })).rows[0].id;
  const shortened = (await candidate("I wear them on every flight.", { ...row, product_name: "Quiet earplugs (shortened)" })).rows[0].id;
  const review = async (product: string) => (await one<{ review: string; matched: boolean }>(`select review, matched from seed_published() where product_id = $1`, [product]))!;
  const [a, b] = await as(vini, async () => {
    const a = (await one<{ id: string }>(`select seed_approve($1, $2) as id`, [followed, books]))!.id;
    const b = (await one<{ id: string }>(`select seed_approve($1, $2, null, $3) as id`, [shortened, books, "I wear them on every flight."]))!.id;
    return [a, b];
  });
  await as(vini, async () => {
    assert.deepEqual(await review(a), { review: POOR, matched: true });
    assert.equal((await review(b)).review, "I wear them on every flight.");
  });

  // The fuller copy: the poorer review's words are not all in it, and it is stored all the same, because the short quote places it.
  const answer = await store(FULL + " " + DEAL);
  assert.equal(answer.stored, true);
  assert.equal(answer.reviews, 1);
  await as(vini, async () => {
    assert.equal((await review(a)).review, FULL + " " + DEAL);
    assert.equal((await review(b)).review, "I wear them on every flight.");
  });
  // Naming where the deal starts and storing again: the review follows, without the offer.
  await db.query(`update candidates set deal_from = 'Use code MIRA' where id = $1`, [followed]);
  assert.equal((await store(FULL + " " + DEAL)).reviews, 1);
  await as(vini, async () => assert.equal((await review(a)).review, FULL));
  // Stored once more, nothing changes; a copy without the quoted words is refused and leaves everything as it was.
  assert.equal((await store(FULL + " " + DEAL)).reviews, 0);
  assert.equal((await store("Something else entirely.")).stored, false);
  await as(vini, async () => assert.equal((await review(a)).review, FULL));
});

test("links: a quote may leave an address out, but may not show one its source does not show there", async () => {
  const vini = (await one<{ auth_user_id: string }>(`select auth_user_id from profiles where username = 'vini'`))!.auth_user_id;
  // Invented words. The first paragraph has two links, as a newsletter's plain text shows them.
  const BODY = "The Hario scale (https://example.com/scale?tag=mira-20). I weigh every dose on it, and the beans (https://example.com/beans) too.\n\nIt has a timer.";
  await as(vini, () => db.query(
    `select seed_import_source($1, 'newsletter', '5-Bullet Friday', '5bf-2026-12-04', '2026-12-04T01:00:00Z', $2::jsonb)`,
    [tim, JSON.stringify([{ heading: "Gadget I’m enjoying", body: BODY, product: true }])],
  ));
  const source = (await one<{ id: string }>(`select id from sources where external_id = '5bf-2026-12-04'`))!.id;
  const make = (quote: string, name: string) => candidate(quote, { source_id: source, product_name: name, brand: "Hario", item_kind: "physical" });
  const passage = async (id: string) => (await one<{ raw_excerpt: string }>(`select raw_excerpt from candidates where id = $1`, [id]))?.raw_excerpt;

  // Words only, across a link: allowed, and the passage it gets has the addresses.
  const plain = (await make("The Hario scale. I weigh every dose on it, and the beans too.", "Hario scale (plain)")).rows[0].id;
  assert.equal(await passage(plain), BODY);
  // One of the two links kept, in its place: allowed. So is everything, exactly as written.
  await make("The Hario scale (https://example.com/scale?tag=mira-20). I weigh every dose on it, and the beans too.", "Hario scale (one link)");
  await make(BODY, "Hario scale (all)");

  // A different address, an address moved to other words, a tag taken off: each refused.
  await fails(insertCandidate("The Hario scale (https://example.com/other). I weigh every dose on it", source), [], /word for word/);
  await fails(insertCandidate("I weigh every dose on it (https://example.com/scale?tag=mira-20), and the beans", source), [], /word for word/);
  await fails(insertCandidate("The Hario scale (https://example.com/scale). I weigh every dose on it", source), [], /word for word/);
  // And a changed word is still a changed word.
  await fails(insertCandidate("The Hario scale. I weigh every shot on it", source), [], /word for word/);

  // A source typed in without addresses (the first run) is replaced by the file's text with them:
  // its candidates stay valid and their passage gains the links.
  const typed = (await one<{ id: string }>(
    `insert into sources (profile_id, kind, title, published_at, external_id, raw_text) values ($1, 'newsletter', '5-Bullet Friday', '2026-12-11T01:00:00Z', '5bf-2026-12-11', $2) returning id`,
    [tim, "Tool I’m using\n\nThe Kinto tumbler. It has not leaked once."],
  ))!.id;
  const old = (await candidate("It has not leaked once.", { source_id: typed, product_name: "Kinto tumbler", brand: "Kinto", item_kind: "physical", raw_excerpt: "The Kinto tumbler. It has not leaked once." })).rows[0].id;
  const WITH = "The Kinto tumbler (https://example.com/tumbler). It has not leaked once.";
  await as(vini, async () => {
    const answer = (await one<{ a: { stored: boolean; passages: number } }>(
      `select seed_import_source($1, 'newsletter', '5-Bullet Friday', '5bf-2026-12-11', null, $2::jsonb) as a`,
      [tim, JSON.stringify([{ heading: "Tool I’m using", body: WITH, product: true }])],
    ))!.a;
    assert.deepEqual([answer.stored, answer.passages], [true, 1]);
  });
  assert.equal(await passage(old), WITH);
});

function insertCandidate(quote: string, source: string) {
  const q = quote.replace(/'/g, "''");
  return `insert into candidates (profile_id, source_id, product_name, quote) select profile_id, id, 'x', '${q}' from sources where id = '${source}'`;
}

test("a product recommended in two issues is one product that cites both; a sponsor's repeat is not cited", async () => {
  const text = "Draft No. 4 by John McPhee. One of the best books about writing. I am rereading it now.";
  const src = async (ext: string, at: string) => (await one<{ id: string }>(
    `insert into sources (profile_id, kind, title, published_at, external_id, raw_text) values ($1, 'newsletter', '5-Bullet Friday', $2, $3, $4) returning id`, [tim, at, ext, text]))!.id;
  const y2024 = await src("m-2024", "2024-08-16T12:00:00Z");
  const y2020 = await src("m-2020", "2020-09-18T12:00:00Z");
  const y2026 = await src("m-2026", "2026-03-06T12:00:00Z");
  const book = { product_name: "Draft No. 4", brand: "John McPhee" };
  const add = async (source_id: string, quote: string, extra = {}) => (await candidate(quote, { ...book, source_id, ...extra })).rows[0].id;
  const review = (product: string) => one<{ body_text: string; at: string; also: string[] }>(
    `select body_text, to_char(source_published_at, 'YYYY') as at,
            array(select to_char((e->>'published_at')::timestamptz, 'YYYY') from jsonb_array_elements(also_sources) e) as also
     from reviews where product_id = $1`, [product]);

  const product = (await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [await add(y2024, "One of the best books about writing."), books]))!.id;
  assert.deepEqual((await review(product))?.also, []);

  // An older mention approved afterwards joins by itself: the words stay, the source is added.
  const older = await add(y2020, "I am rereading it now.");
  assert.equal((await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [older, books]))!.id, product);
  assert.deepEqual(await review(product), { body_text: "One of the best books about writing.", at: "2024", also: ["2020"] });
  assert.equal((await one<{ status: string }>(`select status from candidates where id = $1`, [older]))?.status, "merged");

  // A newer one takes over the review; what it replaces is kept, newest first.
  assert.equal((await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [await add(y2026, "I am rereading it now."), books]))!.id, product);
  assert.deepEqual(await review(product), { body_text: "I am rereading it now.", at: "2026", also: ["2024", "2020"] });
  assert.equal((await db.query(`select 1 from products where name = 'Draft No. 4'`)).rows.length, 1);

  // Visitors read the other sources with the review.
  await db.exec("set role anon");
  assert.equal((await one<{ n: number }>(`select jsonb_array_length(also_sources) as n from reviews where product_id = $1`, [product]))?.n, 2);
  await db.exec("reset role");

  // A sponsor's read of the same product does not join on its own.
  const sponsor = (await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [await add(y2020, "One of the best books about writing.", { speaker: "sponsor_read" }), books]))!.id;
  assert.notEqual(sponsor, product);
});

test("the queue at scale: one creator at a time, many approved in one call, and every step can be taken back", async () => {
  const user = (await one<{ id: string }>(`insert into auth.users (email) values ('curator@example.com') returning id`))!.id;
  const curator = (await one<{ id: string }>(`insert into profiles (username, display_name, auth_user_id) values ('curator', 'Curator', $1) returning id`, [user]))!.id;
  await db.query(`insert into private.admins (profile_id) values ($1)`, [curator]);
  const nobody = (await one<{ id: string }>(`insert into auth.users (email) values ('nobody@example.com') returning id`))!.id;

  // A creator whose page is still hidden, with two lists and two episodes.
  const rosa = (await one<{ id: string }>(`insert into profiles (username, display_name, curation_status, curated_note, is_public) values ('rosa.reads', 'Rosa', 'curated', 'Curated by Favolist', false) returning id`))!.id;
  const list = async (name: string, slug: string, position: number) => (await one<{ id: string }>(`insert into lists (owner_id, name, slug, position) values ($1, $2, $3, $4) returning id`, [rosa, name, slug, position]))!.id;
  const tools = await list("Tools", "tools", 0), novels = await list("Novels", "novels", 1);
  const episode = async (id: string, at: string, text: string) => (await one<{ id: string }>(`insert into sources (profile_id, kind, title, published_at, external_id, raw_text) values ($1, 'podcast', 'Rosa Reads', $2, $3, $4) returning id`, [rosa, at, id, text]))!.id;
  const recent = await episode("e1", new Date(Date.now() - 86_400_000).toISOString(), "I love this knife. I love this novel. I love this lamp.");
  const old = await episode("e2", "2023-01-05T00:00:00Z", "I still love this knife. I love this pan, use code ROSA.");
  const add = async (source: string, name: string, quote: string, extra: Record<string, unknown> = {}) =>
    (await candidate(quote, { profile_id: rosa, source_id: source, product_name: name, brand: "Maker", item_kind: "physical", category: "Tools", ...extra })).rows[0].id;
  const knife = await add(recent, "Knife", "I love this knife."), knifeAgain = await add(old, "Knife", "I still love this knife.");
  const novel = await add(recent, "Novel", "I love this novel.", { category: "Novels", item_kind: "book", brand: "Some Novelist", tie: "Their sister wrote it.", picture_pages: ["https://b.example.com/novel", "https://a.example.com/novel"] });
  const lamp = await add(recent, "Lamp", "I love this lamp.", { doubt: "The model is our guess." });
  const pan = await add(old, "Pan", "I love this pan", { speaker: "sponsor_read", code: "ROSA", code_terms: "10% off" });
  await add(recent, "Guest's pick", "I love this lamp.", { speaker: "guest" });

  await as(nobody, async () => {
    for (const read of [`seed_overview()`, `seed_waiting('rosa.reads')`, `seed_published_of('rosa.reads')`]) assert.equal((await db.query(`select * from ${read}`)).rows.length, 0);
    await fails(`select * from seed_approve_many('[]')`, [], /not allowed/);
    await fails(`select seed_restore($1)`, [knife], /not allowed/);
    await fails(`select seed_move($1, $2)`, [knife, novels], /not allowed/);
    await fails(`select seed_take_back($1)`, [knife], /not allowed/);
    await fails(`select seed_set_public('rosa.reads', true)`, [], /not allowed/);
  });
  await as(null, () => fails(`select * from seed_overview()`, [], /permission denied/));

  await as(user, async () => {
    const overview = () => one(`select waiting, products, sponsors, ties, to_check, published, without_pictures, is_public from seed_overview() where username = 'rosa.reads'`);
    assert.deepEqual(await overview(), { waiting: 5, products: 4, sponsors: 1, ties: 1, to_check: 1, published: 0, without_pictures: 0, is_public: false });
    const waiting = (await db.query<{ product_name: string; doubt: string | null; tie: string | null }>(`select product_name, doubt, tie from seed_waiting('Rosa.Reads')`)).rows;
    assert.deepEqual(waiting.map((w) => w.product_name), ["Knife", "Knife", "Lamp", "Pan", "Novel"]);
    assert.equal(waiting[2].doubt, "The model is our guess.");
    assert.equal(waiting[4].tie, "Their sister wrote it.");

    // Rejected, then not.
    await db.query(`select seed_reject($1)`, [lamp]);
    await db.query(`select seed_restore($1)`, [lamp]);
    await fails(`select seed_restore($1)`, [lamp], /no rejected candidate/);

    // Five in one call: the lamp's review is not Rosa's words, and that stops only the lamp.
    const answers = (await db.query<{ candidate: string; product: string | null; problem: string | null }>(`select * from seed_approve_many($1)`, [JSON.stringify([
      { candidate: knife, list: tools }, { candidate: lamp, list: tools, review: "The best lamp there is." }, { candidate: knifeAgain, list: tools }, { candidate: novel, list: novels, review: null }, { candidate: pan, list: tools },
    ])])).rows;
    const of = (id: string) => answers.find((a) => a.candidate === id)!;
    assert.equal(answers.length, 5);
    assert.match(of(lamp).problem!, /word for word/);
    assert.equal(of(lamp).product, null);
    assert.ok(of(knife).product);
    assert.equal(of(knifeAgain).product, of(knife).product); // one product, two episodes
    assert.deepEqual(await overview(), { waiting: 1, products: 1, sponsors: 0, ties: 0, to_check: 1, published: 3, without_pictures: 3, is_public: false });

    // Other pages noted for a product's pictures: an admin's to read, by the product.
    assert.deepEqual((await one<{ pages: string[] }>(`select seed_picture_pages($1) as pages`, [of(novel).product]))?.pages, ["https://b.example.com/novel", "https://a.example.com/novel"]);
    assert.deepEqual((await one<{ pages: string[] }>(`select seed_picture_pages($1) as pages`, [of(knife).product]))?.pages, []);

    // On a hidden page an admin still sees what is published, and its pictures.
    const product = of(knife).product!;
    const shared = "https://x/images/u/shared.jpg", own = "https://x/images/u/own.jpg";
    await db.query(`select seed_set_pictures($1, $2)`, [product, [own, shared]]);
    await db.query(`select seed_set_pictures($1, $2)`, [of(novel).product, [shared]]);
    assert.deepEqual((await one<{ image_urls: string[] }>(`select image_urls from seed_product($1)`, [product]))?.image_urls, [own, shared]);
    assert.equal((await db.query(`select 1 from products where id = $1`, [product])).rows.length, 0);

    // The badge as the public page shows it: the brand's shared logo, and none for a novel's author.
    const badges = async () => (await db.query(`select product_name, logo_url, book, (select needs_logo from seed_product(product_id)) as needs_logo from seed_published_of('rosa.reads') where product_name <> 'Pan'`)).rows;
    assert.deepEqual(await badges(), [{ product_name: "Knife", logo_url: null, book: false, needs_logo: true }, { product_name: "Novel", logo_url: null, book: true, needs_logo: false }]);
    await db.query(`update brands set logo_url = 'https://x/images/brands/maker.png' where name = 'Maker'`);
    assert.deepEqual((await badges())[0], { product_name: "Knife", logo_url: "https://x/images/brands/maker.png", book: false, needs_logo: false });

    // What Rosa asked for holds: the taken-down novel is off the list and stays put, and a page of short quotes offers no passage.
    const asked = (values: string) => db.exec(`reset role; insert into page_requests (profile_id, kind, email, status, ${values}); set role authenticated`);
    await asked(`product_ids, less_text) values ('${rosa}', 'changes', 'rosa@example.com', 'done', '{${of(novel).product}}', true`);
    assert.deepEqual((await db.query<{ product_name: string; passage: string | null }>(`select product_name, passage from seed_published_of('rosa.reads')`)).rows, [{ product_name: "Knife", passage: null }, { product_name: "Pan", passage: null }]);
    assert.equal((await overview() as { published: number }).published, 2);
    assert.equal((await db.query(`select 1 from seed_waiting('rosa.reads') where passage is not null`)).rows.length, 0);
    await fails(`select seed_take_back($1)`, [of(novel).product], /may change/);
    await asked(`take_down) values ('${rosa}', 'changes', 'rosa@example.com', 'done', true`);
    await fails(`select seed_set_public('rosa.reads', true)`, [], /asked for this page/);
    await db.exec(`reset role; delete from page_requests; set role authenticated`);

    // Moved: the end of the other list, the same last part of its address.
    await db.query(`select seed_move($1, $2)`, [product, novels]);
    assert.deepEqual((await db.query<{ product_name: string }>(`select product_name from seed_published_of('rosa.reads') where list_name = 'Novels'`)).rows.map((r) => r.product_name), ["Knife", "Novel"]);
    await fails(`select seed_move($1, $2)`, [product, books], /not one of this profile/);

    // Taken back: both mentions wait again; a picture another product shows is not offered for removal.
    assert.deepEqual((await one<{ files: string[] }>(`select seed_take_back($1) as files`, [product]))?.files, [own]);
    await fails(`select seed_take_back($1)`, [product], /may change/);
    assert.equal((await db.query(`select 1 from seed_waiting('rosa.reads') where product_name = 'Knife'`)).rows.length, 2);

    await db.query(`select seed_set_public('rosa.reads', true)`);
    assert.equal((await overview() as { is_public: boolean }).is_public, true);
    await fails(`select seed_set_public('curator', false)`, [], /pipeline publishes/);
  });
  // The pan's offer is from 2023, so it was old the moment it was approved.
  assert.equal((await one<{ status: string }>(`select rc.status::text as status from referral_codes rc join candidates c on c.matched_product_id = rc.product_id where c.id = $1`, [pan]))?.status, "expired");
  // The moved product keeps the last part of its address.
  assert.equal((await one<{ slug: string }>(`select p.slug from products p join candidates c on c.matched_product_id = p.id where c.id = $1`, [novel]))?.slug, "novel");
  await db.query(`update brands set logo_url = null where name = 'Maker'`); // the brands tests start without a logo
});

test("brands: products of one brand share a row; an author is no brand; only an admin sets the logo", async () => {
  const gear = (await one<{ id: string }>(`insert into lists (owner_id, name, slug) values ($1, 'Gear', 'gear') returning id`, [tim]))!.id;
  const add = async (name: string, brand: string, list = gear) =>
    (await one<{ id: string; brand_id: string | null }>(`insert into products (list_id, owner_id, name, brand, slug, source_url) values ($1, $2, $3, $4, $5, 'https://whoop.com/x') returning id, brand_id`, [list, tim, name, brand, name.toLowerCase()]))!;
  const a = await add("Band", "WHOOP"), b = await add("Strap", " Whoop® "), author = await add("Novel", "Some Author", books);
  assert.ok(a.brand_id);
  assert.equal(a.brand_id, b.brand_id);
  assert.equal(author.brand_id, null);

  // Renamed, and moved to the Books list: the link follows.
  assert.notEqual((await one<{ brand_id: string }>(`update products set brand = 'Oura' where id = $1 returning brand_id`, [b.id]))!.brand_id, a.brand_id);
  assert.equal((await one<{ brand_id: string | null }>(`update products set list_id = $2 where id = $1 returning brand_id`, [b.id, books]))!.brand_id, null);

  // A book approved into a list of another name.
  const queued = (await candidate("I gift it constantly.", { product_name: "Deep Work", brand: "Cal Newport" })).rows[0].id;
  const book = (await one<{ id: string }>(`select approve_candidate($1, $2) as id`, [queued, gear]))!.id;
  assert.equal((await one<{ brand_id: string | null }>(`select brand_id from products where id = $1`, [book]))!.brand_id, null);
  await db.query(`update products set brand = 'Cal  Newport' where id = $1`, [book]);
  assert.equal((await one<{ brand_id: string | null }>(`select brand_id from products where id = $1`, [book]))!.brand_id, null);

  const uid = async (username: string) => (await one<{ id: string }>(`select auth_user_id as id from profiles where username = $1`, [username]))!.id;
  const vini = await uid("vini"), other = await uid("nosy.creator");
  const setLogo = `update brands set logo_url = 'https://x/w.png', badge = 'logo' where id = $1 returning id`;
  await as(other, async () => {
    assert.equal((await db.query(`select 1 from brands`)).rows.length, 0); // no logo yet: nobody's business
    assert.equal((await db.query(setLogo, [a.brand_id])).rows.length, 0);
    assert.deepEqual((await one<{ b: unknown[] }>(`select seed_brands() as b`))!.b, []);
    assert.equal((await one<{ b: unknown }>(`select seed_brand_of($1) as b`, [a.id]))?.b ?? null, null);
    await fails(`insert into brands (key, name) values ('x', 'X')`, [], /permission denied/);
    await fails(`insert into storage.objects (bucket_id, name) values ('images', 'brands/x.png')`, [], /row-level security/);
  });
  await as(vini, async () => {
    const all = (await one<{ b: { id: string; products: number; pages: string[] }[] }>(`select seed_brands() as b`))!.b;
    assert.deepEqual(all.filter((x) => x.id === a.brand_id).map((x) => [x.products, x.pages]), [[1, ["https://whoop.com/x"]]]);
    assert.equal((await one<{ b: { book: boolean } }>(`select seed_brand_of($1) as b`, [book]))!.b.book, true);
    assert.equal((await db.query(setLogo, [a.brand_id])).rows.length, 1);
    await fails(`update brands set name = 'Other' where id = $1`, [a.brand_id], /permission denied/);
    await fails(`update brands set badge = 'huge' where id = $1`, [a.brand_id], /badge/);
    await db.query(`insert into storage.objects (bucket_id, name) values ('images', 'brands/x.png')`);
  });
  // Now it has one, everybody may see it, and a creator typing the name finds it.
  await as(null, async () => assert.equal((await db.query(`select logo_url from brands`)).rows.length, 1));
  await as(other, async () => {
    assert.deepEqual((await one<{ b: unknown }>(`select brand_named('whoop') as b`))!.b, { logo_url: "https://x/w.png", badge: "logo" });
    assert.equal((await one<{ b: unknown }>(`select brand_named('Unheard of') as b`))?.b ?? null, null);
  });
});

test("brands, the products there already: the newest logo from the brand's own site is shared, a retailer's is not", async () => {
  // The migration's own statement, run on products made now.
  const sql = readFileSync(new URL("20261224100000_brands.sql", dir), "utf8");
  const backfill = sql.slice(sql.indexOf("update public.brands b set logo_url"), sql.indexOf("-- The Brands screen"));
  const gear = (await one<{ id: string }>(`select id from lists where slug = 'gear'`))!.id;
  const add = (slug: string, brand: string, domain: string, logo: string, at: string) =>
    db.query(`insert into products (list_id, owner_id, name, brand, slug, source_domain, brand_logo_url, created_at) values ($1, $2, $3, $4, $3, $5, $6, $7)`, [gear, tim, slug, brand, domain, logo, at]);
  await add("creatine", "Momentous", "livemomentous.com", "old.png", "2026-12-01");
  await add("chews", "Momentous", "livemomentous.com", "new.png", "2026-12-02");
  await add("mic", "RØDE", "rode.com", "rode.png", "2026-12-02");
  await add("salmon", "Changing Seas", "wholefoodsmarket.com", "shop.png", "2026-12-02");
  await db.exec(backfill);
  const rows = (await db.query<{ name: string; logo_url: string | null }>(`select name, logo_url from brands where name in ('Momentous', 'RØDE', 'Changing Seas') order by name`)).rows;
  assert.deepEqual(rows.map((r) => [r.name, r.logo_url]).sort(), [["Changing Seas", null], ["Momentous", "new.png"], ["RØDE", "rode.png"]].sort());
});
