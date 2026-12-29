// The weekly deal check: what is read from show notes and shop pages, and
// what the database makes of it (supabase/migrations/20261227210000_deal_checks.sql).
import assert from "node:assert/strict";
import { before, beforeEach, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { dealState } from "@/lib/data/deal";
import { sortDeals, type DealRow } from "@/lib/deals/attention";
import { notesToText, readFeed } from "@/lib/deals/feed";
import { readDealPage } from "@/lib/deals/link";
import { amounts, latestMentions, mentionIn, type FoundDeal } from "@/lib/deals/mentions";
import { emptyDatabase } from "./postgres.ts";

const deal = (more: Partial<FoundDeal>): FoundDeal => ({ code: null, link: null, benefit: null, brand: null, ...more });
const says = (text: string, more: Partial<FoundDeal>) => mentionIn(text, deal(more))?.says;

test("a deal is found by the address made for the creator, whole and in any case", () => {
  const roka = { link: "https://www.roka.com/huberman", benefit: "20% off your first order" };
  assert.equal(says("ROKA: https://roka.com/huberman", roka), "named");
  assert.equal(says("Get 20% off at ROKA.com/Huberman?utm=1", roka), "same");
  assert.equal(says("go to roka dot com slash huberman, roka.com slash huberman, for 20 percent off", roka), "same");
  assert.equal(says("https://roka.com/hubermanlab and https://proka.com/huberman 20% off", roka), undefined);
  assert.equal(says("I wear ROKA glasses, 20% lighter", roka), undefined);
});

test("a shop's own page is no address of the creator's: there the code must stand beside the shop's name", () => {
  const torras = { code: "RICHROLL", link: "https://torraslife.com/products/iphone-case", benefit: "15% off", brand: "TORRAS" };
  assert.equal(says("My case: https://torraslife.com/products/iphone-case, 15% thinner", torras), undefined);
  assert.equal(says("TORRAS: Get 15% off with code RICHROLL", torras), "same");
  assert.equal(says("Seed: Get 15% off with code RICHROLL\nTORRAS makes good cases", torras), undefined);
  assert.equal(says("Get $300 off at jaspr.co", { link: "https://jaspr.co/", benefit: "$300 off" }), undefined);
});

test("other terms are told apart from ours, and from none", () => {
  const eight = { link: "https://eightsleep.com/tim", benefit: "$700 off the Pod 6 and Base" };
  assert.equal(says("EightSleep.com/Tim (Get $400 off the Pod + Base!)", eight), "changed");
  assert.equal(says("EightSleep.com/Tim", eight), "named");
  assert.equal(says("Up to $350 off the Pod 6 at eightsleep.com/tim", { ...eight, benefit: "Up to $350 off the Pod 5" }), "changed");
  const lmnt = { link: "https://drinklmnt.com/huberman", benefit: "A free sample pack with any purchase" };
  assert.equal(says("Get a FREE sample pack with any purchase at drinklmnt.com/huberman", lmnt), "same");
  assert.equal(says("LMNT: https://drinklmnt.com/huberman", lmnt), "named");
  assert.deepEqual(amounts("Up to $1,000 off, 35 percent, 30-day trial, 14 days free, $15.00"), ["$1000", "35%", "30 day", "14 day", "$15"]);
});

test("of many episodes the latest counts; an older price is not worth telling once ours is back", () => {
  const ours = deal({ link: "https://livemomentous.com/modernwisdom", benefit: "35% off" });
  const item = (date: string, text: string) => ({ title: date, date, text });
  const back = latestMentions([item("2026-11-30", "40% off at livemomentous.com/modernwisdom"), item("2026-12-26", "35% off at livemomentous.com/modernwisdom")], ours);
  assert.deepEqual(back.map((m) => [m.says, m.date]), [["same", "2026-12-26"]]);
  const changed = latestMentions([item("2026-10-29", "35% off at livemomentous.com/modernwisdom"), item("2026-12-09", "30% off at livemomentous.com/modernwisdom")], ours);
  assert.deepEqual(changed.map((m) => m.says), ["changed", "same"]);
});

test("a feed is read as lines, up to where the file was cut", () => {
  assert.equal(notesToText(`<p>Sponsors</p><ul><li>ROKA: <a href="https://roka.com/huberman">roka</a></li><li>A &amp; B&#8217;s</li></ul>`), "Sponsors\nROKA: roka (https://roka.com/huberman)\nA & B’s");
  const xml = `<rss><channel><title>Show</title>
    <item><title><![CDATA[Next week]]></title><pubDate>Mon, 04 Jan 2027 08:00:00 GMT</pubDate><description>x</description></item>
    <item><title>One &amp; two</title><link>https://show.example.com/1</link><pubDate>Mon, 21 Dec 2026 08:00:00 GMT</pubDate><description>short</description><content:encoded><![CDATA[<p>The long notes</p>]]></content:encoded></item>
    <item><title>Old</title><pubDate>Mon, 21 Dec 2020 08:00:00 GMT</pubDate><description>x</description></item>
    <item><title>Cut off</title><pubDate>Mon, 14 Dec 2026 08:00:00 GMT</pubDate><descr`;
  assert.deepEqual(readFeed(xml, new Date("2026-01-01"), new Date("2026-12-28")), [
    { title: "One & two", url: "https://show.example.com/1", date: "2026-12-21T08:00:00.000Z", text: "The long notes" },
  ]);
});

test("a deal's page: gone only when it says so; being turned away says nothing", () => {
  const d = { code: "HUBERMAN", benefit: "20% off" };
  assert.deepEqual(readDealPage(404, "", d), { state: "gone", http: 404 });
  assert.deepEqual(readDealPage(200, "<title>404 Not Found | Shop</title>", d), { state: "gone", http: 200 });
  assert.deepEqual(readDealPage(403, "", d), { state: "unread", http: 403 });
  assert.deepEqual(readDealPage(200, "<title>Just a moment...</title>", d), { state: "unread", http: 200 });
  assert.deepEqual(readDealPage(200, "<title>Shop</title><p>Take 20% off</p>", d), { state: "open", http: 200, offer: true });
  assert.deepEqual(readDealPage(200, "<style>a{width:20%}</style><p>Welcome</p>", d), { state: "open", http: 200, offer: false });
  assert.deepEqual(readDealPage(200, "<p>Welcome</p>", { code: null, benefit: "A demo drive" }), { state: "open", http: 200 });
});

// ---------------------------------------------------------------------------
let db: PGlite;
let admin: string, page: string, list: string, n = 0;
const rows = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await rows<T>(sql, params))[0];
async function as<T>(user: string | null, run: () => Promise<T>) {
  await db.exec(user ? `set request.jwt.claim.sub = '${user}'; set role authenticated` : "set role anon");
  try { return await run(); } finally { await db.exec("reset role; set request.jwt.claim.sub = ''"); }
}
const pass = async () => (await one<{ p: string }>(`select private.new_deal_pass() as p`))!.p;
const work = (p: string) => as(null, async () => (await one<{ w: { feeds: { profile: string; url: string | null; deals: unknown[]; newsletters: unknown[] }[]; links: { product: string }[] } | null }>(`select deal_check_work($1) as w`, [p]))!.w);
const save = async (found: object, p?: string) => { const key = p ?? await pass(); return as(null, async () => (await one<{ ok: boolean }>(`select deal_check_save($1, $2) as ok`, [key, JSON.stringify(found)]))!.ok); };
const DAY = 86_400_000;
const back = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const add = async (daysAgo: number, more: { code?: string; link?: string; benefit?: string } = {}) => {
  const id = (await one<{ id: string }>(`insert into products (list_id, owner_id, name, slug) values ($1, $2, 'Thing', $3) returning id`, [list, page, `thing-${++n}`]))!.id;
  await db.query(`insert into referral_codes (product_id, code, link, benefit_text, kind, last_seen_at) values ($1, $2, $3, $4, 'sponsor', $5)`,
    [id, more.code ?? null, more.link ?? "https://shop.example.com/creator", more.benefit ?? "20% off", back(daysAgo)]);
  await db.query(`select refresh_code_status()`);
  return id;
};
const get = async (id: string) => (await one<{ status: string; last: string; link_gone_at: string | null; check_result: DealRow["result"] }>(
  `select status::text, last_seen_at as last, link_gone_at, check_result from referral_codes where product_id = $1`, [id]))!;
const age = async (id: string) => Math.round((Date.now() - new Date((await get(id)).last).getTime()) / DAY);
const mention = (product: string, what: string, days: number) => ({ product, says: what, date: back(days), title: "Episode", url: "https://show.example.com/1", line: "Shop: now 30% off" });
/** As if a week had passed since the last run. */
const aWeek = () => db.exec(`update referral_codes set last_checked_at = last_checked_at - interval '7 days',
  check_result = case when check_result ? 'gone_since' then jsonb_set(check_result, '{gone_since}', to_jsonb((check_result ->> 'gone_since')::timestamptz - interval '7 days')) else check_result end;
  update private.deal_feeds set tried_at = tried_at - interval '7 days'`);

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
  await add(10);
  assert.equal(await work("0".repeat(64)), null);
  assert.equal(await save({}, "0".repeat(64)), false);
  await assert.rejects(as(null, () => db.query(`select private.new_deal_pass()`)), /permission denied/);
  const p = await pass();
  assert.equal((await work(p))!.links.length, 1);
  assert.equal(await save({}, p), true);
  assert.equal(await save({}, p), false);
  assert.equal(await work(p), null);
  const late = await pass();
  await db.exec(`update private.deal_runs set expires_at = now() - interval '1 minute'`);
  assert.equal(await work(late), null);
});

test("what is due: shown deals of curated pages, once a week; typed-in codes and pages we never curated are left alone", async () => {
  const shown = await add(10), over = await add(400), typed = await add(1);
  await db.query(`update referral_codes set last_seen_at = null where product_id = $1`, [typed]);
  await db.query(`insert into sources (profile_id, kind, title, external_id, published_at, raw_text) values ($1, 'newsletter', 'Issue', 'one', now() - interval '3 days', 'Hello')`, [page]);
  const w = (await work(await pass()))!;
  assert.deepEqual(w.links.map((l) => l.product), [shown]);
  assert.equal(w.feeds[0].deals.length, 2, "an old deal may be named again");
  assert.equal(w.feeds[0].newsletters.length, 1);
  assert.ok(over);
  await save({ feeds: [{ profile: page }], links: [{ product: shown, state: "open", http: 200, offer: true }] });
  assert.deepEqual(await work(await pass()), { feeds: [], links: [] });
  await aWeek();
  const again = (await work(await pass()))!;
  assert.equal(again.links.length, 1);
  assert.equal(again.feeds[0].newsletters.length, 0, "an issue is searched once");
  await db.query(`update profiles set curation_status = 'claimed' where id = $1`, [page]);
  assert.deepEqual(await work(await pass()), { feeds: [], links: [] });
});

test("named again: a running deal is renewed, one that is over only comes back with its terms", async () => {
  const running = await add(100), over = await add(400), sale = await add(20);
  await db.query(`update referral_codes set limited = true where product_id = $1`, [sale]);
  await save({ mentions: [mention(running, "named", 3), mention(over, "named", 3), mention(sale, "named", 3)] });
  assert.deepEqual([await age(running), await age(over), await age(sale)], [3, 400, 20]);
  await save({ mentions: [mention(over, "same", 2), mention(running, "same", 30), mention(sale, "same", -5)] });
  assert.deepEqual([await age(running), await age(over), await age(sale)], [3, 2, 20], "never back in time, never from the future");
  assert.equal((await get(over)).status, "active");
});

test("other terms are kept for the admin, whose answer renews the deal", async () => {
  const id = await add(20);
  await save({ mentions: [mention(id, "changed", 4)] });
  assert.equal(await age(id), 20);
  assert.equal((await get(id)).check_result!.changed!.line, "Shop: now 30% off");
  const listed = await as(admin, () => rows<DealRow>(`select * from seed_deals()`));
  const view = sortDeals(listed.map((r) => ({ ...r, last_seen_at: new Date(r.last_seen_at).toISOString() })), new Date());
  assert.equal(view.attention[0].problem, "changed");
  await assert.rejects(as(null, () => db.query(`select seed_set_deal_terms($1, '30% off')`, [id])), /permission denied/);
  await as(admin, () => db.query(`select seed_set_deal_terms($1, '30% off')`, [id]));
  assert.equal(await age(id), 4);
  assert.equal((await get(id)).check_result!.changed, undefined);
});

test("the latest word stands, in whatever order it arrives; a deal that was over does not come back with old terms", async () => {
  const running = await add(60), over = await add(400);
  await save({ mentions: [mention(running, "changed", 5), mention(running, "same", 30), mention(over, "changed", 5), mention(over, "same", 30)] });
  assert.deepEqual([await age(running), await age(over)], [30, 400]);
  assert.ok((await get(running)).check_result!.changed && (await get(over)).check_result!.changed);
  await save({ mentions: [mention(running, "same", 1)] });
  assert.equal((await get(running)).check_result!.changed, undefined);
});

test("a link gone twice in a row hides the deal; opening again or being named again brings it back", async () => {
  const id = await add(20);
  const shown = async () => { const r = await get(id); return dealState({ status: r.status, last_seen_at: new Date(r.last).toISOString(), link_gone_at: r.link_gone_at }, new Date()); };
  const gone = () => save({ links: [{ product: id, state: "gone", http: 404 }] });
  await gone();
  await gone(); // the same day is not a second week
  assert.equal(await shown(), "active");
  await aWeek();
  await save({ links: [{ product: id, state: "unread", http: 403 }] });
  assert.equal(await shown(), "active", "being turned away is no proof");
  await gone();
  assert.equal(await shown(), undefined);
  assert.equal((await work(await pass()))!.links.length, 0);
  await aWeek();
  assert.equal((await work(await pass()))!.links.length, 1, "a hidden deal is still looked at");
  await save({ links: [{ product: id, state: "open", http: 200 }] });
  assert.equal(await shown(), "active");
  await gone(); await aWeek(); await gone();
  assert.equal(await shown(), undefined);
  await save({ mentions: [mention(id, "named", 0)] });
  assert.equal(await shown(), "active");
  await gone();
  assert.equal(await shown(), "active", "named since it was first gone: the creator knows better");
});

test("a deal taken down stays down through the check, and can be put back", async () => {
  const id = await add(20);
  await as(admin, () => db.query(`select seed_retire_deal($1, true)`, [id]));
  await save({ mentions: [mention(id, "same", 1)] });
  assert.equal((await get(id)).status, "retired");
  await as(admin, () => db.query(`select seed_retire_deal($1, false)`, [id]));
  assert.equal((await get(id)).status, "active");
});

// --- After a claim (20261229120100_deal_checks_claimed.sql) ------------------
/** The page's creator takes it over. `found`: products that came in through the pipeline. */
async function claim(...found: string[]) {
  const user = (await one<{ id: string }>(`insert into auth.users (email) values ('creator@example.com') returning id`))!.id;
  const source = (await one<{ id: string }>(`insert into sources (profile_id, kind, title, external_id, published_at, raw_text) values ($1, 'podcast', 'Episode', gen_random_uuid()::text, now(), 'I love this thing') returning id`, [page]))!.id;
  for (const id of found) {
    await db.query(`insert into candidates (profile_id, source_id, product_name, category, quote, raw_excerpt, confidence, speaker, status, matched_product_id) values ($1, $2, 'Thing', 'Things', 'I love this thing', 'I love this thing', 0.9, 'creator', 'approved', $3)`, [page, source, id]);
  }
  await db.query(`update profiles set curation_status = 'claimed', curated_note = null, auth_user_id = $2 where id = $1`, [page, user]);
  return user;
}
const told = async (user: string) => (await as(user, () => rows<{ kind: string }>(`select kind::text from notifications order by created_at, kind`))).map((n) => n.kind);

test("a claimed page: found deals stay in the check, and its creator is told instead of an admin", async () => {
  const id = await add(20), typed = await add(20), own = await add(20);
  const user = await claim(id, typed);
  await as(user, () => db.query(`update referral_codes set code = 'MINE', last_seen_at = null where product_id = $1`, [typed]));
  const w = (await work(await pass()))!;
  assert.deepEqual([w.links.map((l) => l.product), w.feeds[0].deals.length], [[id], 1], "not what a creator typed in, nor a product we did not find");
  await save({ mentions: [mention(id, "same", 3), mention(typed, "same", 3), mention(own, "same", 3)] });
  assert.equal(await age(id), 3);
  assert.equal((await get(typed)).last, null);
  assert.equal(await age(own), 20);

  await save({ mentions: [mention(id, "changed", 2)] });
  await save({ mentions: [mention(id, "changed", 1)] });
  assert.deepEqual(await told(user), ["deal_changed"], "once, not every week");
  assert.equal((await as(admin, () => rows(`select * from seed_deals()`))).length, 0);
  await assert.rejects(as(admin, () => db.query(`select seed_set_deal_terms($1, '30% off')`, [id])), /not a deal the pipeline may change/);
  await assert.rejects(as(admin, () => db.query(`select seed_retire_deal($1, true)`, [id])), /not a deal the pipeline may change/);
});

test("a claimed page: a dead link hides the deal and says so; its creator's word keeps it up", async () => {
  const id = await add(20);
  const user = await claim(id);
  const gone = () => save({ links: [{ product: id, state: "gone", http: 404 }] });
  await gone(); await aWeek(); await gone(); await aWeek(); await gone();
  assert.ok((await get(id)).link_gone_at);
  assert.deepEqual(await told(user), ["deal_hidden"]);
  await as(user, () => db.query(`update referral_codes set last_seen_at = '2099-01-01', status = 'active' where product_id = $1`, [id]));
  assert.equal(await age(id), 0, "from now, whatever date was sent");
  assert.equal((await get(id)).link_gone_at, null);
  await aWeek(); await gone();
  assert.equal((await get(id)).link_gone_at, null);
  assert.deepEqual(await told(user), ["deal_hidden"]);
});

test("a creator cannot write what the check found, so nobody's row can stop the run", async () => {
  const id = await add(20), other = await add(20);
  const user = await claim(id, other);
  await as(user, () => db.query(`update referral_codes set check_result = '{"gone_since":"never"}', last_checked_at = now(), link_gone_at = now(), benefit_text = '5% off' where product_id = $1`, [id]));
  const row = (await one<{ check_result: unknown; last_checked_at: unknown; link_gone_at: unknown; benefit_text: string }>(`select check_result, last_checked_at, link_gone_at, benefit_text from referral_codes where product_id = $1`, [id]))!;
  assert.deepEqual(row, { check_result: null, last_checked_at: null, link_gone_at: null, benefit_text: "5% off" });
  await as(user, () => db.query(`delete from referral_codes where product_id = $1`, [other]));
  await as(user, () => db.query(`insert into referral_codes (product_id, code, last_seen_at, check_result, ends_on) values ($1, 'NEW', now(), '{"gone_since":"never"}', '2099-01-01')`, [other]));
  const fresh = (await one<{ last_seen_at: unknown; check_result: unknown; ends: string }>(`select last_seen_at, check_result, ends_on::text as ends from referral_codes where product_id = $1`, [other]))!;
  assert.deepEqual(fresh, { last_seen_at: null, check_result: null, ends: "2099-01-01" });
  assert.deepEqual((await work(await pass()))!.links.map((l) => l.product), [id]);
});
