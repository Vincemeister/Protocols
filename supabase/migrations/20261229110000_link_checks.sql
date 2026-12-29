-- Do the product links still work? The Monday deal check looks at the deals'
-- links only; this looks at where "Go to product" leads, for every product of
-- a curated page. Each link is opened about once a month, and one that was
-- gone again a week later. Nothing on a page changes by itself: the Links tab
-- of the curation screen shows what an admin should give a new link.
--
-- It runs like the deal check (20261227210000_deal_checks.sql), with the same
-- one-time passes: pg_cron wakes private.link_check_tick(), which calls the
-- app's /api/links/check while something is due.
--
-- Amazon is left out: it answers every automatic visit with "service
-- unavailable", so its 600 or so links would only ever come back unread.

create table private.product_links (
  product_id uuid primary key references public.products (id) on delete cascade,
  url        text not null,        -- the address that was opened; another one on the product means: not checked yet
  state      text not null check (state in ('open', 'gone', 'home', 'unread')),
  http       int,
  gone_since timestamptz,          -- the first of the visits in a row that found nothing
  checked_at timestamptz not null default now(),
  works      boolean not null default false   -- an admin opened it and it is fine: not opened again
);

create function private.links_due() returns table (product_id uuid, url text)
language sql stable security definer set search_path = '' as $$
  select pr.id, pr.source_url
  from public.products pr join public.profiles p on p.id = pr.owner_id left join private.product_links l on l.product_id = pr.id and l.url = pr.source_url
  where p.curation_status = 'curated' and pr.source_url ~* '^https?://'
    and pr.source_url !~* '^https?://([^/]*\.)?(amazon\.[a-z.]+|amzn\.[a-z.]+|a\.co)(/|$)'
    and not coalesce(l.works, false)
    and (l.checked_at is null
         or l.checked_at < now() - case when l.state in ('gone', 'home') then interval '5 days' else interval '26 days' end)
  order by l.checked_at nulls first, pr.id
$$;

-- One batch for whoever holds a pass; null for anybody else.
create function public.link_check_work(pass text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.deal_pass_holds(pass) then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('product', d.product_id, 'link', d.url)) from (select * from private.links_due() limit 24) d), '[]'::jsonb);
end;
$$;

-- The answers: [{ product, link, state: open | gone | home | unread, http? }]. Good for one use.
create function public.link_check_save(pass text, answers jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.deal_pass_holds(pass) then return false; end if;
  update private.deal_runs set answered_at = now() where pass_hash = encode(sha256(convert_to(pass, 'UTF8')), 'hex');
  insert into private.product_links as l (product_id, url, state, http, gone_since, checked_at)
  select distinct on (pr.id) pr.id, pr.source_url, a ->> 'state', (a ->> 'http')::int, case when a ->> 'state' in ('gone', 'home') then now() end, now()
  from jsonb_array_elements(coalesce(answers, '[]'::jsonb)) a
  join public.products pr on pr.id = (a ->> 'product')::uuid and pr.source_url = a ->> 'link'
  join public.profiles p on p.id = pr.owner_id and p.curation_status = 'curated'
  on conflict (product_id) do update set
    url = excluded.url, state = excluded.state, http = excluded.http, checked_at = excluded.checked_at, works = false,
    -- "Unread" (the shop turned us away, or was slow) says nothing either way: what was known stays.
    gone_since = case when l.url <> excluded.url then excluded.gone_since
                      when excluded.state = 'open' then null
                      else coalesce(l.gone_since, excluded.gone_since) end;
  return true;
end;
$$;

-- For the Links tab.
create function public.seed_links() returns table (
  product_id uuid, display_name text, name text, address text, link text, state text, gone_since timestamptz, checked_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  select pr.id, p.display_name, pr.name, '/' || p.username || '/' || l.slug || '/' || pr.slug, pr.source_url, case when c.works then 'open' else c.state end, c.gone_since, c.checked_at
  from public.products pr join public.lists l on l.id = pr.list_id join public.profiles p on p.id = pr.owner_id
  join private.product_links c on c.product_id = pr.id and c.url = pr.source_url
  where private.is_admin() and p.curation_status = 'curated'
  order by p.display_name, pr.name, pr.id
$$;

create function public.seed_set_link(product uuid, link text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must_be_admin();
  if link !~* '^https?://[^/[:space:]]+\.[^/[:space:]]+' or link ~ '[[:space:]]' or length(link) > 2000 then raise exception 'not a web address'; end if;
  update public.products pr
  set source_url = link, source_domain = regexp_replace(lower(substring(link from '^[^/]+//([^/?#:]+)')), '^www\.', '')
  from public.profiles p where pr.id = product and p.id = pr.owner_id and p.curation_status = 'curated';
  if not found then raise exception 'not a product the pipeline may change'; end if;
end;
$$;

-- The admin opened it and it works: some shops send only automatic visits away.
create function public.seed_link_works(product uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.must_be_admin();
  update private.product_links l set works = true where l.product_id = product;
  if not found then raise exception 'not a checked link'; end if;
end;
$$;

create function private.link_check_tick(site text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.links_due()) then return 'nothing due'; end if;
  perform net.http_post(url := site || '/api/links/check', body := jsonb_build_object('pass', private.new_deal_pass()), timeout_milliseconds := 60000);
  return 'asked';
end;
$$;

revoke all on private.product_links from public, anon, authenticated;
revoke execute on function private.links_due(), private.link_check_tick(text) from public, anon, authenticated;
revoke execute on function public.seed_links(), public.seed_set_link(uuid, text), public.seed_link_works(uuid) from public, anon;

-- Mondays from 12:00 to 14:55 in Bali, after the deals. As there, schedule it again when the site gets its own domain.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule('weekly-link-check', '*/5 4-6 * * 1', $job$select private.link_check_tick('https://protocols-omega-sand.vercel.app')$job$);
  end if;
end;
$$;
