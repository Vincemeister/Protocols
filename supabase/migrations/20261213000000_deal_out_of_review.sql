-- A sponsored product's review stops where the deal starts (Vini, 13 Dec 2026:
-- "we can cut it, and just keep the deal segment… that should be the system as
-- well for the future products we input").
--
-- A sponsor's passage ends in an offer: a code, a discount, a date it runs to.
-- That belongs in the deal shown beside the product (referral_codes: it has a
-- last-seen date and ages by itself), not in a review, where "valid through
-- November 30" is still read in March.
--
-- candidates.deal_from holds the first few words of the offer, as the source
-- has them. The passage a candidate carries (raw_excerpt, what "the whole
-- passage" publishes) is then its section up to those words. Everything before
-- them stays word for word, and the cut is one cut at the end, so what is left
-- is still a single stretch of the source: the word-for-word rule holds as it
-- stands. Nothing after the first words of the offer is shown, also when the
-- creator goes on about the product afterwards; that is the price of never
-- stitching two stretches together.

alter table public.candidates add column deal_from text;
comment on column public.candidates.deal_from is 'The first few words of the offer in a sponsor''s passage, as the source has them. The passage a review may show ends before them.';

-- The passage up to the offer. Asterisks, kinds of quotation mark, spacing and
-- a link's address between two of the words do not matter. A marker that is
-- not in the passage, or would leave nothing, changes nothing.
create function private.before_deal(passage text, deal_from text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  marker text := private.fold_text(replace(coalesce(deal_from, ''), '*', ''));
  pattern text;
  head text;
begin
  if passage is null or marker = '' then return passage; end if;
  select string_agg(regexp_replace(w, '([^[:alnum:]])', '\\\1', 'g'), '(?:[\s*]|\(https?://[^\s]*\))+' order by n)
  into pattern
  from regexp_split_to_table(marker, ' ') with ordinality as t(w, n);
  -- The same folding as fold_text, one character for one, so a place found here is the same place in the passage.
  head := substring(
    translate(passage, U&'\2018\2019\201A\201B\201C\201D\201E\201F\00A0\2007\202F', '''''''''""""   ')
    from '^(.*?)\**' || pattern);
  if head is null or btrim(replace(head, '*', '')) = '' then return passage; end if;
  return regexp_replace(left(passage, char_length(head)), '\s+$', '');
end;
$$;

-- A new candidate's passage: its section, up to the offer if it names one.
create or replace function private.fill_candidate_passage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if nullif(btrim(new.raw_excerpt), '') is null then
    new.raw_excerpt := private.section_of(new.source_id, new.quote);
  end if;
  new.raw_excerpt := private.before_deal(new.raw_excerpt, new.deal_from);
  return new;
end;
$$;

-- The marker must be the source's own words, and naming one later cuts the
-- passage the candidate already has (from its section again, where the source
-- has sections, so a changed marker starts from the whole).
create function private.check_candidate_deal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  source_text text;
begin
  new.deal_from := nullif(btrim(new.deal_from), '');
  if new.deal_from is not null then
    select s.raw_text into source_text from public.sources s where s.id = new.source_id;
    if not private.quote_in(new.deal_from, source_text) then
      raise exception 'the start of the deal is not word for word in its source';
    end if;
  end if;
  -- Taken back, the passage is the whole section again, where the source has sections.
  if tg_op = 'UPDATE' then
    new.raw_excerpt := private.before_deal(
      coalesce(private.section_of(new.source_id, coalesce(new.short_quote, new.quote)), new.raw_excerpt),
      new.deal_from);
  end if;
  return new;
end;
$$;
create trigger candidates_check_deal_insert before insert on public.candidates
  for each row execute function private.check_candidate_deal();
create trigger candidates_check_deal_update before update of deal_from on public.candidates
  for each row when (new.deal_from is distinct from old.deal_from) execute function private.check_candidate_deal();

-- Storing an issue again gives each candidate its section as the passage:
-- from now on up to the offer. The function is the links version with that
-- one change, in the passages update at its end.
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

  update public.candidates c
  set raw_excerpt = private.before_deal(private.section_of(found, coalesce(c.short_quote, c.quote)), c.deal_from)
  where c.source_id = found
    and private.section_of(found, coalesce(c.short_quote, c.quote)) is not null
    and c.raw_excerpt is distinct from private.before_deal(private.section_of(found, coalesce(c.short_quote, c.quote)), c.deal_from);
  get diagnostics passages = row_count;

  return jsonb_build_object('stored', true, 'sections', section_count, 'passages', passages);
end;
$$;
