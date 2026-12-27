-- The weekly deal check (Vince, 27 Dec 2026: "routinely check those deals if
-- they're active or not"). Two cheap questions about every deal on a curated page:
--
--   1. Did the creator name it again? Podcast show notes and stored newsletters
--      are searched for its code or address. If so, last_seen_at moves, and the
--      ageing rule (private.deal_status) does the rest.
--   2. Does its link still open? One that answers "not found" in two weekly
--      runs in a row is hidden (link_gone_at), until it opens or is named again.
--
-- No code is ever tried at a checkout.
--
-- How it runs: pg_cron wakes private.deal_check_tick() every five minutes for
-- two hours on Monday morning. While something is due, it makes a one-time
-- pass (private.deal_runs) and sends it to the app's /api/deals/check, which
-- fetches a batch of work with it, reads the pages and hands the answers back.
-- So the app needs no key to the database, and a stranger who calls the
-- address gets nothing. More creators mean more five-minute batches, not
-- longer ones.

alter table public.referral_codes add column link_gone_at timestamptz;   -- hidden since: the link was gone in two runs in a row

-- Where a profile's new episodes are listed, and when they were last read.
create table private.deal_feeds (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  url        text check (url ~ '^https://'),   -- null: only stored newsletters are searched
  tried_at   timestamptz,
  read_at    timestamptz,                      -- the last time it could be read
  problem    text
);

create table private.deal_runs (
  id         uuid primary key default gen_random_uuid(),
  pass_hash  text not null unique,             -- the pass itself is only ever sent, never kept
  started_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  answered_at timestamptz
);

-- What is due: not looked at in the past five days. Pages a creator has
-- claimed are theirs, and so is a code somebody typed in (no last_seen_at).
create function private.deal_feeds_due() returns table (profile_id uuid, url text, since timestamptz, read_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, f.url, greatest(f.read_at - interval '14 days', now() - interval '1 year'), f.read_at
  from public.profiles p left join private.deal_feeds f on f.profile_id = p.id
  where p.curation_status = 'curated'
    and (f.tried_at is null or f.tried_at < now() - interval '5 days')
    and exists (select 1 from public.products pr join public.referral_codes rc on rc.product_id = pr.id
                where pr.owner_id = p.id and rc.last_seen_at is not null and rc.status::text <> 'retired')
  order by f.tried_at nulls first, p.id
$$;

-- Links are only opened for deals that are on a page, or would be if their link worked.
create function private.deal_links_due() returns table (product_id uuid)
language sql stable security definer set search_path = '' as $$
  select rc.product_id
  from public.referral_codes rc join public.products pr on pr.id = rc.product_id join public.profiles p on p.id = pr.owner_id
  where p.curation_status = 'curated' and rc.last_seen_at is not null and rc.link ~* '^https?://'
    and private.deal_status(rc.status, rc.last_seen_at, rc.ends_on, rc.limited, now())::text in ('active', 'stale')
    and (rc.last_checked_at is null or rc.last_checked_at < now() - interval '5 days')
  order by rc.last_checked_at nulls first, rc.product_id
$$;

create function private.deal_pass_holds(pass text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.deal_runs r
                 where r.pass_hash = encode(sha256(convert_to(pass, 'UTF8')), 'hex') and r.expires_at > now() and r.answered_at is null)
$$;

create function private.new_deal_pass() returns text
language plpgsql security definer set search_path = '' as $$
declare
  pass text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from private.deal_runs where started_at < now() - interval '60 days';
  insert into private.deal_runs (pass_hash) values (encode(sha256(convert_to(pass, 'UTF8')), 'hex'));
  return pass;
end;
$$;

-- One batch for whoever holds a pass; null for anybody else.
create function public.deal_check_work(pass text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.deal_pass_holds(pass) then return null; end if;
  return jsonb_build_object(
    'feeds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'profile', f.profile_id, 'url', f.url, 'since', coalesce(f.since, now() - interval '1 year'),
        'deals', (select jsonb_agg(jsonb_build_object('product', pr.id, 'code', rc.code, 'link', rc.link, 'benefit', rc.benefit_text, 'brand', pr.brand))
                  from public.products pr join public.referral_codes rc on rc.product_id = pr.id
                  where pr.owner_id = f.profile_id and rc.last_seen_at is not null and rc.status::text <> 'retired'),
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

-- The answers: { feeds: [{ profile, problem? }],
--                mentions: [{ product, says: same | named | changed, date, title, url, line }],
--                links: [{ product, state: open | gone | unread, http?, offer? }] }
-- Whatever does not belong to a curated page is passed over. Good for one use.
create function public.deal_check_save(pass text, answers jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  rc public.referral_codes;
  at timestamptz;
  gone_since timestamptz;
  shown boolean;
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
    select c.* into rc from public.referral_codes c join public.products pr on pr.id = c.product_id join public.profiles p on p.id = pr.owner_id
    where c.product_id = (item ->> 'product')::uuid and p.curation_status = 'curated' and c.last_seen_at is not null and c.status::text <> 'retired' for update of c;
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
      -- Other terms than the page shows. Nobody's words are rewritten here: an admin sees it on the Deals tab.
      update public.referral_codes c
      set check_result = coalesce(c.check_result, '{}'::jsonb) || jsonb_build_object('changed',
            jsonb_build_object('date', at, 'title', left(item ->> 'title', 300), 'url', left(item ->> 'url', 1000), 'line', left(item ->> 'line', 400)))
      where c.product_id = rc.product_id;
    end if;
  end loop;

  for item in select value from jsonb_array_elements(coalesce(answers -> 'links', '[]'::jsonb)) loop
    select c.* into rc from public.referral_codes c join public.products pr on pr.id = c.product_id join public.profiles p on p.id = pr.owner_id
    where c.product_id = (item ->> 'product')::uuid and p.curation_status = 'curated' and c.last_seen_at is not null for update of c;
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
    where c.product_id = rc.product_id;
  end loop;

  perform public.refresh_code_status();
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- The Deals tab
-- ---------------------------------------------------------------------------
create function public.seed_deals() returns table (
  product_id uuid, username text, display_name text, name text, address text, code text, link text, benefit text,
  status text, last_seen_at timestamptz, ends_on date, limited boolean, link_gone_at timestamptz, checked_at timestamptz, result jsonb
)
language sql stable security definer set search_path = '' as $$
  select pr.id, p.username::text, p.display_name, pr.name, '/' || p.username || '/' || l.slug || '/' || pr.slug, rc.code, rc.link, rc.benefit_text,
         rc.status::text, rc.last_seen_at, rc.ends_on, rc.limited, rc.link_gone_at, rc.last_checked_at, rc.check_result
  from public.referral_codes rc join public.products pr on pr.id = rc.product_id join public.lists l on l.id = pr.list_id join public.profiles p on p.id = pr.owner_id
  where private.is_admin() and p.curation_status = 'curated' and rc.last_seen_at is not null and rc.status::text <> 'retired'
  order by p.display_name, pr.name
$$;

create function public.seed_deal_feeds() returns table (username text, display_name text, has_feed boolean, tried_at timestamptz, read_at timestamptz, problem text)
language sql stable security definer set search_path = '' as $$
  select p.username::text, p.display_name, f.url is not null, f.tried_at, f.read_at, f.problem
  from private.deal_feeds f join public.profiles p on p.id = f.profile_id
  where private.is_admin() and p.curation_status = 'curated' order by p.display_name
$$;

-- The terms as the creator gives them now. With them, the mention that brought them counts as the last one.
create function public.seed_set_deal_terms(product uuid, terms text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must_be_admin();
  if nullif(btrim(terms), '') is null or length(terms) > 200 then raise exception 'terms are 1 to 200 characters'; end if;
  update public.referral_codes rc
  set benefit_text = btrim(terms),
      last_seen_at = greatest(rc.last_seen_at, (rc.check_result #>> '{changed,date}')::timestamptz),
      check_result = rc.check_result - 'changed' - 'offer'
  from public.products pr join public.profiles p on p.id = pr.owner_id
  where rc.product_id = product and pr.id = product and p.curation_status = 'curated' and rc.last_seen_at is not null;
  if not found then raise exception 'not a deal the pipeline may change'; end if;
  perform public.refresh_code_status();
end;
$$;

-- Taken off its page for good ("retired"), or put back to whatever its age says.
create function public.seed_retire_deal(product uuid, retired boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must_be_admin();
  update public.referral_codes rc set status = (case when retired then 'retired' else 'active' end)::public.referral_status
  from public.products pr join public.profiles p on p.id = pr.owner_id
  where rc.product_id = product and pr.id = product and p.curation_status = 'curated' and rc.last_seen_at is not null;
  if not found then raise exception 'not a deal the pipeline may change'; end if;
  perform public.refresh_code_status();
end;
$$;

-- ---------------------------------------------------------------------------
-- The weekly run
-- ---------------------------------------------------------------------------
create function private.deal_check_tick(site text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.deal_feeds_due()) and not exists (select 1 from private.deal_links_due()) then return 'nothing due'; end if;
  perform net.http_post(url := site || '/api/deals/check', body := jsonb_build_object('pass', private.new_deal_pass()), timeout_milliseconds := 60000);
  return 'asked';
end;
$$;

revoke execute on function private.deal_feeds_due(), private.deal_links_due(), private.deal_pass_holds(text), private.new_deal_pass(), private.deal_check_tick(text)
  from public, anon, authenticated;
revoke execute on function public.seed_deals(), public.seed_deal_feeds(), public.seed_set_deal_terms(uuid, text), public.seed_retire_deal(uuid, boolean) from public, anon;

-- The shows of the creators whose pages have deals. A new curated creator gets a row here too (docs/seed-runbook.md).
insert into private.deal_feeds (profile_id, url)
select p.id, f.url from (values
  ('ali.abdaal',       'https://feeds.transistor.fm/deep-dive-with-ali-abdaal'),
  ('andre.duqum',      'https://feeds.megaphone.fm/MIERM5969615016'),
  ('andrew.huberman',  'https://feeds.megaphone.fm/hubermanlab'),
  ('chris.williamson', 'https://feeds.megaphone.fm/modernwisdom'),
  ('joe.rogan',        'https://feeds.megaphone.fm/GLT1412515089'),
  ('lex.fridman',      'https://lexfridman.com/feed/podcast/'),
  ('rich.roll',        'https://feeds.megaphone.fm/the-rich-roll-podcast'),
  ('steven.bartlett',  'https://rss2.flightcast.com/xmsftuzjjykcmqwolaqn6mdn'),
  ('tim.ferriss',      'https://rss.art19.com/tim-ferriss-show'),
  ('tom.bilyeu',       'https://rss.art19.com/tom-bilyeus-impact-theory')
) as f (username, url) join public.profiles p on p.username::text = f.username;

-- Mondays from 10:00 to 11:55 in Bali. The tests' Postgres has neither
-- extension. When the site moves to its own domain, schedule it again with
-- the new address (cron.schedule replaces a job of the same name).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    perform cron.schedule('weekly-deal-check', '*/5 2-3 * * 1', $job$select private.deal_check_tick('https://protocols-omega-sand.vercel.app')$job$);
  end if;
end;
$$;
