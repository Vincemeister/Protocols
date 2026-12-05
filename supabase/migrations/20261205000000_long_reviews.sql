-- Reviews may be long (Vini, 5 Dec 2026: "the review texts should be able to
-- have lots and lots of text on them"). On a curated profile the candidate's
-- quote is what shows as the review, so the 80-word limit goes; the app's own
-- limit for a creator's review went from 600 to 20,000 characters (room for an essay) in the same
-- change (src/lib/creator/limits.ts), and the quote follows it.
--
-- What does not change: a quote is word for word in its source or it is refused.
--
-- How much of a source is shown is the admin's decision, made on the curation
-- screen: the queue now carries the whole passage a candidate was taken from
-- (candidates.raw_excerpt, never shown publicly), the admin may edit the review
-- before approving, and may change the review of a product already published.

create or replace function private.check_candidate_quote() returns trigger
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
  if char_length(btrim(new.quote)) > 20000 then
    raise exception 'quote is longer than 20000 characters';
  end if;
  if position(folded in private.fold_text(source_text)) = 0 then
    raise exception 'quote is not word for word in its source';
  end if;
  return new;
end;
$$;

-- The queue, now with the passage each candidate comes from. (A function's
-- columns cannot be changed in place, so it is dropped and made again.)
drop function public.seed_queue();
create function public.seed_queue() returns table (
  id uuid, profile_id uuid, username text, display_name text,
  product_name text, brand text, product_url text, category text, item_kind text, speaker text,
  quote text, passage text, quote_start_hint text, code text, code_url text, code_terms text, confidence numeric,
  matched_product_id uuid, source_title text, source_url text, source_published_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.profile_id, p.username::text, p.display_name,
         c.product_name, c.brand, c.product_url, c.category, c.item_kind::text, c.speaker::text,
         c.quote, c.raw_excerpt, c.quote_start_hint, c.code, c.code_url, c.code_terms, c.confidence,
         c.matched_product_id, s.title, s.url, s.published_at, c.created_at
  from public.candidates c
  join public.profiles p on p.id = c.profile_id
  join public.sources s on s.id = c.source_id
  where private.is_admin() and c.status = 'pending' and c.speaker <> 'guest'
  order by p.username, s.published_at desc nulls last, c.created_at;
$$;

-- Approve, optionally with the review as the admin edited it. The edited text
-- becomes the candidate's quote first, so the word-for-word check runs on it.
drop function public.seed_approve(uuid, uuid, uuid);
create function public.seed_approve(candidate uuid, target_list uuid, into_product uuid default null, review text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reviewer text;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select p.username::text into reviewer from public.profiles p where p.auth_user_id = (select auth.uid());
  if nullif(btrim(review), '') is not null then
    update public.candidates c set quote = btrim(review) where c.id = candidate and c.status = 'pending' and c.quote is distinct from btrim(review);
  end if;
  return public.approve_candidate(candidate, target_list, reviewer, into_product);
end;
$$;

-- What the pipeline has published on profiles it may still change, newest
-- first, each with its review and the passage it was taken from.
create function public.seed_published() returns table (
  product_id uuid, username text, display_name text, list_name text, product_name text, brand text,
  review text, passage text, source_title text, source_url text, source_published_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select pr.id, p.username::text, p.display_name, l.name, pr.name, pr.brand,
         r.body_text, c.raw_excerpt, r.source_title, r.source_url, r.source_published_at
  from public.reviews r
  join public.products pr on pr.id = r.product_id
  join public.profiles p on p.id = pr.owner_id
  join public.lists l on l.id = pr.list_id
  join lateral (
    select c.raw_excerpt, c.reviewed_at from public.candidates c
    where c.matched_product_id = pr.id and c.source_id = r.source_id and c.status in ('approved', 'merged')
    order by c.reviewed_at desc nulls last limit 1
  ) c on true
  where private.is_admin() and r.is_verbatim and p.curation_status <> 'claimed'
  order by p.username, c.reviewed_at desc nulls last, pr.name;
$$;

-- Change the review of a published product. Like every quote, the new text
-- must be word for word in the source the review came from: it is written to
-- the candidate first, where the check lives, and only then to the review.
create function public.seed_set_review(product uuid, review text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  found_candidate uuid;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if nullif(btrim(review), '') is null then raise exception 'a review needs some text'; end if;
  select c.id into found_candidate
  from public.reviews r
  join public.products pr on pr.id = r.product_id
  join public.profiles p on p.id = pr.owner_id
  join public.candidates c on c.matched_product_id = pr.id and c.source_id = r.source_id and c.status in ('approved', 'merged')
  where r.product_id = product and r.is_verbatim and p.curation_status <> 'claimed'
  order by c.reviewed_at desc nulls last limit 1;
  if found_candidate is null then raise exception 'not a review the pipeline may change'; end if;
  update public.candidates c set quote = btrim(review) where c.id = found_candidate;
  update public.reviews r set body_text = btrim(review) where r.product_id = product;
end;
$$;

revoke execute on function public.seed_queue(), public.seed_published() from public, anon;
revoke execute on function public.seed_approve(uuid, uuid, uuid, text), public.seed_set_review(uuid, text) from public, anon;
grant execute on function public.seed_queue(), public.seed_published() to authenticated;
grant execute on function public.seed_approve(uuid, uuid, uuid, text), public.seed_set_review(uuid, text) to authenticated;
