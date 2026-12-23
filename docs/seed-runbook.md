# Seeding a curated profile — the runbook

How a creator's profile is built from their own public output, step by step, by a Claude session with the Supabase connector. No n8n, no paid API: the reading and extracting are done by the session, and the database refuses anything that breaks the rules. The why is in the project doc `favolist/seed-pipeline.md`; the tables and functions are in `supabase/migrations/20261203000100_seed_pipeline.sql`; the rules are tested in `tests/database.test.ts`.

Every migration up to `20261214000000_more_mentions.sql` is applied to the live project; `20261224000000_transcripts.sql` waits for Vini's word.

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
  (:profile, 'Books', 'books', 0), (:profile, 'Food & drink', 'food-drink', 1),
  (:profile, 'Kitchen & coffee', 'kitchen-coffee', 2), (:profile, 'Supplements', 'supplements', 3),
  (:profile, 'Fitness & recovery', 'fitness-recovery', 4), (:profile, 'Home & sleep', 'home-sleep', 5),
  (:profile, 'Outdoors & clothing', 'outdoors-clothing', 6), (:profile, 'Tech & audio', 'tech-audio', 7),
  (:profile, 'Apps & software', 'apps-software', 8), (:profile, 'Games & fun', 'games-fun', 9);
```

**The ten categories** (Vini, 15 Dec 2026, chosen once Tim's page passed 200 products; the first seven had become lopsided, with "Gadgets" a catch-all). Start a new creator from the same ten and drop what stays empty. What goes where: consumables in Food & drink, the tools that make them in Kitchen & coffee; pills, powders and drink mixes in Supplements; training and bodywork tools in Fitness & recovery; bed, air, grooming, pets and things for the house in Home & sleep; anything worn or carried outdoors in Outdoors & clothing; microphones, headphones, chargers and desk gear in Tech & audio; board games, puzzles and toys in Games & fun. A candidate's `category` must be one of the list names exactly: the Waiting screen preselects the list called the same. Moving a product afterwards is `update products set list_id = …` (there is no screen for it on Published yet), and its address changes with its list.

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

**Transcripts: the same upload (since `20261224000000_transcripts.sql`).** For a creator who speaks rather than writes. One Markdown file holds many recordings, each under `## 14 March 2026 — <show> — <title>`, then `- **Link:** https://…` (the source line links to it), optionally `- **Kind:** podcast`, then the transcript. Rules (`src/lib/seed/transcripts.ts`):

- Timestamps alone on a line are dropped, so YouTube's "Show transcript" text can be pasted as copied. Captions then run on as one paragraph; text without such timestamps keeps its paragraphs, so write a conversation one speaker's turn to a paragraph (`**Lex Fridman** (00:12:34): words…`).
- Sections: `- **Chapter:** 3:26 Recovery` lines above a timed transcript, or `### 12:34 Title` lines inside the text; without either, one section called "Transcript". At most 200 sections and 400,000 characters per recording; a file can hold any number.
- A review's source line names the recording's title.
- **Always set `raw_excerpt` for a candidate from a transcript**: the item's own stretch, cut out of the section by SQL between two markers, without the speaker's label. Left empty, the database would fill in the whole chapter.
- A transcript that a candidate was taken from is never replaced: storing the file again leaves it, so new recordings can be added to the same file.
- The text comes from the admin's file. A session does not type transcripts into the database.
- YouTube asks a cloud session to prove it is not a bot, and that is not to be worked around. Video descriptions (product links, often the creator's own affiliate links, chapters) do load, and name the products.
- Captions made by a machine mishear names. The word-for-word rule keeps such a slip, so prefer a stretch without one.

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
- A book's `brand` is its author and is never shown in the badge: Amazon's mark for a book linked to Amazon, no badge otherwise (`chipOf`, `src/lib/shop-mark.ts`). Nothing to do at extraction except keep the author out of `product_name`.
- `speaker`: `sponsor_read` for anything in a sponsorship segment, however it is phrased; `guest` for the guest; `creator` only for the host outside sponsor segments.
- `deal_from` (since `20261213000000_deal_out_of_review.sql`; Vini, 13 Dec: the deal belongs in the deal, not in the review): for a `sponsor_read` whose passage ends in an offer (a code, a discount, "go to …/tim", a date it runs to), the first three to six words of the offer exactly as the source has them, e.g. `Go to EightSleep.com/Tim`. The passage a review may show then ends before those words; everything before stays word for word. Choose the first sentence that is offer rather than reason, and put the offer itself in `code`, `code_url` and `code_terms` as before. A marker that is not the source's own words is refused. Leave it empty when a sponsor's passage has no offer.
- `code`, `code_url`, `code_terms` only when the source states them; copy exactly.
- `category`: which of the creator's lists it belongs in. `confidence` below 0.6 is still inserted; it is the approver's cue.
- Return nothing rather than guess.
- **What was left out on purpose in the 2020 to 2026 backfill**, and should be again: articles, essays, podcasts, films and music; people, charities and events; tips and recipes; things he says he is only looking into; giveaways (the passage is about the giveaway); an item whose section is only the shop's description with no word of his own; his own products (the Coyote game); a sponsor whose read has no first-person sentence (Incogni, Gusto, Harbor).

```sql
insert into candidates (profile_id, source_id, product_name, brand, product_url, category, item_kind,
                        speaker, quote, raw_excerpt, quote_start_hint, code, code_url, code_terms, confidence)
values (…);
```

**How the backfill was done (14 Dec 2026, 189 candidates in one session).** The quote is never typed: it is cut out of the stored section by SQL between two markers, so it cannot differ from the source.

1. List a year's sections, with each link's address replaced by a mark so the text can be read: sections where `likely_product`, or the body has an Amazon address, or the body opens with a bold name and a link (`^\*\*[^*“”]+\*\*\s*\(https?://`), leaving out `Introduction`, `P.S.` and headings that say quote, article, podcast, video and the like. In the 2020 and 2021 issues a heading ends in a dash.
2. Choose the items by the rules above. For each, pick a start marker and an end marker: a few words of his own sentence(s) saying why. A marker must not run across a link (the address sits inside the text there); the cut may contain links.
3. Insert from a `values` list of (first 8 characters of the source id, heading prefix, name, brand, category, kind, speaker, start marker, end marker, deal marker, confidence, own-paragraph flag): join it to `sources` and `source_sections`, take `substring(body from <start> for <end>)` as the quote, the first link of the section as `product_url`, and have the same statement answer how many were wanted and how many went in, with the body of each miss.
4. In a section that holds several products, set `raw_excerpt` to the item's own paragraph (the one the start marker is in); otherwise leave it to the database.
5. **Sponsors** come from the `P.S.` of their most recent issue, once each, `speaker = 'sponsor_read'`, `raw_excerpt` the paragraph where he speaks for himself, `deal_from` the first words of the offer, `product_url` the first link of the section.
6. Afterwards check the queue: the same `dedupe_key` twice (make a repeat's name and brand match the first mention's, see below), two candidates with one address, a passage that still holds "code", "% off" or "offer" (set `deal_from`), a candidate with no address or no passage.

Through the Supabase connector, inserts and updates run at once; a `delete` and anything that alters a table makes Supabase ask Vini to confirm on his screen within a minute, which has only worked from his computer, not his phone.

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

Approving on the screen also gives the product its pictures: the app reads the candidate's `product_url` the way it reads a creator's pasted link, copies up to ten pictures (the shop's own gallery first, its sharing picture last) and the brand's logo into storage, and saves them (`seed_set_pictures`). So a candidate should carry the address of the product's own page, not of a search or an article. A candidate without one, or whose page cannot be read (Amazon often), is approved without a picture; approving by SQL never fetches any.

The files sit in the approving admin's own storage folder. Deleting that admin's account would empty the folder and take the curated products' pictures with it.

## What needs Vini's word

Merging a pull request, applying a migration to the live project, changing live data (products, lists, reviews), and anything that costs money. Ask once, with everything batched, and carry on with the rest. Filling the Waiting queue is not public and needs no asking once he has said to seed a creator; approving is his, on the screen.

## Where it stands (16 Dec 2026)

Tim Ferriss: all 344 issues of 5-Bullet Friday, 2020 to 2026, are stored with links and emphasis; 211 candidates were approved into 207 products across the ten categories (four are second mentions that joined their product). The queue is empty.

## Not built yet

- New issues as they arrive: the same export and upload, then step 3 for the new sections only.
- The same upload for web pages (the blog's gift guides): the readers know the newsletter export and transcripts.
- The weekly run as a scheduled Claude task (and its entry in the Automations Registry).
- The database fetching sources itself (`http` extension), which would make the weekly run independent of Vini's computer.
- Moving a product to another list from the Published tab; the claim flow.
