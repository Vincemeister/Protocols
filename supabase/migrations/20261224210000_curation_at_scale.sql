-- The curation queue at the size it now has (24 Dec 2026): about 950
-- candidates for fourteen creators, on screens and functions made for twenty
-- of one creator's.
--
--   * Two notes on a candidate, written by whoever extracted it and read by
--     whoever approves it, never shown publicly:
--       doubt  why a person should look before this goes on a profile
--              ("Exact model is our guess"). Approving in bulk leaves these.
--       tie    what the creator has to do with the maker ("Invested in the
--              company"). Does not hold anything back; it is there to be seen.
--   * The screens read one creator at a time, with the counts for all of them
--     from seed_overview(). (The API hands out at most 1,000 rows per call;
--     the old seed_queue() was about to be cut off without a word.)
--   * Many candidates approved in one call. One that is refused does not stop
--     the others. Deals approved here are given their age at once
--     (refresh_code_status()'s rule, for these products only), so an offer
--     from 2023 never shows as current.
--   * A rejection can be undone; a published product can be moved to another
--     list, or taken back to Waiting.
--   * A curated profile can be shown to everyone, or hidden.
--   * What the screens need of a product on a profile that is still hidden is
--     read here: row-level security hides those rows from the admin as from
--     anyone else.
--
-- What a creator asked for (20261224200100_page_requests.sql) holds here too:
-- a product they had taken down is not listed as published and cannot be
-- taken back to Waiting, and a page set to short quotes offers no longer passage.
--
-- Everything answers to an admin only and stops at a claimed profile, as
-- before. The functions this replaces stay in place, so the app that is live
-- now keeps working when this is applied before the new one.

alter table public.candidates
  add column doubt text check (length(doubt) <= 300),
  add column tie   text check (length(tie) <= 300);

create function private.must_be_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
end;
$$;

-- Every profile the pipeline publishes to, with what is waiting and what is published.
create function public.seed_overview() returns table (
  profile_id uuid, username text, display_name text, avatar_url text, is_public boolean,
  waiting integer, products integer, sponsors integer, ties integer, to_check integer,
  published integer, without_pictures integer
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username::text, p.display_name, p.avatar_url, p.is_public,
         coalesce(w.waiting, 0), coalesce(w.products, 0), coalesce(w.sponsors, 0), coalesce(w.ties, 0), coalesce(w.to_check, 0),
         coalesce(d.published, 0), coalesce(d.without_pictures, 0)
  from public.profiles p
  left join lateral (
    select count(*)::integer as waiting, count(distinct c.dedupe_key)::integer as products,
           (count(*) filter (where c.speaker = 'sponsor_read'))::integer as sponsors,
           (count(*) filter (where c.tie is not null))::integer as ties,
           (count(*) filter (where c.doubt is not null or c.confidence < 0.6))::integer as to_check
    from public.candidates c where c.profile_id = p.id and c.status = 'pending' and c.speaker <> 'guest'
  ) w on true
  left join lateral (
    select count(*)::integer as published,
           (count(*) filter (where cardinality(coalesce(pr.image_urls, '{}')) = 0))::integer as without_pictures
    from public.products pr join public.reviews r on r.product_id = pr.id
    where pr.owner_id = p.id and r.is_verbatim and not private.asked_down(pr.id, p.id)
  ) d on true
  where private.is_admin() and p.curation_status = 'curated'
  order by p.display_name;
$$;

-- What waits for one creator, list by list in the profile's own order.
create function public.seed_waiting(who text) returns table (
  id uuid, profile_id uuid, username text, display_name text,
  product_name text, brand text, product_url text, category text, book boolean, speaker text,
  quote text, passage text, quote_start_hint text, code text, code_url text, code_terms text, confidence numeric,
  doubt text, tie text, same_as text, on_profile boolean,
  source_title text, source_url text, source_published_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.profile_id, p.username::text, p.display_name,
         c.product_name, c.brand, c.product_url, c.category, c.item_kind = 'book', c.speaker::text,
         c.quote, case when not private.quotes_only(c.profile_id) then c.raw_excerpt end, c.quote_start_hint, c.code, c.code_url, c.code_terms, c.confidence,
         c.doubt, c.tie, c.dedupe_key,
         -- the creator's own second mention of a product already here joins it (approve_candidate)
         c.speaker = 'creator' and exists (
           select 1 from public.candidates k
           where k.profile_id = c.profile_id and k.dedupe_key = c.dedupe_key and k.status in ('approved', 'merged') and k.matched_product_id is not null
         ),
         s.title, s.url, s.published_at
  from public.candidates c
  join public.profiles p on p.id = c.profile_id
  join public.sources s on s.id = c.source_id
  left join public.lists l on l.owner_id = p.id and lower(l.name) = lower(c.category)
  where private.is_admin() and p.username::text = lower(who) and c.status = 'pending' and c.speaker <> 'guest'
  order by l.position nulls last, l.name, lower(c.product_name), s.published_at desc nulls last;
$$;

-- What the pipeline has published for one creator, newest approval first, with its pictures.
create function public.seed_published_of(who text) returns table (
  product_id uuid, username text, display_name text, list_id uuid, list_name text, product_name text, brand text,
  product_url text, image_urls text[], logo_url text, badge text, book boolean,
  review text, passage text, source_title text, source_url text, source_published_at timestamptz, matched boolean
)
language sql stable security definer set search_path = '' as $$
  select pr.id, p.username::text, p.display_name, l.id, l.name, pr.name, pr.brand,
         pr.source_url, coalesce(pr.image_urls, '{}'),
         -- the badge as the public page shows it (src/lib/brands/public.ts has the same rule)
         case when pr.brand_id is null then pr.brand_logo_url
              when pr.show_brand_logo then coalesce(b.logo_url, pr.brand_logo_url) end,
         b.badge, pr.brand is not null and pr.brand_id is null,
         r.body_text, case when not private.quotes_only(p.id) then c.raw_excerpt end, r.source_title, r.source_url, r.source_published_at,
         private.section_of(r.source_id, coalesce(c.short_quote, r.body_text)) is not null
  from public.reviews r
  join public.products pr on pr.id = r.product_id
  join public.profiles p on p.id = pr.owner_id
  join public.lists l on l.id = pr.list_id
  left join public.brands b on b.id = pr.brand_id
  join lateral (
    select c.raw_excerpt, c.short_quote, c.reviewed_at from public.candidates c
    where c.matched_product_id = pr.id and c.source_id = r.source_id and c.status in ('approved', 'merged')
    order by c.reviewed_at desc nulls last limit 1
  ) c on true
  where private.is_admin() and p.username::text = lower(who) and r.is_verbatim and p.curation_status <> 'claimed' and not private.asked_down(pr.id, p.id)
  order by l.position, l.name, lower(pr.name);
$$;

-- One product as the picture fetching needs it.
create function public.seed_product(product uuid) returns table (source_url text, image_urls text[], needs_logo boolean)
language sql stable security definer set search_path = '' as $$
  select pr.source_url, coalesce(pr.image_urls, '{}'),
         b.id is not null and pr.show_brand_logo and b.logo_url is null and pr.brand_logo_url is null
  from public.products pr join public.profiles p on p.id = pr.owner_id left join public.brands b on b.id = pr.brand_id
  where private.is_admin() and pr.id = product and p.curation_status <> 'claimed';
$$;

-- Approve many: [{"candidate": …, "list": …, "review": … or null}, …], in the
-- order given. Answers one row each: the product, or why not.
create function public.seed_approve_many(items jsonb) returns table (candidate uuid, product uuid, problem text)
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  made uuid[] := '{}';
begin
  perform private.must_be_admin();
  if jsonb_typeof(items) is distinct from 'array' then raise exception 'nothing to approve'; end if;
  if jsonb_array_length(items) > 50 then raise exception 'at most 50 at a time'; end if;
  for item in select value from jsonb_array_elements(items) loop
    candidate := (item ->> 'candidate')::uuid;
    product := null;
    problem := null;
    -- Its own block: a refusal undoes this one only.
    begin
      product := public.seed_approve(candidate, (item ->> 'list')::uuid, null, item ->> 'review');
      made := made || product;
    exception when others then
      product := null;
      problem := sqlerrm;
    end;
    return next;
  end loop;

  update public.referral_codes rc
  set status = (case when rc.last_seen_at >= now() - interval '6 weeks' then 'active'
                     when rc.last_seen_at >= now() - interval '12 weeks' then 'stale'
                     else 'expired' end)::public.referral_status
  where rc.product_id = any (made) and rc.last_seen_at is not null and rc.status::text <> 'retired';
end;
$$;

-- A rejection taken back: it waits again.
create function public.seed_restore(candidate uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must_be_admin();
  update public.candidates c set status = 'pending', reviewed_at = null, reviewed_by = null, review_note = null
  where c.id = candidate and c.status = 'rejected'
    and exists (select 1 from public.profiles p where p.id = c.profile_id and p.curation_status <> 'claimed');
  if not found then raise exception 'no rejected candidate with that id'; end if;
end;
$$;

-- A published product into another of its profile's lists, at the end. It
-- keeps the last part of its address unless that list already has one like it.
create function public.seed_move(product uuid, target_list uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pr public.products;
begin
  perform private.must_be_admin();
  select x.* into pr from public.products x join public.profiles p on p.id = x.owner_id
  where x.id = product and p.curation_status <> 'claimed' for update of x;
  if pr.id is null then raise exception 'not a product the pipeline may change'; end if;
  if not exists (select 1 from public.lists l where l.id = target_list and l.owner_id = pr.owner_id) then
    raise exception 'the list is not one of this profile''s';
  end if;
  if pr.list_id = target_list then return; end if;
  update public.products x
  set list_id = target_list,
      slug = case when exists (select 1 from public.products o where o.list_id = target_list and o.slug = pr.slug)
                  then private.free_product_slug(target_list, pr.name) else pr.slug end,
      position = coalesce((select max(o.position) + 1 from public.products o where o.list_id = target_list), 0)
  where x.id = pr.id;
end;
$$;

-- A published product off its profile; every candidate that made it waits
-- again. Answers the addresses of its stored files that nothing else shows,
-- for the app to remove.
-- Likes and saves go with it. Only a product the pipeline made.
create function public.seed_take_back(product uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  files text[];
begin
  perform private.must_be_admin();
  select array_remove(coalesce(pr.image_urls, '{}') || pr.image_url || pr.brand_logo_url, null) into files
  from public.products pr join public.profiles p on p.id = pr.owner_id
  where pr.id = product and p.curation_status <> 'claimed' and not private.asked_down(pr.id, p.id)
    and exists (select 1 from public.candidates c where c.matched_product_id = pr.id and c.status in ('approved', 'merged'));
  if files is null then raise exception 'not a product the pipeline may change'; end if;
  update public.candidates c
  set status = 'pending', matched_product_id = null, reviewed_at = null, reviewed_by = null
  where c.matched_product_id = product and c.status in ('approved', 'merged');
  delete from public.products pr where pr.id = product;
  -- A file another product still shows is not offered for removal.
  return array(
    select distinct f from unnest(files) f
    where not exists (select 1 from public.products o where o.image_url = f or o.brand_logo_url = f or f = any (o.image_urls))
  );
end;
$$;

-- Show a curated profile to everyone, or hide it again.
create function public.seed_set_public(who text, shown boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must_be_admin();
  update public.profiles p set is_public = shown where p.username::text = lower(who) and p.curation_status = 'curated';
  if not found then raise exception 'not a profile the pipeline publishes to'; end if;
end;
$$;

revoke execute on function
  public.seed_overview(), public.seed_waiting(text), public.seed_published_of(text), public.seed_product(uuid),
  public.seed_approve_many(jsonb), public.seed_restore(uuid), public.seed_move(uuid, uuid), public.seed_take_back(uuid), public.seed_set_public(text, boolean)
from public, anon;
grant execute on function
  public.seed_overview(), public.seed_waiting(text), public.seed_published_of(text), public.seed_product(uuid),
  public.seed_approve_many(jsonb), public.seed_restore(uuid), public.seed_move(uuid, uuid), public.seed_take_back(uuid), public.seed_set_public(text, boolean)
to authenticated;
