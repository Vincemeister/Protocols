-- Whole passages without retyping (Vini, 5 Dec 2026: the point of Favolist is
-- the creator's full reasoning, and lengthening reviews one by one "is
-- untenable to do, manually").
--
-- Three things, all for an admin only, all moving text that is already stored
-- (candidates.raw_excerpt, the passage a candidate was taken from):
--
--   1. A setting per curated profile: reviews show the whole passage. With it
--      on, approving a candidate publishes its passage instead of its short quote.
--   2. One call that sets every published review to its passage, or back to
--      its short quote.
--   3. The short quote is kept (candidates.short_quote), so (2) can be undone:
--      if a creator asks for less of their text to be shown, it is one tap.
--
-- What does not change: a review is word for word in its source or it is
-- refused. The passage goes through the same check as any other quote.

-- The setting lives in the private schema, like private.admins: a column on
-- profiles would be the profile owner's to set once a creator claims the page.
create table private.seed_settings (
  profile_id    uuid primary key references public.profiles (id) on delete cascade,
  whole_passage boolean not null default false,
  updated_at    timestamptz not null default now()
);

-- The quote as the extraction proposed it, kept when the review is lengthened.
alter table public.candidates add column short_quote text;
update public.candidates set short_quote = quote;

create function private.keep_short_quote() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.short_quote := new.quote;
  return new;
end;
$$;
create trigger candidates_keep_short_quote before insert on public.candidates
  for each row execute function private.keep_short_quote();

-- The profiles the pipeline publishes to, each with its setting.
create function public.seed_profiles() returns table (profile_id uuid, username text, display_name text, whole_passage boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.username::text, p.display_name, coalesce(s.whole_passage, false)
  from public.profiles p
  left join private.seed_settings s on s.profile_id = p.id
  where private.is_admin() and p.curation_status <> 'claimed'
  order by p.username;
$$;

create function public.seed_set_whole_passage(profile uuid, whole boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.id = profile and p.curation_status <> 'claimed') then
    raise exception 'not a profile the pipeline publishes to';
  end if;
  insert into private.seed_settings (profile_id, whole_passage) values (profile, coalesce(whole, false))
  on conflict (profile_id) do update set whole_passage = excluded.whole_passage, updated_at = now();
end;
$$;

-- Approve. As before, a review edited on the screen wins. When none is passed,
-- the profile's setting decides: the whole passage if it is on (and the
-- candidate has one), otherwise the short quote as it stands.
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
      and nullif(btrim(c.raw_excerpt), '') is not null and c.quote is distinct from btrim(c.raw_excerpt)
      and exists (select 1 from private.seed_settings s where s.profile_id = c.profile_id and s.whole_passage);
  end if;
  return public.approve_candidate(candidate, target_list, reviewer, into_product);
end;
$$;

-- Every published review at once: the whole passage (whole = true) or the
-- short quote (false). One profile, or all the pipeline publishes to. A review
-- with nothing to switch to, or whose passage the word-for-word check refuses,
-- is left as it is and counted as skipped.
create function public.seed_use_passages(whole boolean default true, only_profile uuid default null)
returns table (changed integer, skipped integer)
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  wanted text;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  changed := 0;
  skipped := 0;
  for r in
    select distinct on (rv.product_id) rv.product_id as product, rv.body_text as body, c.id as candidate, c.raw_excerpt as passage, c.short_quote as short
    from public.reviews rv
    join public.products pr on pr.id = rv.product_id
    join public.profiles p on p.id = pr.owner_id
    join public.candidates c on c.matched_product_id = pr.id and c.source_id = rv.source_id and c.status in ('approved', 'merged')
    where rv.is_verbatim and p.curation_status <> 'claimed' and (only_profile is null or p.id = only_profile)
    order by rv.product_id, c.reviewed_at desc nulls last
  loop
    wanted := nullif(btrim(case when whole then r.passage else r.short end), '');
    if wanted is null then
      skipped := skipped + 1;
    elsif wanted is distinct from r.body then
      begin
        -- The candidate first, where the word-for-word check lives; only then the review.
        update public.candidates c set quote = wanted where c.id = r.candidate;
        update public.reviews rv set body_text = wanted where rv.product_id = r.product;
        changed := changed + 1;
      exception when others then
        skipped := skipped + 1;
      end;
    end if;
  end loop;
  return next;
end;
$$;

revoke execute on function public.seed_profiles(), public.seed_set_whole_passage(uuid, boolean), public.seed_use_passages(boolean, uuid) from public, anon;
grant execute on function public.seed_profiles(), public.seed_set_whole_passage(uuid, boolean), public.seed_use_passages(boolean, uuid) to authenticated;
