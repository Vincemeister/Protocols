-- A creator answers back: requests about a curated page, and claiming it.
--
-- A curated profile shows someone's own words before they know about it.
-- These are the ways they (or whoever works for them) can respond, without
-- an account and without us being able to send them an email yet:
--
--   request_page_change()   anyone, about a public curated page: claim it, or
--                           ask for changes (some products down, shorter
--                           quotes, the whole page down). Answers with a secret
--                           token: the address of their request's own page.
--   page_request()          what that page shows: the state, our reply, and a
--                           proof code to put somewhere only the creator can.
--   seed_requests(), seed_answer_request()   the admin's side.
--   claim_page()            an approved claim, finished by the person it was
--                           approved for, signed in with the address they gave.
--
-- A request that was carried out IS the rule: nothing else stores that a
-- product is down or that a page shows short quotes only. So the pipeline
-- cannot bring back what a creator asked to have removed, and undoing a
-- request undoes exactly what it did:
--   * its products are not public (product_is_public), and a later mention of
--     one of them is refused at approval;
--   * with less_text, a review on the page is never longer than the short
--     quote, whatever is approved, stored or edited later;
--   * with take_down, the page cannot be made public again.

create table public.page_requests (
  id            uuid primary key default gen_random_uuid(),
  token         uuid not null unique default gen_random_uuid(),   -- the secret in the requester's link
  proof_code    text not null default 'favolist-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  kind          text not null check (kind in ('claim', 'changes')),
  product_ids   uuid[] not null default '{}',
  less_text     boolean not null default false,
  take_down     boolean not null default false,
  email         text not null check (length(email) <= 200 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  message       text check (length(message) <= 2000),
  -- open → approved (a claim waiting for its creator to take over) or done or declined;
  -- closed: the page was claimed, and what is on it is now its creator's to decide.
  status        text not null default 'open' check (status in ('open', 'approved', 'done', 'declined', 'closed')),
  answer        text check (length(answer) <= 2000),
  was_public    boolean,          -- whether the page was public when it was taken down, for undoing it
  created_at    timestamptz not null default now(),
  answered_at   timestamptz,
  answered_by   text
);
create index page_requests_profile_idx on public.page_requests (profile_id, status);
create index page_requests_created_idx on public.page_requests (created_at);

-- Closed to the API: it holds people's email addresses. Only the functions below read or write it.
alter table public.page_requests enable row level security;
revoke all on public.page_requests from anon, authenticated;

-- The two app addresses this adds. (A constraint of its own; the long list of reserved names stays as it is.)
alter table public.profiles add constraint profiles_username_not_request_page
  check (username::text not in ('claim', 'requests'));

-- ---------------------------------------------------------------------------
-- What a carried-out request means
-- ---------------------------------------------------------------------------
create function private.asked_down(product uuid, owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.page_requests q where q.profile_id = owner and q.status = 'done' and product = any (q.product_ids));
$$;

create function private.quotes_only(profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.page_requests q where q.profile_id = profile and q.status = 'done' and q.less_text);
$$;
revoke execute on function private.asked_down(uuid, uuid), private.quotes_only(uuid) from public, anon, authenticated;

-- As before, and: not one its creator asked to have taken down.
create or replace function private.product_is_public(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.products pr
    join public.lists l on l.id = pr.list_id
    join public.profiles p on p.id = pr.owner_id
    join public.reviews r on r.product_id = pr.id
    where pr.id = target and l.is_public and p.is_public and r.published_at is not null
      and not exists (select 1 from public.page_requests q where q.profile_id = pr.owner_id and q.status = 'done' and pr.id = any (q.product_ids))
  );
$$;

-- The pipeline's side. A trigger, so it holds however a candidate is approved.
-- (After the update: the generated dedupe_key is only filled in by then.)
create function private.candidate_respects_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('approved', 'merged') and new.status is distinct from old.status and exists (
    select 1 from public.candidates k
    where k.profile_id = new.profile_id and k.dedupe_key = new.dedupe_key and k.matched_product_id is not null
      and private.asked_down(k.matched_product_id, new.profile_id)
  ) then
    raise exception 'the creator asked for this product to be taken down';
  end if;
  return null;
end;
$$;
create trigger candidates_respect_requests after update of status on public.candidates
  for each row execute function private.candidate_respects_requests();

create function private.candidate_quotes_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.short_quote is not null and char_length(new.quote) > char_length(new.short_quote) and private.quotes_only(new.profile_id) then
    new.quote := new.short_quote;
  end if;
  return new;
end;
$$;
create trigger candidates_quotes_only before update of quote on public.candidates
  for each row execute function private.candidate_quotes_only();

create function private.review_follows_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner uuid;
  claimed boolean;
  short text;
begin
  if not new.is_verbatim or new.body_text is not distinct from old.body_text then return new; end if;
  select p.id, p.curation_status = 'claimed' into owner, claimed
  from public.products pr join public.profiles p on p.id = pr.owner_id where pr.id = new.product_id;
  if claimed then
    -- The creator rewrote a quoted review on their claimed page: it is their own review now, not a quotation.
    if private.fold_text(new.body_text) <> private.fold_text(old.body_text) then
      new.is_verbatim := false;
      new.source_id := null; new.source_title := null; new.source_url := null; new.source_published_at := null;
      new.quote_start_hint := null; new.also_sources := '[]'::jsonb;
    end if;
  elsif private.quotes_only(owner) then
    select btrim(c.quote) into short from public.candidates c
    where c.matched_product_id = new.product_id and c.source_id = new.source_id and c.status in ('approved', 'merged')
    order by c.reviewed_at desc nulls last limit 1;
    new.body_text := coalesce(short, new.body_text);
  end if;
  return new;
end;
$$;
create trigger reviews_follow_requests before update of body_text on public.reviews
  for each row execute function private.review_follows_requests();

create function private.page_stays_down() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.page_requests q where q.profile_id = new.id and q.status = 'done' and q.take_down) then
    raise exception 'the creator asked for this page to be taken down';
  end if;
  return new;
end;
$$;
create trigger profiles_stay_down before update of is_public on public.profiles
  for each row when (new.is_public and not old.is_public) execute function private.page_stays_down();

-- ---------------------------------------------------------------------------
-- Asking
-- ---------------------------------------------------------------------------

-- Open to visitors: a creator has no account here. The limits are per hour,
-- so a flood stops by itself and never keeps the real creator out for long.
create function public.request_page_change(
  page text, request_kind text, contact text, note text default null,
  products uuid[] default '{}', shorter boolean default false, whole_page boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  target public.profiles;
  asked uuid[];
  made public.page_requests;
  is_claim boolean := coalesce(request_kind = 'claim', false);
begin
  select * into target from public.profiles p where p.username = page::public.citext and p.is_public and p.curation_status <> 'claimed';
  if target.id is null then raise exception 'not a curated page'; end if;
  if request_kind is null or request_kind not in ('claim', 'changes') then raise exception 'not a kind of request'; end if;

  if (select count(*) from public.page_requests q where q.created_at > now() - interval '1 hour' and q.profile_id = target.id) >= 10
     or (select count(*) from public.page_requests q where q.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'too many requests';
  end if;

  if coalesce(array_length(products, 1), 0) > 2000 then raise exception 'too many products'; end if;
  select coalesce(array_agg(pr.id), '{}') into asked
  from public.products pr where not is_claim and pr.id = any (products) and pr.owner_id = target.id and private.product_is_public(pr.id);
  if not is_claim and asked = '{}' and not coalesce(shorter, false) and not coalesce(whole_page, false) and nullif(btrim(note), '') is null then
    raise exception 'nothing was asked';
  end if;

  insert into public.page_requests (profile_id, kind, product_ids, less_text, take_down, email, message)
  values (target.id, request_kind, asked, not is_claim and coalesce(shorter, false), not is_claim and coalesce(whole_page, false),
          lower(btrim(contact)), nullif(btrim(note), ''))
  returning * into made;

  -- The bell of whoever runs Favolist. The page itself is the "actor": the person asking has no profile.
  insert into public.notifications (user_id, actor_id, kind) select a.profile_id, target.id, 'request' from private.admins a;
  return made.token;
end;
$$;

-- The requester's own page, for whoever has the link.
create function public.page_request(request_token uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'kind', q.kind, 'status', q.status, 'username', p.username::text, 'display_name', p.display_name,
    'email', q.email, 'message', q.message, 'answer', q.answer, 'proof_code', q.proof_code,
    'less_text', q.less_text, 'take_down', q.take_down, 'created_at', q.created_at,
    'products', coalesce((select jsonb_agg(pr.name order by pr.name) from public.products pr where pr.id = any (q.product_ids)), '[]'::jsonb)
  )
  from public.page_requests q join public.profiles p on p.id = q.profile_id
  where q.token = request_token;
$$;

-- ---------------------------------------------------------------------------
-- Answering
-- ---------------------------------------------------------------------------
create function public.seed_requests() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id, 'kind', q.kind, 'status', q.status, 'profile_id', q.profile_id, 'username', p.username::text, 'display_name', p.display_name,
    'links', p.links, 'email', q.email, 'message', q.message, 'answer', q.answer, 'proof_code', q.proof_code,
    'less_text', q.less_text, 'take_down', q.take_down, 'product_ids', q.product_ids, 'created_at', q.created_at, 'answered_at', q.answered_at,
    'products', coalesce((select jsonb_agg(pr.name order by pr.name) from public.products pr where pr.id = any (q.product_ids)), '[]'::jsonb)
  ) order by (q.status = 'open') desc, coalesce(q.answered_at, q.created_at) desc), '[]'::jsonb)
  from (select * from public.page_requests order by (status = 'open') desc, created_at desc limit 200) q
  join public.profiles p on p.id = q.profile_id
  where private.is_admin();
$$;

-- decision: 'accept' does what was asked (a claim: lets the person take over);
-- 'decline' does nothing; 'undo' puts an answered request back to open and
-- reverses what it did.
create function public.seed_answer_request(request uuid, decision text, reply text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  q public.page_requests;
  page public.profiles;
  next_status text;
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into q from public.page_requests r where r.id = request for update;
  if q.id is null then raise exception 'no such request'; end if;
  select * into page from public.profiles p where p.id = q.profile_id for update;
  if page.curation_status = 'claimed' then raise exception 'this page has been claimed by its creator'; end if;

  if decision = 'undo' then
    if q.status not in ('approved', 'done', 'declined') then raise exception 'nothing to undo'; end if;
    update public.page_requests r set status = 'open', answered_at = null, answered_by = null, was_public = null where r.id = q.id;
    if q.status = 'done' then
      -- Unless another carried-out request asks for the same, the page is as it was.
      if q.less_text and not private.quotes_only(q.profile_id) then
        perform public.seed_use_passages(true, q.profile_id);
      end if;
      if q.take_down and q.was_public and not exists (
        select 1 from public.page_requests r where r.profile_id = q.profile_id and r.status = 'done' and r.take_down
      ) then
        update public.profiles p set is_public = true where p.id = q.profile_id;
      end if;
    end if;
    return 'open';
  end if;

  if q.status <> 'open' then raise exception 'already answered'; end if;
  if decision not in ('accept', 'decline') then raise exception 'not a decision'; end if;
  next_status := case when decision = 'decline' then 'declined' when q.kind = 'claim' then 'approved' else 'done' end;
  update public.page_requests r
  set status = next_status, answer = nullif(btrim(reply), ''), answered_at = now(),
      was_public = case when next_status = 'done' and q.take_down then page.is_public end,
      answered_by = (select p.username::text from public.profiles p where p.auth_user_id = (select auth.uid()))
  where r.id = q.id;

  if next_status = 'done' then
    if q.less_text then
      update public.candidates c set quote = c.short_quote
      where c.profile_id = q.profile_id and c.status = 'pending' and char_length(c.quote) > char_length(c.short_quote);
      perform public.seed_use_passages(false, q.profile_id);
    end if;
    if q.take_down then
      update public.profiles p set is_public = false where p.id = q.profile_id;
    end if;
  end if;
  return next_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- Taking over
-- ---------------------------------------------------------------------------

-- Three things must hold: the secret link, an admin's yes, and a sign-in with
-- the very address the yes was given to. Everything on the page stays and is
-- the creator's from then on; the pipeline is closed to it.
create function public.claim_page(request_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  q public.page_requests;
  page public.profiles;
begin
  if uid is null then raise exception 'not signed in'; end if;
  select * into q from public.page_requests r where r.token = request_token for update;
  if q.id is null or q.kind <> 'claim' or q.status <> 'approved' then raise exception 'not an approved claim'; end if;
  if not exists (select 1 from auth.users u where u.id = uid and lower(u.email) = q.email) then
    raise exception 'signed in with another address';
  end if;
  if exists (select 1 from public.profiles p where p.auth_user_id = uid) then raise exception 'this account already has a page'; end if;
  select * into page from public.profiles p where p.id = q.profile_id for update;
  if page.curation_status = 'claimed' then raise exception 'this page has been claimed by its creator'; end if;

  -- What they had asked to have taken down comes back to them as drafts, theirs to publish or delete.
  update public.reviews r set published_at = null
  from public.products pr where pr.id = r.product_id and pr.owner_id = page.id and private.asked_down(pr.id, page.id);
  update public.page_requests r set status = 'done' where r.id = q.id;
  update public.page_requests r set status = 'closed' where r.profile_id = page.id and r.id <> q.id and r.status <> 'declined';
  update public.candidates c set status = 'rejected', reviewed_at = now(), review_note = 'the page was claimed'
  where c.profile_id = page.id and c.status = 'pending';
  update public.profiles p set auth_user_id = uid, curation_status = 'claimed', curated_note = null where p.id = page.id;
  return jsonb_build_object('username', page.username::text, 'is_public', page.is_public);
end;
$$;

revoke execute on function public.request_page_change(text, text, text, text, uuid[], boolean, boolean), public.page_request(uuid) from public;
grant execute on function public.request_page_change(text, text, text, text, uuid[], boolean, boolean), public.page_request(uuid) to anon, authenticated;
revoke execute on function public.seed_requests(), public.seed_answer_request(uuid, text, text), public.claim_page(uuid) from public, anon;
grant execute on function public.seed_requests(), public.seed_answer_request(uuid, text, text), public.claim_page(uuid) to authenticated;
