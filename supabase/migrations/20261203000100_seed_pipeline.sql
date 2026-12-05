-- Seed pipeline (favolist/seed-pipeline.md): curated profiles built from a
-- creator's own public output, starting with Tim Ferriss.
--
--   sources     what was read (a newsletter issue, a podcast transcript, a web page), kept whole
--   candidates  the approval queue: what the extraction proposes
--   approve_candidate()  the only door from the queue to the public tables
--
-- The rules of the pipeline that live here, where no script can skip them:
--   * Every review is the creator's own words. A candidate's quote must be
--     found, word for word, in the text of its source, and may not be longer
--     than 80 words. Anything else is refused on insert. (On a curated
--     profile the quote is what shows as the review. It is short on purpose:
--     it is someone else's published text, quoted with its source, not
--     republished. A quote is never cut to fit: a cut quote would no longer
--     be what was said, so one that is too long is refused and fewer whole
--     sentences are chosen instead. For a few hours on 3 Dec the limit was
--     600 characters; Vini, 5 Dec: back to 80 words.)
--   * Nothing publishes without a human. sources and candidates are closed to
--     the API entirely; approving is a function only the project's owner can call.
--   * Curated is labelled. A curated profile carries curation_status and the
--     sentence the profile header shows.
--   * A code is current while its sources keep mentioning it. Codes carry
--     when they were last seen; refresh_code_status() applies the 6 / 12 week rule.
--
-- Changed from the Oct draft of this migration, after the real schema existed:
--   * profiles.id already allows a profile without a sign-in, and
--     referral_codes already has `link`: both checks the spec asked for pass.
--   * referral_codes.type is called `kind`, like sources.kind and notifications.kind.
--   * A review carries its source's title, address and date itself. The public
--     may not read `sources` (it holds whole newsletters and transcripts), and
--     the source line under a review needs exactly these three.

-- ---------------------------------------------------------------------------
-- Curated profiles
-- ---------------------------------------------------------------------------
create type public.curation_status as enum ('claimed', 'curated', 'invited');

alter table public.profiles
  add column curation_status public.curation_status not null default 'claimed',
  add column curated_note text;   -- "Curated by Favolist from Tim's public newsletter and podcast · not yet claimed"

-- Only a profile without a sign-in can be curated or invited, and a curated one says so.
alter table public.profiles add constraint profiles_curated_has_no_sign_in
  check (curation_status = 'claimed' or auth_user_id is null);
alter table public.profiles add constraint profiles_curated_is_labelled
  check (curation_status <> 'curated' or length(btrim(coalesce(curated_note, ''))) > 0);

grant select (curation_status, curated_note) on public.profiles to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Sources and the approval queue
-- ---------------------------------------------------------------------------
create type public.source_kind as enum ('newsletter', 'podcast', 'web');

create table public.sources (
  id            uuid primary key default gen_random_uuid(),
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  kind          public.source_kind not null,
  title         text not null,              -- "5-Bullet Friday" / "The Tim Ferriss Show #812"
  url           text,                       -- where a reader can find it; null for an email with no public copy
  published_at  timestamptz,
  external_id   text not null,              -- message id / episode guid / page address
  fetched_at    timestamptz not null default now(),
  raw_text      text not null,              -- the whole text, as read; never shown
  unique (profile_id, kind, external_id)
);

create type public.candidate_status as enum ('pending', 'approved', 'rejected', 'merged');
create type public.candidate_speaker as enum ('creator', 'guest', 'sponsor_read');
create type public.item_kind as enum ('physical', 'book', 'app', 'saas', 'supplement', 'media', 'other');

create table public.candidates (
  id                  uuid primary key default gen_random_uuid(),
  profile_id          uuid not null references public.profiles (id) on delete cascade,
  source_id           uuid not null references public.sources (id) on delete cascade,
  status              public.candidate_status not null default 'pending',
  product_name        text not null check (length(btrim(product_name)) > 0),
  brand               text,
  product_url         text,
  category            text,                 -- which of the creator's lists it belongs in: "Books", "Gadgets"
  item_kind           public.item_kind not null default 'other',
  speaker             public.candidate_speaker not null,
  quote               text not null,        -- word for word, one to three adjacent sentences, at most 80 words
  raw_excerpt         text,                 -- up to 500 words around it, for whoever approves; never shown
  quote_start_hint    text,                 -- "bullet 3" / "41:20"
  code                text,
  code_url            text,
  code_terms          text,                 -- "20% off first order"
  confidence          numeric(3, 2) check (confidence between 0 and 1),
  -- the same product named twice lands on the same key: "AG1 (Athletic Greens)" by AG1 → "ag1 ag1 athletic greens"
  dedupe_key          text generated always as (
    btrim(regexp_replace(lower(coalesce(brand, '') || ' ' || product_name), '[^a-z0-9]+', ' ', 'g'))
  ) stored,
  matched_product_id  uuid references public.products (id) on delete set null,
  created_at          timestamptz not null default now(),
  reviewed_at         timestamptz,
  reviewed_by         text,
  review_note         text
);
create index candidates_queue_idx on public.candidates (profile_id, status, created_at);
create index candidates_dedupe_idx on public.candidates (profile_id, dedupe_key);

-- Closed to the API: row-level security on, and no policy. Only the project's
-- owner (the dashboard, the SQL editor, a service key) reads or writes them.
alter table public.sources    enable row level security;
alter table public.candidates enable row level security;
revoke all on public.sources, public.candidates from anon, authenticated;

-- ---------------------------------------------------------------------------
-- The word-for-word rule
-- ---------------------------------------------------------------------------

-- Text as compared: curly quotes straightened, every run of whitespace
-- (non-breaking spaces included) one space. Nothing else is forgiven: not
-- case, not punctuation, not a changed word.
create function private.fold_text(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    translate(t, U&'\2018\2019\201A\201B\201C\201D\201E\201F\00A0\2007\202F', '''''''''""""   '),
    '\s+', ' ', 'g'));
$$;

create function private.check_candidate_quote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  source_text text;
  source_profile uuid;
  folded text := private.fold_text(new.quote);
begin
  select s.raw_text, s.profile_id into source_text, source_profile from public.sources s where s.id = new.source_id;
  if source_profile is distinct from new.profile_id then
    raise exception 'candidate and source belong to different profiles';
  end if;
  if folded = '' then
    raise exception 'a candidate needs a quote';
  end if;
  if array_length(regexp_split_to_array(folded, ' '), 1) > 80 then
    raise exception 'quote is longer than 80 words';
  end if;
  if position(folded in private.fold_text(source_text)) = 0 then
    raise exception 'quote is not word for word in its source';
  end if;
  return new;
end;
$$;
create trigger candidates_check_quote before insert or update of quote, source_id, profile_id on public.candidates
  for each row execute function private.check_candidate_quote();

-- ---------------------------------------------------------------------------
-- Reviews say where they come from; codes say when they were last seen
-- ---------------------------------------------------------------------------
alter table public.reviews
  add column is_verbatim         boolean not null default false,   -- a quotation from a source, not written or spoken on Favolist
  add column source_id           uuid references public.sources (id) on delete set null,
  add column source_title        text,
  add column source_url          text,
  add column source_published_at timestamptz,
  add column quote_start_hint    text;

create type public.referral_kind as enum ('personal', 'sponsor');

alter table public.referral_codes
  add column kind                 public.referral_kind not null default 'personal',
  add column first_seen_at        timestamptz,
  add column last_seen_at         timestamptz,      -- null for a code its creator typed in: the freshness rule leaves those alone
  add column last_seen_source_id  uuid references public.sources (id) on delete set null,
  add column last_checked_at      timestamptz,
  add column check_result         jsonb;            -- { "url_ok": true, "discount_mentioned": true, "http_status": 200 }

-- "Seen again." Several sponsors share one code string (TIM), so a code is
-- (product, code): `product_hint` narrows the match to products whose name,
-- brand or code link contains it. Returns how many codes were refreshed. A
-- stale or expired code that is seen again is active again; a retired one stays retired.
create function public.touch_code(target_profile uuid, seen_code text, seen_in uuid, product_hint text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  seen_at timestamptz;
  touched integer;
begin
  select coalesce(s.published_at, s.fetched_at) into seen_at
  from public.sources s where s.id = seen_in and s.profile_id = target_profile;
  if seen_at is null then
    raise exception 'source % is not one of profile %', seen_in, target_profile;
  end if;

  update public.referral_codes rc
  set last_seen_at = greatest(coalesce(rc.last_seen_at, seen_at), seen_at),
      first_seen_at = least(coalesce(rc.first_seen_at, seen_at), seen_at),
      last_seen_source_id = case when rc.last_seen_at is null or seen_at >= rc.last_seen_at then seen_in else rc.last_seen_source_id end,
      status = case when rc.status::text = 'retired' then rc.status else 'active'::public.referral_status end
  from public.products p
  where p.id = rc.product_id
    and p.owner_id = target_profile
    and upper(rc.code) = upper(btrim(seen_code))
    and (
      product_hint is null
      or p.name ilike '%' || product_hint || '%'
      or p.brand ilike '%' || product_hint || '%'
      or rc.link ilike '%' || product_hint || '%'
    );
  get diagnostics touched = row_count;
  return touched;
end;
$$;

-- The 6 / 12 week rule, for codes that have a last-seen date: seen within six
-- weeks → active; six to twelve → stale; longer → expired. Retired stays
-- retired. Returns how many codes changed.
create function public.refresh_code_status(as_of timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  changed integer;
begin
  update public.referral_codes rc
  set status = fresh.status
  from (
    select c.product_id,
           (case when c.last_seen_at >= as_of - interval '6 weeks' then 'active'
                 when c.last_seen_at >= as_of - interval '12 weeks' then 'stale'
                 else 'expired' end)::public.referral_status as status
    from public.referral_codes c
    where c.last_seen_at is not null and c.status::text <> 'retired'
  ) fresh
  where fresh.product_id = rc.product_id and rc.status is distinct from fresh.status;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approval: the only path from the queue to the public tables
-- ---------------------------------------------------------------------------

-- "Everyday Sling 6L" → "everyday-sling-6l", and "-2", "-3" when the list already has one.
create function private.free_product_slug(target_list uuid, product_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  base text := left(btrim(regexp_replace(lower(product_name), '[^a-z0-9]+', '-', 'g'), '-'), 70);
  free_slug text;
  n integer := 1;
begin
  if base = '' then base := 'product'; end if;
  free_slug := base;
  while exists (select 1 from public.products p where p.list_id = target_list and p.slug = free_slug) loop
    n := n + 1;
    free_slug := base || '-' || n;
  end loop;
  return free_slug;
end;
$$;

-- Approves one pending candidate into `target_list` and returns the product's id.
--   * A new product, or (when `into_product` is given) an existing one of the
--     same profile, whose review is then replaced by this quote: status 'merged'.
--   * The review is the quote, marked verbatim, published at once, with its source.
--   * A code on the candidate becomes the product's code; a sponsor read makes it a sponsor code.
-- A guest's words never become the host's review: those candidates are refused here.
create function public.approve_candidate(candidate uuid, target_list uuid, reviewer text default null, into_product uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.candidates;
  s public.sources;
  product uuid;
  seen_at timestamptz;
begin
  select * into c from public.candidates where id = candidate for update;
  if c.id is null then raise exception 'no such candidate'; end if;
  if c.status <> 'pending' then raise exception 'candidate is already %', c.status; end if;
  if c.speaker = 'guest' then raise exception 'a guest''s words are not the creator''s review'; end if;
  -- Once a creator has claimed their profile, what is on it is theirs to write.
  if exists (select 1 from public.profiles p where p.id = c.profile_id and p.curation_status = 'claimed') then
    raise exception 'this profile has been claimed by its creator; the pipeline no longer publishes to it';
  end if;
  if not exists (select 1 from public.lists l where l.id = target_list and l.owner_id = c.profile_id) then
    raise exception 'the list is not one of this profile''s';
  end if;

  select * into s from public.sources where id = c.source_id;
  seen_at := coalesce(s.published_at, s.fetched_at);

  if into_product is not null then
    if not exists (select 1 from public.products p where p.id = into_product and p.owner_id = c.profile_id) then
      raise exception 'the product is not one of this profile''s';
    end if;
    product := into_product;
  else
    insert into public.products (list_id, owner_id, name, brand, source_url, source_domain, slug, position)
    values (
      target_list, c.profile_id, btrim(c.product_name), nullif(btrim(c.brand), ''), c.product_url,
      nullif(regexp_replace(substring(c.product_url from '^[a-z]+://([^/?#]+)'), '^www\.', ''), ''),
      private.free_product_slug(target_list, c.product_name),
      coalesce((select max(p.position) + 1 from public.products p where p.list_id = target_list), 0)
    )
    returning id into product;
  end if;

  insert into public.reviews (product_id, body_text, is_verbatim, published_at, source_id, source_title, source_url, source_published_at, quote_start_hint)
  values (product, btrim(c.quote), true, now(), s.id, s.title, s.url, s.published_at, c.quote_start_hint)
  on conflict (product_id) do update
    set body_text = excluded.body_text, is_verbatim = true, tidied = false, raw_transcript = null, audio_url = null,
        published_at = coalesce(public.reviews.published_at, excluded.published_at),
        source_id = excluded.source_id, source_title = excluded.source_title, source_url = excluded.source_url,
        source_published_at = excluded.source_published_at, quote_start_hint = excluded.quote_start_hint;

  if nullif(btrim(c.code), '') is not null or nullif(btrim(c.code_url), '') is not null then
    insert into public.referral_codes (product_id, code, link, benefit_text, kind, status, first_seen_at, last_seen_at, last_seen_source_id)
    values (
      product, nullif(btrim(c.code), ''), nullif(btrim(c.code_url), ''), nullif(btrim(c.code_terms), ''),
      (case when c.speaker = 'sponsor_read' then 'sponsor' else 'personal' end)::public.referral_kind,
      'active', seen_at, seen_at, s.id
    )
    on conflict (product_id) do update
      set code = excluded.code, link = excluded.link, benefit_text = coalesce(excluded.benefit_text, public.referral_codes.benefit_text),
          kind = excluded.kind,
          status = case when public.referral_codes.status::text = 'retired' then public.referral_codes.status else excluded.status end,
          first_seen_at = least(coalesce(public.referral_codes.first_seen_at, excluded.first_seen_at), excluded.first_seen_at),
          last_seen_at = greatest(coalesce(public.referral_codes.last_seen_at, excluded.last_seen_at), excluded.last_seen_at),
          last_seen_source_id = excluded.last_seen_source_id;
  end if;

  update public.candidates
  set status = (case when into_product is null then 'approved' else 'merged' end)::public.candidate_status,
      matched_product_id = product, reviewed_at = now(), reviewed_by = reviewer
  where id = c.id;

  return product;
end;
$$;

create function public.reject_candidate(candidate uuid, reviewer text default null, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.candidates
  set status = 'rejected', reviewed_at = now(), reviewed_by = reviewer, review_note = note
  where id = candidate and status = 'pending';
  if not found then raise exception 'no pending candidate with that id'; end if;
end;
$$;

-- None of these is for visitors or signed-in creators.
revoke execute on function public.touch_code(uuid, text, uuid, text) from public, anon, authenticated;
revoke execute on function public.refresh_code_status(timestamptz) from public, anon, authenticated;
revoke execute on function public.approve_candidate(uuid, uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.reject_candidate(uuid, text, text) from public, anon, authenticated;
