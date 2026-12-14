-- One product, every issue it was recommended in (Vini, 14 Dec 2026: "if
-- there are duplicates, and they're not sponsored products but mentioned from
-- his own will, maybe we can cite both the sources where they were listed").
--
-- A creator comes back to things they like: Tim Ferriss recommends "Draft
-- No. 4" in 2020 and again in 2024. That is one product on the page, not two,
-- and the second mention is worth showing: "From 5-Bullet Friday, 16 Aug 2024
-- · also 18 Sep 2020".
--
--   * reviews.also_sources: the other sources that recommend this product,
--     newest first, each {source_id, title, url, published_at}. Copied onto
--     the review like its own source, because visitors may not read `sources`.
--   * The review itself is the newest mention's passage. An older mention
--     approved later is added as a source and leaves the words alone; a newer
--     one takes over the review and the old source moves to also_sources.
--   * Approving a candidate whose product is already on the profile (same
--     brand and name, by the candidate's dedupe_key) joins that product by
--     itself, so "Approve all" never makes a second copy. Only for the
--     creator's own mentions: a sponsor's read is never cited as a second
--     recommendation, and is approved as before.

alter table public.reviews add column also_sources jsonb not null default '[]'::jsonb;

create function private.sorted_mentions(mentions jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(e order by (e->>'published_at')::timestamptz desc nulls last), '[]'::jsonb)
  from jsonb_array_elements(mentions) e
$$;

create or replace function public.approve_candidate(candidate uuid, target_list uuid, reviewer text default null, into_product uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  c public.candidates;
  s public.sources;
  product uuid;
  seen_at timestamptz;
  joined boolean := false;
  old public.reviews;
  mention jsonb;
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

  -- The creator's own second mention of a product already here joins it.
  if into_product is null and c.speaker = 'creator' then
    select k.matched_product_id into into_product
    from public.candidates k
    join public.products p on p.id = k.matched_product_id
    where k.profile_id = c.profile_id and k.dedupe_key = c.dedupe_key and k.id <> c.id
      and k.status in ('approved', 'merged')
    order by k.reviewed_at desc nulls last
    limit 1;
  end if;

  if into_product is not null then
    if not exists (select 1 from public.products p where p.id = into_product and p.owner_id = c.profile_id) then
      raise exception 'the product is not one of this profile''s';
    end if;
    product := into_product;
    joined := true;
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

  select * into old from public.reviews r where r.product_id = product;

  if joined and old.product_id is not null and old.source_id is not null and old.source_id <> s.id
     and coalesce(old.source_published_at, '-infinity') >= coalesce(s.published_at, '-infinity') then
    -- An older mention: the review keeps the newer words and gains this source.
    mention := jsonb_build_object('source_id', s.id, 'title', s.title, 'url', s.url, 'published_at', s.published_at);
    update public.reviews r
    set also_sources = private.sorted_mentions(
      (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(r.also_sources) e where e->>'source_id' <> s.id::text) || mention)
    where r.product_id = product;
  else
    -- The first mention, or a newer one: its words are the review, and the source it replaces is kept as "also".
    mention := case when joined and old.product_id is not null and old.source_id is not null and old.source_id <> s.id
      then jsonb_build_object('source_id', old.source_id, 'title', old.source_title, 'url', old.source_url, 'published_at', old.source_published_at) end;
    insert into public.reviews (product_id, body_text, is_verbatim, published_at, source_id, source_title, source_url, source_published_at, quote_start_hint)
    values (product, btrim(c.quote), true, now(), s.id, s.title, s.url, s.published_at, c.quote_start_hint)
    on conflict (product_id) do update
      set body_text = excluded.body_text, is_verbatim = true, tidied = false, raw_transcript = null, audio_url = null,
          published_at = coalesce(public.reviews.published_at, excluded.published_at),
          source_id = excluded.source_id, source_title = excluded.source_title, source_url = excluded.source_url,
          source_published_at = excluded.source_published_at, quote_start_hint = excluded.quote_start_hint,
          also_sources = private.sorted_mentions(
            (select coalesce(jsonb_agg(e), '[]'::jsonb) from jsonb_array_elements(public.reviews.also_sources) e where e->>'source_id' <> excluded.source_id::text)
            || coalesce(mention, '[]'::jsonb));
  end if;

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
  set status = (case when joined then 'merged' else 'approved' end)::public.candidate_status,
      matched_product_id = product, reviewed_at = now(), reviewed_by = reviewer
  where id = c.id;

  return product;
end;
$$;
