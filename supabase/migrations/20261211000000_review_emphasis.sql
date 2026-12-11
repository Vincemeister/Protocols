-- Emphasis in sources (Vini, 11 Dec 2026: "also bold formatting and such").
--
-- The newsletter export is now made from each email's HTML part
-- (scripts/seed/mbox_to_export.py) and keeps the creator's own bold and
-- italics as asterisks: **bold**, *italics*, ***both***. A stored section
-- carries them, and so does a review that shows the whole passage; the product
-- page shows them as bold and italics (src/lib/review-text.ts).
--
-- What this changes is the word-for-word rule, in one place: asterisks are not
-- words. A quote is compared with its source after the asterisks are taken out
-- of both, so
--
--   * the quotes taken before (typed without emphasis) stay valid against a
--     source that now has it, and
--   * a quote may carry the source's emphasis or leave it out.
--
-- The words, their order and the addresses are checked exactly as before.

create or replace function private.quote_in(quote text, source text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  bare_quote text := replace(quote, '*', '');
  bare_source text := replace(source, '*', '');
  folded text := private.fold_text(bare_quote);
  shown text[];
  reduced text := bare_source;
  grp text[];
begin
  if folded = '' or source is null then return false; end if;
  if position(folded in private.fold_text(bare_source)) > 0 then return true; end if;
  select coalesce(array_agg(m[1]), '{}') into shown
  from regexp_matches(bare_quote, '\((https?://(?:[^()\s]|\([^()\s]*\))*)\)', 'g') m;
  for grp in
    select distinct m from regexp_matches(bare_source, '(\s*\((https?://(?:[^()\s]|\([^()\s]*\))*)\))', 'g') m
  loop
    if not (grp[2] = any (shown)) then
      reduced := replace(reduced, grp[1], '');
    end if;
  end loop;
  return position(folded in private.fold_text(reduced)) > 0;
end;
$$;

comment on column public.source_sections.body is 'Every paragraph of the section, each link''s address kept in brackets after its words, the creator''s bold and italics as asterisks.';
