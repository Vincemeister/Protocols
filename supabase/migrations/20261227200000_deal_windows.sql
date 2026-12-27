-- How long a found deal stays on a page (Vince, 27 Dec 2026). Until now every
-- code was muted six weeks after its creator last mentioned it and hidden
-- after twelve. Right for a Christmas code, too strict for a partnership that
-- runs for years and is simply not mentioned for three months.
--
--   ongoing            shown for 183 days after the last mention, muted
--                      ("Not seen since …") until 365, then hidden
--   limited            the creator says it is for a while but not until when
--                      ("for a limited time", a sale): hidden after 42 days
--   with an end date   shown with that date ("Ends 30 Nov") and hidden once it
--                      is over, whatever the last mention
--
-- The pages work this out themselves from the dates whenever they are made
-- (dealState, src/lib/data/deal.ts), so nothing has to run for a deal to
-- disappear. private.deal_status() is the same rule for the stored status;
-- tests/database.test.ts holds the two against each other.

alter table public.referral_codes
  add column ends_on date,                             -- the last day it is valid, when the source says so
  add column limited boolean not null default false;   -- for a while, without saying until when

alter table public.candidates
  add column deal_ends    date,
  add column deal_limited boolean not null default false;

-- An end date is over when that day has ended everywhere on earth (UTC-12):
-- half a day into the next one, UTC.
create function private.deal_status(status public.referral_status, last_seen_at timestamptz, ends_on date, limited boolean, as_of timestamptz)
returns public.referral_status
language sql stable set search_path = '' as $$
  select (case
    when status::text = 'retired' then 'retired'
    when ends_on is not null and as_of >= (ends_on::timestamp at time zone 'UTC') + interval '36 hours' then 'expired'
    when last_seen_at is null then status::text          -- typed in by its creator: theirs to take down
    when ends_on is not null then 'active'
    when limited then case when last_seen_at >= as_of - interval '1008 hours' then 'active' else 'expired' end    -- 42 days
    when last_seen_at >= as_of - interval '4392 hours' then 'active'                                              -- 183 days
    when last_seen_at >= as_of - interval '8760 hours' then 'stale'                                               -- 365 days
    else 'expired' end)::public.referral_status
$$;

create or replace function public.refresh_code_status(as_of timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  changed integer;
begin
  update public.referral_codes rc
  set status = private.deal_status(rc.status, rc.last_seen_at, rc.ends_on, rc.limited, as_of)
  where rc.status is distinct from private.deal_status(rc.status, rc.last_seen_at, rc.ends_on, rc.limited, as_of);
  get diagnostics changed = row_count;
  return changed;
end;
$$;

-- Whatever moves the last mention: a last day from before the new mention goes,
-- because the offer is evidently running again.
create function private.deal_runs_again() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.last_seen_at > old.last_seen_at and new.ends_on = old.ends_on
     and new.ends_on < (new.last_seen_at at time zone 'UTC')::date then new.ends_on := null; end if;
  return new;
end;
$$;
create trigger referral_codes_runs_again before update of last_seen_at on public.referral_codes
  for each row execute function private.deal_runs_again();

-- "Seen again", now with what the new mention says about its end, if anything.
drop function public.touch_code(uuid, text, uuid, text);
create function public.touch_code(target_profile uuid, seen_code text, seen_in uuid, product_hint text default null, ends date default null, for_a_while boolean default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  seen_at timestamptz;
  touched integer;
begin
  select coalesce(s.published_at, s.fetched_at) into seen_at
  from public.sources s where s.id = seen_in and s.profile_id = target_profile;
  if seen_at is null then
    raise exception 'source % is not one of profile %', seen_in, target_profile;
  end if;

  update public.referral_codes rc
  set last_seen_at = greatest(coalesce(rc.last_seen_at, seen_at), seen_at),
      first_seen_at = least(coalesce(rc.first_seen_at, seen_at), seen_at),
      last_seen_source_id = case when rc.last_seen_at is null or seen_at >= rc.last_seen_at then seen_in else rc.last_seen_source_id end,
      -- An older mention says nothing about how long the offer runs now.
      ends_on = case when rc.last_seen_at > seen_at then rc.ends_on
                     else coalesce(ends, rc.ends_on) end,
      limited = case when rc.last_seen_at > seen_at then rc.limited else coalesce(for_a_while, rc.limited) end
  from public.products p
  where p.id = rc.product_id
    and p.owner_id = target_profile
    and upper(rc.code) = upper(btrim(seen_code))
    and (
      product_hint is null
      or p.name ilike '%' || product_hint || '%'
      or p.brand ilike '%' || product_hint || '%'
      or rc.link ilike '%' || product_hint || '%'
    );
  get diagnostics touched = row_count;
  perform public.refresh_code_status();
  return touched;
end;
$$;
revoke execute on function public.touch_code(uuid, text, uuid, text, date, boolean) from public, anon, authenticated;

-- Approving copies the candidate's code to the product; this adds how long it
-- runs, and gives an offer from an old source its age at once.
create function private.deal_window_from_candidate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.matched_product_id is null or new.status not in ('approved', 'merged')
     or (nullif(btrim(new.code), '') is null and nullif(btrim(new.code_url), '') is null) then return null; end if;
  update public.referral_codes rc
  set ends_on = new.deal_ends, limited = new.deal_limited,
      status = private.deal_status(rc.status, rc.last_seen_at, new.deal_ends, new.deal_limited, now())
  where rc.product_id = new.matched_product_id
    and rc.last_seen_at is not null;                     -- a code its creator typed in since is not ours to change
  return null;
end;
$$;
create trigger candidates_deal_window after insert or update of status, matched_product_id, deal_ends, deal_limited on public.candidates
  for each row execute function private.deal_window_from_candidate();

-- As in 20261224210000_curation_at_scale.sql, without its own copy of the six and twelve weeks.
create or replace function public.seed_approve_many(items jsonb) returns table (candidate uuid, product uuid, problem text)
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
begin
  perform private.must_be_admin();
  if jsonb_typeof(items) is distinct from 'array' then raise exception 'nothing to approve'; end if;
  if jsonb_array_length(items) > 50 then raise exception 'at most 50 at a time'; end if;
  for item in select value from jsonb_array_elements(items) loop
    candidate := (item ->> 'candidate')::uuid;
    product := null;
    problem := null;
    -- Its own block: a refusal undoes this one only.
    begin
      product := public.seed_approve(candidate, (item ->> 'list')::uuid, null, item ->> 'review');
    exception when others then
      product := null;
      problem := sqlerrm;
    end;
    return next;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- The deals already on the pages: what their own words say about their end.
-- Read on 27 Dec 2026, every offer last mentioned within the past year.
-- ---------------------------------------------------------------------------
update public.candidates c
set deal_ends = said.ends::date, deal_limited = said.ends is null
from (values
  ('tim.ferriss',      'Go to EightSleep.com/Tim',              '2026-11-30'),  -- "valid through November 30"
  ('tim.ferriss',      'For an early Black Friday',             '2026-11-30'),  -- code BFCM: Black Friday to Cyber Monday
  ('tim.ferriss',      'Their Black Friday/Cyber Monday event', '2026-11-30'),
  ('chris.williamson', 'Plus a 30-day money-back',              '2026-11-23'),  -- Jaspr, 9 Nov: "for two weeks only"
  ('chris.williamson', 'Best of all, there’s',                  null),          -- Timeline: "this week with their Prime Day sale"
  ('andrew.huberman',  'If you would like to try Joovv',        null),          -- "their biggest sale of the year"
  ('andrew.huberman',  'Right now, AG1 is running',             null),          -- "for a limited time"
  ('andre.duqum',      'Visit sleep.me slash know thyself',     null),          -- "only for a limited time"
  ('andre.duqum',      'And if you need a last minute',         null),          -- OneSkin: "for a limited time"
  ('rich.roll',        'Free shipping, a 99-day',               null),          -- Ridge: "friends and family sale"
  ('rich.roll',        'If you are ready',                      null),          -- ProLon: "for a limited time"
  ('rich.roll',        'And right now for a limited',           null)           -- AG1: "for a limited time only"
) as said (username, deal_from, ends), public.profiles p
where p.username::text = said.username and c.profile_id = p.id and c.deal_from = said.deal_from;

select public.refresh_code_status();
