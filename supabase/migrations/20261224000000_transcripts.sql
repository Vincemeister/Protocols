-- Transcripts as sources (24 Dec 2026).
--
-- Creators who speak rather than write (videos, podcasts) are seeded from
-- transcripts. An admin uploads them on the Sources tab like a newsletter
-- export (src/lib/seed/transcripts.ts reads the file); this is where one lands.
--
-- Two differences from a newsletter issue (seed_import_source):
--   * A transcript has a public address, so the source line can link to it.
--   * Its sections are long: a chapter, or the whole recording. The passage a
--     review shows is cut out of it per product, so storing the same file
--     again must never put a section in a passage's place. A transcript a
--     candidate was already taken from is therefore left exactly as it is.
create function public.seed_import_transcript(
  profile uuid, source_kind text, source_title text, source_url text, external text, published timestamptz, sections jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  whole text;
  found uuid;
  section_count integer;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = profile and p.curation_status <> 'claimed') then
    raise exception 'not a profile the pipeline publishes to';
  end if;
  if source_kind is null or source_kind not in ('podcast', 'web') then raise exception 'a transcript is a podcast or a web source'; end if;
  if nullif(btrim(source_title), '') is null or nullif(btrim(external), '') is null then
    raise exception 'a source needs a title and an id';
  end if;
  if source_url is not null and source_url !~ '^https://[^[:space:]]+$' then raise exception 'a source address starts with https'; end if;
  if jsonb_typeof(sections) is distinct from 'array' or jsonb_array_length(sections) = 0 then
    raise exception 'a source needs at least one section';
  end if;
  if jsonb_array_length(sections) > 200 then raise exception 'too many sections'; end if;
  if exists (select 1 from jsonb_array_elements(sections) s where nullif(btrim(s.value ->> 'heading'), '') is null) then
    raise exception 'every section needs a heading';
  end if;

  select s.id into found from public.sources s
  where s.profile_id = profile and s.kind = source_kind::public.source_kind and s.external_id = btrim(external);
  if found is not null and exists (select 1 from public.candidates c where c.source_id = found) then
    return jsonb_build_object('stored', false, 'reason', 'already stored, and products were taken from it');
  end if;

  select string_agg(btrim(s.value ->> 'heading') || E'\n\n' || btrim(coalesce(s.value ->> 'body', '')), E'\n\n\n' order by s.ordinality)
  into whole from jsonb_array_elements(sections) with ordinality s;

  if found is null then
    insert into public.sources (profile_id, kind, title, url, published_at, external_id, raw_text)
    values (profile, source_kind::public.source_kind, btrim(source_title), source_url, published, btrim(external), whole)
    returning id into found;
  else
    update public.sources s
    set raw_text = whole, title = btrim(source_title), url = source_url, published_at = published, fetched_at = now()
    where s.id = found;
    delete from public.source_sections s where s.source_id = found;
  end if;

  insert into public.source_sections (source_id, position, heading, body, likely_product)
  select found, s.ordinality::integer - 1, btrim(s.value ->> 'heading'), btrim(coalesce(s.value ->> 'body', '')), false
  from jsonb_array_elements(sections) with ordinality s;
  get diagnostics section_count = row_count;
  return jsonb_build_object('stored', true, 'sections', section_count, 'passages', 0, 'reviews', 0);
end;
$$;
revoke execute on function public.seed_import_transcript(uuid, text, text, text, text, timestamptz, jsonb) from public, anon;
grant execute on function public.seed_import_transcript(uuid, text, text, text, text, timestamptz, jsonb) to authenticated;
