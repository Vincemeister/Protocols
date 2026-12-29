-- The weekly deal check goes on after a claim (29 Dec 2026). It covered curated
-- pages only, so the day a creator took over their page its deals stopped being
-- renewed: half a year later every one of them would have read "Not seen since
-- …", and a dead link would have stayed up. The deals a sponsor cares about are
-- exactly the ones on a claimed page.
--
--   * What is checked on a claimed page: the deals found in the creator's
--     sources (they came in through the pipeline) for as long as the creator
--     keeps their code or address. What a creator types in is theirs, as
--     before: never searched for, never aged. They can give it a last day.
--   * Who acts on it: the creator. An admin still cannot change a deal on a
--     claimed page; seed_deals(), seed_set_deal_terms() and seed_retire_deal()
--     stay with curated pages. The creator gets a notification when a deal
--     went off their page or when they have given other terms since, and sees
--     why under Referral codes.
--   * What a creator may write about a deal through the API: its code, address,
--     terms, last day, and "still on" (now). Not what the check found.

-- A deal the check looks at. "claimed" is also what an ordinary creator's page
-- is called, so it takes a candidate behind the product to know it was found
-- by us; only the pipeline writes those.
create function private.deal_is_checked(product uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.products pr join public.profiles p on p.id = pr.owner_id
    where pr.id = product and (p.curation_status = 'curated'
      or (p.curation_status = 'claimed' and exists (select 1 from public.candidates c where c.matched_product_id = pr.id))))
$$;
create index if not exists candidates_matched_product_idx on public.candidates (matched_product_id) where matched_product_id is not null;

-- Told on the bell, only where the page has an account behind it. The page is its own "actor":
-- a notification has to have one, and the app shows Favolist's name for these.
create function private.tell_about_deal(product uuid, what text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, actor_id, kind, target_product_id)
  select p.id, p.id, what::public.notification_kind, pr.id
  from public.products pr join public.profiles p on p.id = pr.owner_id
  where pr.id = product and p.curation_status = 'claimed' and p.auth_user_id is not null
$$;

-- ---------------------------------------------------------------------------
-- The check itself: as in 20261227210000_deal_checks.sql, for every deal above
-- ---------------------------------------------------------------------------
create or replace function private.deal_feeds_due() returns table (profile_id uuid, url text, since timestamptz, read_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, f.url, greatest(f.read_at - interval '14 days', now() - interval '1 year'), f.read_at
  from public.profiles p left join private.deal_feeds f on f.profile_id = p.id
  where p.curation_status in ('curated', 'claimed')
    and (f.tried_at is null or f.tried_at < now() - interval '5 days')
    and exists (select 1 from public.products pr join public.referral_codes rc on rc.product_id = pr.id
                where pr.owner_id = p.id and rc.last_seen_at is not null and rc.status::text <> 'retired' and private.deal_is_checked(pr.id))
  order by f.tried_at nulls first, p.id
$$;

create or replace function private.deal_links_due() returns table (product_id uuid)
language sql stable security definer set search_path = '' as $$
  select rc.product_id
  from public.referral_codes rc
  where private.deal_is_checked(rc.product_id) and rc.last_seen_at is not null and rc.link ~* '^https?://'
    and private.deal_status(rc.status, rc.last_seen_at, rc.ends_on, rc.limited, now())::text in ('active', 'stale')
    and (rc.last_checked_at is null or rc.last_checked_at < now() - interval '5 days')
  order by rc.last_checked_at nulls first, rc.product_id
$$;

create or replace function public.deal_check_work(pass text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.deal_pass_holds(pass) then return null; end if;
  return jsonb_build_object(
    'feeds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'profile', f.profile_id, 'url', f.url, 'since', coalesce(f.since, now() - interval '1 year'),
        'deals', (select jsonb_agg(jsonb_build_object('product', pr.id, 'code', rc.code, 'link', rc.link, 'benefit', rc.benefit_text, 'brand', pr.brand))
                  from public.products pr join public.referral_codes rc on rc.product_id = pr.id
                  where pr.owner_id = f.profile_id and rc.last_seen_at is not null and rc.status::text <> 'retired' and private.deal_is_checked(pr.id)),
        -- Newsletters stored since the last look. An episode is found through the feed.
        'newsletters', coalesce((select jsonb_agg(jsonb_build_object('title', s.title, 'url', s.url, 'date', s.published_at, 'text', s.raw_text))
                  from public.sources s
                  where s.profile_id = f.profile_id and s.kind = 'newsletter' and s.published_at between now() - interval '1 year' and now()
                    and (f.read_at is null or s.fetched_at > f.read_at)), '[]'::jsonb)))
      from (select * from private.deal_feeds_due() limit 3) f), '[]'::jsonb),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('product', rc.product_id, 'link', rc.link, 'code', rc.code, 'benefit', rc.benefit_text))
      from (select * from private.deal_links_due() limit 24) d join public.referral_codes rc on rc.product_id = d.product_id), '[]'::jsonb));
end;
$$;

create or replace function public.deal_check_save(pass text, answers jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  rc public.referral_codes;
  at timestamptz;
  gone_since timestamptz;
  shown boolean;
  newly_hidden boolean;
begin
  if not private.deal_pass_holds(pass) then return false; end if;
  update private.deal_runs set answered_at = now() where pass_hash = encode(sha256(convert_to(pass, 'UTF8')), 'hex');

  for item in select value from jsonb_array_elements(coalesce(answers -> 'feeds', '[]'::jsonb)) loop
    insert into private.deal_feeds as f (profile_id, tried_at, read_at, problem)
    select p.id, now(), case when item ->> 'problem' is null then now() end, left(item ->> 'problem', 200)
    from public.profiles p where p.id = (item ->> 'profile')::uuid
    on conflict (profile_id) do update set tried_at = now(), read_at = coalesce(excluded.read_at, f.read_at), problem = excluded.problem;
  end loop;

  -- Oldest first, so that the latest word stands.
  for item in select value from jsonb_array_elements(coalesce(answers -> 'mentions', '[]'::jsonb)) order by value ->> 'date' loop
    select c.* into rc from public.referral_codes c
    where c.product_id = (item ->> 'product')::uuid and private.deal_is_checked(c.product_id) and c.last_seen_at is not null and c.status::text <> 'retired' for update of c;
    at := (item ->> 'date')::timestamptz;
    continue when rc.product_id is null or at is null or at > now();

    shown := private.deal_status(rc.status, rc.last_seen_at, rc.ends_on, rc.limited, now())::text in ('active', 'stale');

    if (item ->> 'says' = 'same'
        -- A deal that was over does not come back with terms the creator has changed since.
        and (shown or not exists (select 1 from jsonb_array_elements(answers -> 'mentions') later
                                  where later ->> 'product' = item ->> 'product' and later ->> 'says' = 'changed' and (later ->> 'date')::timestamptz > at)))
       -- Named without its terms: enough to keep a running deal alive, not to bring back one that
       -- was over, or a sale that may have become another one.
       or (item ->> 'says' = 'named' and not rc.limited and rc.ends_on is null and shown) then
      update public.referral_codes c
      set last_seen_at = greatest(c.last_seen_at, at),
          last_seen_source_id = case when at > c.last_seen_at then null else c.last_seen_source_id end,
          link_gone_at = case when at > (c.check_result ->> 'gone_since')::timestamptz then null else c.link_gone_at end,
          check_result = case when at > c.last_seen_at
            then (coalesce(c.check_result, '{}'::jsonb) || jsonb_build_object('seen', jsonb_build_object('date', at, 'title', left(item ->> 'title', 300), 'url', left(item ->> 'url', 1000))))
                 - (case when item ->> 'says' = 'same' then 'changed' else '' end)
            else c.check_result end
      where c.product_id = rc.product_id;
    elsif item ->> 'says' = 'changed' and at::date > rc.last_seen_at::date then
      -- Other terms than the page shows. Nobody's words are rewritten here: an admin sees it on the
      -- Deals tab, the creator of a claimed page under Referral codes. They are told once, not again every week.
      update public.referral_codes c
      set check_result = coalesce(c.check_result, '{}'::jsonb) || jsonb_build_object('changed',
            jsonb_build_object('date', at, 'title', left(item ->> 'title', 300), 'url', left(item ->> 'url', 1000), 'line', left(item ->> 'line', 400)))
      where c.product_id = rc.product_id;
      if rc.check_result -> 'changed' is null then perform private.tell_about_deal(rc.product_id, 'deal_changed'); end if;
    end if;
  end loop;

  for item in select value from jsonb_array_elements(coalesce(answers -> 'links', '[]'::jsonb)) loop
    select c.* into rc from public.referral_codes c
    where c.product_id = (item ->> 'product')::uuid and private.deal_is_checked(c.product_id) and c.last_seen_at is not null for update of c;
    continue when rc.product_id is null;
    -- "Unread" (the shop turned us away, or was slow) says nothing either way: what was known stays.
    gone_since := case item ->> 'state' when 'open' then null
                    when 'gone' then coalesce((rc.check_result ->> 'gone_since')::timestamptz, now())
                    else (rc.check_result ->> 'gone_since')::timestamptz end;
    update public.referral_codes c
    set last_checked_at = now(),
        link_gone_at = case
          when item ->> 'state' = 'open' then null
          -- Six days on it is the second weekly run. A creator who has named it since knows better than one server's answer.
          when item ->> 'state' = 'gone' and gone_since <= now() - interval '6 days' and c.last_seen_at < gone_since then coalesce(c.link_gone_at, now())
          else c.link_gone_at end,
        check_result = jsonb_strip_nulls((coalesce(c.check_result, '{}'::jsonb) - 'offer' - 'http')
          || jsonb_build_object('link', item ->> 'state', 'http', item -> 'http', 'offer', item -> 'offer', 'gone_since', gone_since))
    where c.product_id = rc.product_id
    returning c.link_gone_at is not null and rc.link_gone_at is null into newly_hidden;
    if newly_hidden then perform private.tell_about_deal(rc.product_id, 'deal_hidden'); end if;
  end loop;

  perform public.refresh_code_status();
  return true;
end;
$$;

-- A feed that cannot be read is Favolist's to mend, whoever the page belongs to.
create or replace function public.seed_deal_feeds() returns table (username text, display_name text, has_feed boolean, tried_at timestamptz, read_at timestamptz, problem text)
language sql stable security definer set search_path = '' as $$
  select p.username::text, p.display_name, f.url is not null, f.tried_at, f.read_at, f.problem
  from private.deal_feeds f join public.profiles p on p.id = f.profile_id
  where private.is_admin() and p.curation_status in ('curated', 'claimed') order by p.display_name
$$;

-- ---------------------------------------------------------------------------
-- What a creator may write
-- ---------------------------------------------------------------------------
-- The check now reads rows their owner can also write. Its own columns are
-- therefore not theirs to fill: a made-up date or a malformed finding would
-- otherwise stop the run for everybody. This runs as whoever writes, so inside
-- the pipeline's functions (which run as their owner) it changes nothing.
create function private.creator_writes_deal() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' or new.last_seen_at is null or old.last_seen_at is null then
    -- Typed in: nobody has seen it in a source, and nothing checks it.
    new.last_seen_at := null; new.first_seen_at := null; new.last_seen_source_id := null;
    new.link_gone_at := null; new.last_checked_at := null; new.check_result := null;
    return new;
  end if;
  new.first_seen_at := old.first_seen_at;
  new.last_checked_at := old.last_checked_at;
  if new.last_seen_at is distinct from old.last_seen_at then
    -- "Still on", said by the creator: as good as a mention, and it counts from now. What was found
    -- is answered; only since when the link has been gone is kept, so that it is not hidden again for it.
    new.last_seen_at := now();
    new.last_seen_source_id := null;
    new.link_gone_at := null;
    new.check_result := case when old.check_result ? 'gone_since'
      then jsonb_build_object('link', 'gone', 'gone_since', old.check_result -> 'gone_since') end;
  else
    new.last_seen_source_id := old.last_seen_source_id;
    new.link_gone_at := old.link_gone_at;
    new.check_result := old.check_result;
  end if;
  return new;
end;
$$;
-- Triggers run in the order of their names: before "runs_again", which reads last_seen_at.
create trigger referral_codes_creator_writes before insert or update on public.referral_codes
  for each row execute function private.creator_writes_deal();

revoke execute on function private.deal_is_checked(uuid), private.tell_about_deal(uuid, text), private.creator_writes_deal() from public, anon, authenticated;
