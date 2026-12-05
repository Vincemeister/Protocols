-- Seed pipeline, step 3: the curation queue in the app, for whoever runs Favolist.
--
-- Approving used to mean running SQL by hand. These functions put it behind
-- the app's own sign-in instead: an admin (a row in private.admins) can read
-- the queue, approve or reject a candidate, and give an approved product its
-- pictures. Everyone else gets nothing: an empty queue, and "not allowed" on
-- the writes.
--
-- Who is an admin lives in the `private` schema, which the API does not
-- expose. (Not a column on profiles: a creator may update their own profile
-- row, so a flag there would be theirs to set.) Add one by SQL, as the owner:
--   insert into private.admins (profile_id) select id from public.profiles where username = '…';

create table private.admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  added_at   timestamptz not null default now()
);

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.admins a join public.profiles p on p.id = a.profile_id
    where p.auth_user_id = (select auth.uid())
  );
$$;

-- For the app: show the curation screen, or answer "not found".
create function public.am_i_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select private.is_admin(); $$;

-- The pending queue: the creator's own words and sponsor reads, newest source first. Guests are never offered.
create function public.seed_queue() returns table (
  id uuid, profile_id uuid, username text, display_name text,
  product_name text, brand text, product_url text, category text, item_kind text, speaker text,
  quote text, quote_start_hint text, code text, code_url text, code_terms text, confidence numeric,
  matched_product_id uuid, source_title text, source_url text, source_published_at timestamptz, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select c.id, c.profile_id, p.username::text, p.display_name,
         c.product_name, c.brand, c.product_url, c.category, c.item_kind::text, c.speaker::text,
         c.quote, c.quote_start_hint, c.code, c.code_url, c.code_terms, c.confidence,
         c.matched_product_id, s.title, s.url, s.published_at, c.created_at
  from public.candidates c
  join public.profiles p on p.id = c.profile_id
  join public.sources s on s.id = c.source_id
  where private.is_admin() and c.status = 'pending' and c.speaker <> 'guest'
  order by p.username, s.published_at desc nulls last, c.created_at;
$$;

-- The lists a candidate can go into: those of profiles the pipeline may still publish to.
create function public.seed_lists() returns table (id uuid, profile_id uuid, name text, slug text)
language sql stable security definer set search_path = '' as $$
  select l.id, l.owner_id, l.name, l.slug
  from public.lists l join public.profiles p on p.id = l.owner_id
  where private.is_admin() and p.curation_status <> 'claimed'
  order by l.owner_id, l.position, l.name;
$$;

create function public.seed_approve(candidate uuid, target_list uuid, into_product uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reviewer text;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select p.username::text into reviewer from public.profiles p where p.auth_user_id = (select auth.uid());
  return public.approve_candidate(candidate, target_list, reviewer, into_product);
end;
$$;

create function public.seed_reject(candidate uuid, note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  reviewer text;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select p.username::text into reviewer from public.profiles p where p.auth_user_id = (select auth.uid());
  perform public.reject_candidate(candidate, reviewer, note);
end;
$$;

-- An approved product's pictures (the first is its cover) and its brand logo.
-- Only for products of profiles the pipeline publishes to; a claimed creator's
-- products are theirs alone. The app copies the files into storage first and
-- passes their addresses here.
create function public.seed_set_pictures(product uuid, pictures text[], logo text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(array_length(pictures, 1), 0) > 20 then raise exception 'at most 20 pictures'; end if;
  update public.products pr
  set image_urls = coalesce(pictures, '{}'), image_url = pictures[1], brand_logo_url = coalesce(logo, pr.brand_logo_url)
  from public.profiles p
  where pr.id = product and p.id = pr.owner_id and p.curation_status <> 'claimed';
  if not found then raise exception 'not a product the pipeline may change'; end if;
end;
$$;

revoke execute on function public.am_i_admin(), public.seed_queue(), public.seed_lists() from public, anon;
revoke execute on function public.seed_approve(uuid, uuid, uuid), public.seed_reject(uuid, text), public.seed_set_pictures(uuid, text[], text) from public, anon;
grant execute on function public.am_i_admin(), public.seed_queue(), public.seed_lists() to authenticated;
grant execute on function public.seed_approve(uuid, uuid, uuid), public.seed_reject(uuid, text), public.seed_set_pictures(uuid, text[], text) to authenticated;
