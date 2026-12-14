# Seeding a curated profile — the runbook

How a creator's profile is built from their own public output, step by step, by a Claude session with the Supabase connector. No n8n, no paid API: the reading and extracting are done by the session, and the database refuses anything that breaks the rules. The why is in the project doc `favolist/seed-pipeline.md`; the tables and functions are in `supabase/migrations/20261203000100_seed_pipeline.sql`; the rules are tested in `tests/database.test.ts`.

**Before the first run:** the two migrations of 3 Dec 2026 must be applied to the live project (Vini's go). Until then none of the tables below exist.

## The rules the database enforces (so a session cannot get them wrong)

- A candidate's `quote` must be in its source's `raw_text` word for word (only line breaks, runs of spaces and curly quotes are forgiven) and at most 20,000 characters (the review's own limit; 80 words until 5 Dec 2026). Otherwise the insert fails. On a curated profile the quote is what shows as the review.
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

**Newsletters: the app reads the export (since `20261205020000_source_sections.sql`).** Vini exported every 5-Bullet Friday issue from 2020 to 2026 as Markdown, one file per year: each issue under a `## <date> — 5-Bullet Friday — <title>` heading, each section's heading on a line between two rules of dashes. An admin opens **`/admin/curation/sources`**, chooses the files and stores them. The browser reads them (`src/lib/seed/newsletter.ts`) and `seed_import_source()` stores each issue: one `sources` row (`external_id` like `5bf-2026-11-21`, `raw_text` the whole issue's sections) and one `source_sections` row per section, whole, each link's address kept in brackets after its words, as the export shows it (since `20261206000000_review_links.sql`; a review shows them as links). Candidates already taken from an issue get their whole section as `raw_excerpt`. An issue is not replaced if a quote already taken from it is missing from the file. **A session never types newsletter text into the database.** Each issue's sections are its bullets, plus two with our own labels: `Introduction` (what stands before the first bullet, often the week's sponsor) and `P.S.` (what follows the sign-off, usually a deal). The sign-off itself is not stored. Sponsor codes are found in those two; `likely_product` is never set on them.

**Making the export from Gmail (since 11 Dec 2026).** `python3 -I scripts/seed/mbox_to_export.py <Takeout .mbox> <out folder> --sender tim@fourhourbody.com --subject '\d+-Bullet|5-BF' --slug tim-ferriss-5bf` writes one file per year in the shape above from each email's HTML, so the creator's bold and italics come along as asterisks (`**bold**`, `*italic*`) and every link's address is the creator's own destination. Only mail from that sender is read; the footer, the subscriber's address and click-through addresses never reach the files. Store the files on the Sources tab as before. The word-for-word rule ignores asterisks (`20261211000000_review_emphasis.sql`), so a quote may be written with or without them.

The first run (5 Dec 2026) predates this: a session typed the sections its 22 candidates were taken from (heading and whole section) into `raw_text`, each checked by fingerprint against the file (`scripts/seed/newsletter_sections.py` found them). Storing the same issues from the export replaces that text with every section of the issue.

A cloud session's shell cannot reach these sites. Two ways that work: the built-in browser on Vini's computer (reads the page as text), or the database itself fetching the address (Supabase's `http` extension, free; not switched on yet, and untried against tim.blog). Do not use a summarising fetch tool for this: its answer is a model's, not the page's.

## 3. Extract candidates

Read the source and propose candidates. For a newsletter stored from the export, the sections are rows; `likely_product` is the reader's guess from the heading and only a place to start:

```sql
select s.id as source_id, s.external_id, x.position, x.heading, x.body
from source_sections x join sources s on s.id = x.source_id
where s.profile_id = :profile and x.likely_product
  and not exists (select 1 from candidates c where c.source_id = s.id and position(private.fold_text(c.short_quote) in private.fold_text(x.body)) > 0)
order by s.published_at, x.position;
```

The rules (seed-pipeline §5), in short:

- Only concrete products, books, apps, services or supplements the speaker recommends or says they use. Not articles, quotes, events, people, or things merely mentioned.
- `quote`: one to three adjacent sentences in which the speaker says why, copied exactly, whole sentences only: keep it short, about 80 words at most. Never join sentences that are not next to each other; never tidy a word. Leave `raw_excerpt` out when the source has sections: the database fills it with the whole section the quote is in (`candidates_fill_passage`). The curation screen shows it under the review, and the profile's setting or whoever approves decides how much of it the review shows. A session proposes the short quote; it does not paste whole passages anywhere. A quote may leave a link's address out, but never changes one: the creator's links, referral tags included, are shown exactly as written or not at all.
- `product_name` (Vini, 14 Dec): the name as the creator or the shop gives it. Put the brand in front only when the name alone is generic or says little ("Creatine" becomes "Momentous Creatine", "Pod 6" becomes "Eight Sleep Pod 6", "OpenMeet UC" becomes "SHOKZ OpenMeet UC"), spelled as the creator spells it. A name that already carries its brand or reads clearly stays as it is ("Brodo Bone Broth", "Ninja Air Fryer Pro", "Titanium Always Pan Pro"); a book is its title, never with the author in front. `brand` is filled either way: the badge shows it.
- `speaker`: `sponsor_read` for anything in a sponsorship segment, however it is phrased; `guest` for the guest; `creator` only for the host outside sponsor segments.
- `deal_from` (since `20261213000000_deal_out_of_review.sql`; Vini, 13 Dec: the deal belongs in the deal, not in the review): for a `sponsor_read` whose passage ends in an offer (a code, a discount, "go to …/tim", a date it runs to), the first three to six words of the offer exactly as the source has them, e.g. `Go to EightSleep.com/Tim`. The passage a review may show then ends before those words; everything before stays word for word. Choose the first sentence that is offer rather than reason, and put the offer itself in `code`, `code_url` and `code_terms` as before. A marker that is not the source's own words is refused. Leave it empty when a sponsor's passage has no offer.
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

A product the creator recommends again in another issue is worth queueing again, **with the same name and brand as the first time**: on approval it joins the product already there and the page cites both issues ("From 5-Bullet Friday, 16 Aug 2024 · also 18 Sep 2020"). The newest mention's passage is the review. This is for the creator's own mentions only; queue a sponsor once, from its latest read.

## 4. Codes seen again

For every code a source mentions, whether or not it produced a candidate:

```sql
select touch_code(:profile, 'TIM', :source, 'athletic greens');  -- the hint: which sponsor's TIM
```

Several sponsors share one code string, so always pass the hint. Monthly, and after reading the sponsor page: `select refresh_code_status();` (six weeks unseen → stale, twelve → expired; seen again → active).

## 5. Approval (Vini decides, in the app)

The queue is a screen: **`/admin/curation`**, for whoever is in `private.admins` (everyone else gets "not found"). Each candidate shows the creator's words, their source, any code, and a list to put it in; Approve publishes it, Reject drops it. To make someone an admin, as the database's owner:

```sql
insert into private.admins (profile_id) select id from public.profiles where username = '…';
```

**Whole passages (since `20261213010000_always_whole_passage.sql`).** There is no switch and nothing to press. Approving publishes the candidate's `raw_excerpt` (its section, up to `deal_from`), or the short quote when no stored section holds it; the review field on the screen can still shorten it. Storing an issue on the Sources tab brings every review published from it up to date. So `raw_excerpt` is what a visitor reads. A session does not type whole sections of someone's newsletter into it: the passages come from the export, stored on the Sources tab.

By SQL, when a session does it on his word (`approve_candidate` is the function the screen calls underneath):

```sql
select approve_candidate(:candidate, :list, 'vini');                 -- a new product
select approve_candidate(:candidate, :list, 'vini', :product);      -- replace an existing product's review (merge)
select reject_candidate(:candidate, 'vini', 'why');
```

## 6. Pictures

Approving on the screen also gives the product its pictures: the app reads the candidate's `product_url` the way it reads a creator's pasted link, copies the first six pictures and the brand's logo into storage, and saves them (`seed_set_pictures`). So a candidate should carry the address of the product's own page, not of a search or an article. A candidate without one, or whose page cannot be read (Amazon often), is approved without a picture; approving by SQL never fetches any.

The files sit in the approving admin's own storage folder. Deleting that admin's account would empty the folder and take the curated products' pictures with it.

## Not built yet

- The rest of the newsletter backfill: the first run took 22 candidates from the 2026 issues; 2020 to 2025 and the remaining 2026 sections (books under "What I'm reading", apps) are untouched. It starts with Vini storing the export on the Sources tab.
- The same upload for podcast transcripts and web pages: the reader only knows the newsletter export's shape.
- The weekly run as a scheduled Claude task (and its entry in the Automations Registry).
- The database fetching sources itself (`http` extension), which would make the weekly run independent of Vini's computer.
- A way to add or change pictures on an approved curated product afterwards; the claim flow.
