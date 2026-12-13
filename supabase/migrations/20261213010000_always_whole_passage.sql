-- No short version, no long version (Vini, 13 Dec 2026: "I don't think we need
-- this short version, long version button stuff at all").
--
-- A curated review is the creator's whole passage about the product (up to
-- the offer, for a sponsor's: 20261213000000_deal_out_of_review.sql). There
-- is no setting and nothing to press:
--
--   * approving publishes the passage, when the candidate has one;
--   * storing an issue on the Sources tab brings every review published from
--     it up to date by itself.
--
-- The extraction still writes a short quote: it is how the candidate's
-- section is found, and what is published when no section holds it.
-- seed_set_whole_passage(), seed_use_passages() and private.seed_settings stay
-- in the database, unused by the app.

-- Approve: a review edited on the screen wins; otherwise the passage, else the quote as it stands.
create or replace function public.seed_approve(candidate uuid, target_list uuid, into_product uuid default null, review text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reviewer text;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select p.username::text into reviewer from public.profiles p where p.auth_user_id = (select auth.uid());
  if nullif(btrim(review), '') is not null then
    update public.candidates c set quote = btrim(review) where c.id = candidate and c.status = 'pending' and c.quote is distinct from btrim(review);
  else
    update public.candidates c set quote = btrim(c.raw_excerpt)
    where c.id = candidate and c.status = 'pending'
      and nullif(btrim(c.raw_excerpt), '') is not null and c.quote is distinct from btrim(c.raw_excerpt);
  end if;
  return public.approve_candidate(candidate, target_list, reviewer, into_product);
end;
$$;

-- Store one issue. As before, and now:
--
--   * An issue already stored is replaced when every candidate taken from it
--     can still be placed: its text as it stands is in the file, or the short
--     quote it was found by is in one of the file's sections. (Before, a
--     review typed from a poorer copy of the issue kept the better copy out.)
--   * Each candidate's passage becomes its section, up to the offer. A
--     published review that was showing the passage shows the new one; so
--     does any text the file no longer has. A review an admin shortened by
--     hand, still word for word in the file, is left alone.
--
-- The answer gains "reviews": how many published reviews changed.
create or replace function public.seed_import_source(
  profile uuid, source_kind text, source_title text, external text, published timestamptz, sections jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  whole text;
  found uuid;
  section_count integer;
  passages integer := 0;
  reviews integer := 0;
  changed integer;
  r record;
  shown boolean;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = profile and p.curation_status <> 'claimed') then
    raise exception 'not a profile the pipeline publishes to';
  end if;
  if nullif(btrim(source_title), '') is null or nullif(btrim(external), '') is null then
    raise exception 'a source needs a title and an id';
  end if;
  if jsonb_typeof(sections) is distinct from 'array' or jsonb_array_length(sections) = 0 then
    raise exception 'a source needs at least one section';
  end if;
  if jsonb_array_length(sections) > 200 then raise exception 'too many sections'; end if;

  select string_agg(btrim(s.value ->> 'heading') || E'\n\n' || btrim(coalesce(s.value ->> 'body', '')), E'\n\n\n' order by s.ordinality)
  into whole
  from jsonb_array_elements(sections) with ordinality s;
  if whole is null or exists (select 1 from jsonb_array_elements(sections) s where nullif(btrim(s.value ->> 'heading'), '') is null) then
    raise exception 'every section needs a heading';
  end if;

  select s.id into found from public.sources s
  where s.profile_id = profile and s.kind = source_kind::public.source_kind and s.external_id = btrim(external);

  if found is not null and exists (
    select 1 from public.candidates c
    where c.source_id = found
      and not private.quote_in(c.quote, whole)
      and not exists (
        select 1 from jsonb_array_elements(sections) s
        where private.quote_in(coalesce(c.short_quote, c.quote), btrim(coalesce(s.value ->> 'body', '')))
      )
  ) then
    return jsonb_build_object('stored', false, 'reason', 'a quote taken from this source is not in the file');
  end if;

  if found is null then
    insert into public.sources (profile_id, kind, title, url, published_at, external_id, raw_text)
    values (profile, source_kind::public.source_kind, btrim(source_title), null, published, btrim(external), whole)
    returning id into found;
  else
    update public.sources s
    set raw_text = whole, title = btrim(source_title), published_at = coalesce(published, s.published_at), fetched_at = now()
    where s.id = found;
    delete from public.source_sections s where s.source_id = found;
  end if;

  insert into public.source_sections (source_id, position, heading, body, likely_product)
  select found, s.ordinality::integer - 1, btrim(s.value ->> 'heading'), btrim(coalesce(s.value ->> 'body', '')), coalesce((s.value ->> 'product')::boolean, false)
  from jsonb_array_elements(sections) with ordinality s;
  get diagnostics section_count = row_count;

  for r in
    select c.id, c.status::text as status, c.matched_product_id as product, c.quote, c.raw_excerpt as old,
           private.section_of(found, coalesce(c.short_quote, c.quote)) as section,
           private.before_deal(private.section_of(found, coalesce(c.short_quote, c.quote)), c.deal_from) as passage
    from public.candidates c where c.source_id = found
  loop
    continue when nullif(btrim(r.passage), '') is null;
    -- Does what it shows follow the passage? Yes when it was the passage (or the whole section, before
    -- its deal was marked), and when the file no longer has its words.
    shown := not private.quote_in(r.quote, whole)
      or (r.status in ('approved', 'merged') and (r.quote = btrim(r.old) or r.quote = btrim(r.section)));
    update public.candidates c
    set raw_excerpt = r.passage, quote = case when shown then btrim(r.passage) else c.quote end
    where c.id = r.id
      and (c.raw_excerpt is distinct from r.passage or (shown and c.quote is distinct from btrim(r.passage)));
    get diagnostics changed = row_count;
    passages := passages + changed;
    if shown and r.status in ('approved', 'merged') and r.product is not null then
      update public.reviews rv set body_text = btrim(r.passage)
      where rv.product_id = r.product and rv.source_id = found and rv.is_verbatim and rv.body_text is distinct from btrim(r.passage);
      get diagnostics changed = row_count;
      reviews := reviews + changed;
    end if;
  end loop;

  return jsonb_build_object('stored', true, 'sections', section_count, 'passages', passages, 'reviews', reviews);
end;
$$;

-- What is published, as before, and whether a stored section holds it: a
-- review with none was typed in or comes from an issue not stored yet.
drop function public.seed_published();
create function public.seed_published() returns table (
  product_id uuid, username text, display_name text, list_name text, product_name text, brand text,
  review text, passage text, source_title text, source_url text, source_published_at timestamptz, matched boolean
)
language sql stable security definer set search_path = '' as $$
  select pr.id, p.username::text, p.display_name, l.name, pr.name, pr.brand,
         r.body_text, c.raw_excerpt, r.source_title, r.source_url, r.source_published_at,
         private.section_of(r.source_id, coalesce(c.short_quote, r.body_text)) is not null
  from public.reviews r
  join public.products pr on pr.id = r.product_id
  join public.profiles p on p.id = pr.owner_id
  join public.lists l on l.id = pr.list_id
  join lateral (
    select c.raw_excerpt, c.short_quote, c.reviewed_at from public.candidates c
    where c.matched_product_id = pr.id and c.source_id = r.source_id and c.status in ('approved', 'merged')
    order by c.reviewed_at desc nulls last limit 1
  ) c on true
  where private.is_admin() and r.is_verbatim and p.curation_status <> 'claimed'
  order by p.username, c.reviewed_at desc nulls last, pr.name;
$$;
revoke execute on function public.seed_published() from public, anon;
grant execute on function public.seed_published() to authenticated;
