-- Sources read by the app, not typed in (5 Dec 2026).
--
-- Until now a newsletter reached the database through a Claude session typing
-- the sections it needed into the SQL connector, each checked by fingerprint
-- against the export. That worked for sixteen issues; it does not for seven
-- years of them, and it puts a session between the file and the database.
--
-- Now an admin uploads the export on the curation screen and the app's own
-- reader (src/lib/seed/newsletter.ts) splits it into issues and sections.
-- This migration is where they land:
--
--   source_sections        every section of a source, whole, in order
--   seed_import_source()   store one issue: its text, its sections, and the
--                          whole section as the passage of each candidate
--                          already taken from it
--   a trigger              a new candidate without a passage gets the section
--                          its quote is in
--   seed_sources()         what is stored, per profile, for the screen
--
-- Like sources, sections are closed to the API. Nothing here publishes
-- anything: a passage shows only once an admin approves it as a review.

create table public.source_sections (
  id             uuid primary key default gen_random_uuid(),
  source_id      uuid not null references public.sources (id) on delete cascade,
  position       integer not null,
  heading        text not null,                   -- "Gadget I'm enjoying"
  body           text not null,                   -- every paragraph, link addresses left out
  likely_product boolean not null default false,  -- the reader's guess from the heading; a cue for the extraction, nothing more
  unique (source_id, position)
);
alter table public.source_sections enable row level security;
revoke all on public.source_sections from anon, authenticated;

-- The section of a source that a quote is in: its body, or null.
create function private.section_of(of_source uuid, quote text) returns text
language sql stable set search_path = '' as $$
  select s.body
  from public.source_sections s
  where s.source_id = of_source
    and nullif(private.fold_text(quote), '') is not null
    and position(private.fold_text(quote) in private.fold_text(s.body)) > 0
  order by s.position
  limit 1;
$$;

-- A candidate inserted without a passage gets the whole section its quote is
-- in, when its source has sections. So the extraction only ever writes the
-- short quote; the passage is the database's to fill.
create function private.fill_candidate_passage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if nullif(btrim(new.raw_excerpt), '') is null then
    new.raw_excerpt := private.section_of(new.source_id, new.quote);
  end if;
  return new;
end;
$$;
create trigger candidates_fill_passage before insert on public.candidates
  for each row execute function private.fill_candidate_passage();

-- Store one source as the app read it. `sections` is a JSON array of
-- { "heading": "…", "body": "…", "product": true }, in order.
--
-- A source already stored (same profile, kind and external id) is replaced,
-- unless a candidate taken from it quotes words the new text does not have:
-- then nothing is touched and the answer says so. The word-for-word rule
-- must stay true of everything already in the queue or published.
create function public.seed_import_source(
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
    select 1 from public.candidates c
    where c.source_id = found and position(private.fold_text(c.quote) in private.fold_text(whole)) = 0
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
  -- section. Found by the short quote the extraction chose, which is in one section.
  update public.candidates c
  set raw_excerpt = private.section_of(found, coalesce(c.short_quote, c.quote))
  where c.source_id = found
    and private.section_of(found, coalesce(c.short_quote, c.quote)) is not null
    and c.raw_excerpt is distinct from private.section_of(found, coalesce(c.short_quote, c.quote));
  get diagnostics passages = row_count;

  return jsonb_build_object('stored', true, 'sections', section_count, 'passages', passages);
end;
$$;

-- What is stored, per profile the pipeline publishes to.
create function public.seed_sources() returns table (
  profile_id uuid, username text, sources integer, with_sections integer, first_published timestamptz, last_published timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username::text,
         count(s.id)::integer,
         count(s.id) filter (where exists (select 1 from public.source_sections x where x.source_id = s.id))::integer,
         min(s.published_at), max(s.published_at)
  from public.profiles p
  left join public.sources s on s.profile_id = p.id
  where private.is_admin() and p.curation_status <> 'claimed'
  group by p.id, p.username
  order by p.username;
$$;

revoke execute on function public.seed_import_source(uuid, text, text, text, timestamptz, jsonb), public.seed_sources() from public, anon;
grant execute on function public.seed_import_source(uuid, text, text, text, timestamptz, jsonb), public.seed_sources() to authenticated;
