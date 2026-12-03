# Seeding a curated profile — the runbook

How a creator's profile is built from their own public output, step by step, by a Claude session with the Supabase connector. No n8n, no paid API: the reading and extracting are done by the session, and the database refuses anything that breaks the rules. The why is in the project doc `favolist/seed-pipeline.md`; the tables and functions are in `supabase/migrations/20261203000100_seed_pipeline.sql`; the rules are tested in `tests/database.test.ts`.

**Before the first run:** the two migrations of 3 Dec 2026 must be applied to the live project (Vini's go). Until then none of the tables below exist.

## The rules the database enforces (so a session cannot get them wrong)

- A candidate's `quote` must be in its source's `raw_text` word for word (only line breaks, runs of spaces and curly quotes are forgiven) and at most 600 characters, the length of a review a creator can write themselves. Otherwise the insert fails. A quote is never cut to fit; choose fewer whole sentences.
- Nothing is public until `approve_candidate()` is called, and visitors and signed-in creators cannot call it or see the queue.
- A guest's words are never approved as the host's review. A profile its creator has claimed is closed to the pipeline.
- A curated profile has no sign-in and must carry its curated sentence.

## 1. The profile and its lists (once per creator)

```sql
insert into profiles (username, display_name, bio, curation_status, curated_note)
values ('tim.ferriss', 'Tim Ferriss', '…', 'curated',
        'Curated by Favolist from Tim''s public newsletter and podcast · not yet claimed')
returning id;

insert into lists (owner_id, name, slug, position) values
  (:profile, 'Books', 'books', 0), (:profile, 'Gadgets', 'gadgets', 1),
  (:profile, 'Apps & software', 'apps-software', 2), (:profile, 'Health & supplements', 'health-supplements', 3),
  (:profile, 'Audio', 'audio', 4);
```

The bio is the creator's own one-liner from their site, not ours. No avatar unless we have the right to the picture.

## 2. Read a source and store it whole

One row in `sources` per newsletter issue, episode or page. `raw_text` is the text as read, tags stripped, nothing summarised: every quote is checked against it, so it must be the real thing. `external_id` (message id, episode guid, page address) makes a second read of the same source a no-op (`on conflict do nothing`).

Where the text comes from, for Tim Ferriss (addresses verified 25 Oct 2026):

| Source | Address | How to read it |
|---|---|---|
| Podcast feed | `https://rss.art19.com/tim-ferriss-show` (never the old FeedBurner address) | Episode title, guid, date, show notes. Show notes carry the sponsor lines with codes. |
| Transcripts | `https://tim.blog/wp-json/wp/v2/posts?categories=41&search=<episode number>` | The post's `content.rendered`, tags stripped. `url` = the post's `link`. |
| Sponsor page | `https://tim.blog/podcast-sponsors/` | Current codes: `touch_code` for each. |
| Books page | `https://tim.blog/books/` | Backfill only. |
| 5-Bullet Friday | Email only | Vini's export, or a forward to the inbox Claude can read. `url` stays null: there is no public copy. |

A cloud session's shell cannot reach these sites. Two ways that work: the built-in browser on Vini's computer (reads the page as text), or the database itself fetching the address (Supabase's `http` extension, free; not switched on yet, and untried against tim.blog). Do not use a summarising fetch tool for this: its answer is a model's, not the page's.

## 3. Extract candidates

Read the source and propose candidates. The rules (seed-pipeline §5), in short:

- Only concrete products, books, apps, services or supplements the speaker recommends or says they use. Not articles, quotes, events, people, or things merely mentioned.
- `quote`: the adjacent sentences in which the speaker says why, copied exactly, whole sentences only, up to 600 characters. Never join sentences that are not next to each other; never tidy a word.
- `speaker`: `sponsor_read` for anything in a sponsorship segment, however it is phrased; `guest` for the guest; `creator` only for the host outside sponsor segments.
- `code`, `code_url`, `code_terms` only when the source states them; copy exactly.
- `category`: which of the creator's lists it belongs in. `confidence` below 0.6 is still inserted; it is the approver's cue.
- Return nothing rather than guess.

```sql
insert into candidates (profile_id, source_id, product_name, brand, product_url, category, item_kind,
                        speaker, quote, raw_excerpt, quote_start_hint, code, code_url, code_terms, confidence)
values (…);
```

An insert that fails with "quote is not word for word in its source" is the rule working: fix the quote from the source, or drop the candidate. Never edit `raw_text` to make a quote fit.

Before inserting, look for the same product already on the profile (`select id, name from products where owner_id = :profile`) or already in the queue (`dedupe_key`), and set `matched_product_id` when it is there.

## 4. Codes seen again

For every code a source mentions, whether or not it produced a candidate:

```sql
select touch_code(:profile, 'TIM', :source, 'athletic greens');  -- the hint: which sponsor's TIM
```

Several sponsors share one code string, so always pass the hint. Monthly, and after reading the sponsor page: `select refresh_code_status();` (six weeks unseen → stale, twelve → expired; seen again → active).

## 5. Approval (Vini decides; the session only shows and executes)

Show the pending queue, oldest first, creator and sponsor reads only:

```sql
select c.id, c.product_name, c.brand, c.category, c.speaker, c.quote, c.code, c.code_terms, c.confidence,
       s.title, s.published_at, c.matched_product_id
from candidates c join sources s on s.id = c.source_id
where c.profile_id = :profile and c.status = 'pending' and c.speaker <> 'guest'
order by c.created_at;
```

For each one, on his word:

```sql
select approve_candidate(:candidate, :list, 'vini');                 -- a new product
select approve_candidate(:candidate, :list, 'vini', :product);      -- replace an existing product's review (merge)
select reject_candidate(:candidate, 'vini', 'why');
```

After a sitting, the site shows the changes within a few minutes (the public data is cached), or at once after a redeploy.

## 6. Pictures

An approved product has no picture: approval runs in the database, which cannot fetch one. Until that is automated, fill `image_url`, `image_urls` and `brand_logo_url` from the product's own page with the app's link reader (`/api/fetch-product`), copying the files into storage as the app does for creators. A product card without a picture shows an empty frame, so do this before showing the profile to anyone.

## Not built yet

- The weekly run as a scheduled Claude task (and its entry in the Automations Registry).
- The database fetching sources itself (`http` extension), which would make the weekly run independent of Vini's computer.
- Pictures at approval; the claim flow; the curation queue as a screen (C18).
