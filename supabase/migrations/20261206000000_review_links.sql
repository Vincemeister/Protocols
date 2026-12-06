-- Links in reviews (Vini, 6 Dec 2026: "we want to include all the links as he
-- shows them… if there's a referral, I want the creator to benefit, and not
-- claim anything").
--
-- A newsletter's plain text shows a link as its words followed by the address
-- in brackets: "the kettle (https://example.com/kettle)". Until now those
-- addresses were left out of everything stored. From here the reader keeps
-- them (src/lib/seed/newsletter.ts), a passage carries them, and the product
-- page shows them as links (src/lib/review-text.ts). No address is ever
-- changed: not shortened, not tagged, not stripped of a tag.
--
-- What this migration changes is the word-for-word rule, in one place:
--
--   * The words must be in the source, as before.
--   * A quote may leave an address out (the short quotes of the first run
--     have none, and must stay valid against a source that now has them).
--   * A quote may not show an address its source does not show at that spot.
--
-- Nothing else is forgiven, as before.

-- Is `quote` in `source`, word for word? An address group is " (https://…)".
-- The quote is compared with the source after taking out of the source every
-- address group the quote does not show; the ones it does show stay where
-- they are, so a link cannot be moved to other words or pointed elsewhere.
create function private.quote_in(quote text, source text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  folded text := private.fold_text(quote);
  shown text[];
  reduced text := source;
  grp text[];
begin
  if folded = '' or source is null then return false; end if;
  if position(folded in private.fold_text(source)) > 0 then return true; end if;
  select coalesce(array_agg(m[1]), '{}') into shown
  from regexp_matches(quote, '\((https?://(?:[^()\s]|\([^()\s]*\))*)\)', 'g') m;
  for grp in
    select distinct m from regexp_matches(source, '(\s*\((https?://(?:[^()\s]|\([^()\s]*\))*)\))', 'g') m
  loop
    if not (grp[2] = any (shown)) then
      reduced := replace(reduced, grp[1], '');
    end if;
  end loop;
  return position(folded in private.fold_text(reduced)) > 0;
end;
$$;

create or replace function private.check_candidate_quote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  source_text text;
  source_profile uuid;
begin
  select s.raw_text, s.profile_id into source_text, source_profile from public.sources s where s.id = new.source_id;
  if source_profile is distinct from new.profile_id then
    raise exception 'candidate and source belong to different profiles';
  end if;
  if private.fold_text(new.quote) = '' then
    raise exception 'a candidate needs a quote';
  end if;
  if char_length(btrim(new.quote)) > 20000 then
    raise exception 'quote is longer than 20000 characters';
  end if;
  if not private.quote_in(new.quote, source_text) then
    raise exception 'quote is not word for word in its source';
  end if;
  return new;
end;
$$;

-- The section of a source that a quote is in: its body, or null.
create or replace function private.section_of(of_source uuid, quote text) returns text
language sql stable set search_path = '' as $$
  select s.body
  from public.source_sections s
  where s.source_id = of_source and private.quote_in(quote, s.body)
  order by s.position
  limit 1;
$$;

-- Store one source as the app read it: as before, except that a quote already
-- taken from the source is looked for by the rule above, so a source typed in
-- without its addresses can be replaced by the file's text with them.
create or replace function public.seed_import_source(
  profile uuid, source_kind text, source_title text, external text, published timestamptz, sections jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  whole text;
  found uuid;
  section_count integer;
  passages integer := 0;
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
    select 1 from public.candidates c where c.source_id = found and not private.quote_in(c.quote, whole)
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

  -- Candidates already taken from this source: their passage becomes the whole
  -- section, addresses and all. Found by the short quote the extraction chose.
  update public.candidates c
  set raw_excerpt = private.section_of(found, coalesce(c.short_quote, c.quote))
  where c.source_id = found
    and private.section_of(found, coalesce(c.short_quote, c.quote)) is not null
    and c.raw_excerpt is distinct from private.section_of(found, coalesce(c.short_quote, c.quote));
  get diagnostics passages = row_count;

  return jsonb_build_object('stored', true, 'sections', section_count, 'passages', passages);
end;
$$;

comment on column public.source_sections.body is 'Every paragraph of the section, each link''s address kept in brackets after its words.';
