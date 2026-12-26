-- Protocols: the routines a creator follows, step by step, with the products
-- they use for a step beside it (Vince, 26 Dec 2026: "not only a product
-- listing up, but then also a synthesizer of the protocols people use. With
-- the products"; he chose a tab on the profile).
--
-- Three rules, and the database keeps them:
--   * a quoted protocol comes from ONE source, and its introduction, step
--     titles, steps and closing words are word for word in it (private.quote_in, the rule
--     reviews follow). A routine put together from several years would be one
--     nobody ever followed;
--   * a step points at products of the same creator. The products stay in
--     their lists; one may stand beside steps of several protocols;
--   * what a creator asked for holds here too: a product they asked down is
--     not shown beside a step, and once they asked for less of their writing
--     to be quoted their protocols are not public, because a protocol is
--     nothing but their writing. Undoing the request brings both back.
--
-- Nothing in the app writes these tables yet; docs/seed-runbook.md says how
-- a protocol gets in.

create table public.protocols (
  id                   uuid primary key default gen_random_uuid(),
  owner_id             uuid not null references public.profiles (id) on delete cascade,
  slug                 text not null check (slug ~ '^[a-z0-9-]{1,80}$'),
  name                 text not null check (length(btrim(name)) > 0),   -- ours, short: "Oral care"
  intro                text check (length(intro) <= 20000),
  outro                text check (length(outro) <= 20000),              -- what the creator says after the last step
  position             integer not null default 0,
  published_at         timestamptz,                                     -- null: a draft, only its owner sees it
  is_verbatim          boolean not null default false,                  -- quoted from a source, not written on Favolist
  source_id            uuid references public.sources (id) on delete set null,
  source_title         text,                                            -- copied: visitors may not read `sources`
  source_url           text,
  source_published_at  timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (owner_id, slug)
);

create table public.protocol_steps (
  id           uuid primary key default gen_random_uuid(),
  protocol_id  uuid not null references public.protocols (id) on delete cascade,
  position     integer not null,
  title        text not null check (length(btrim(title)) > 0),
  body         text check (length(body) <= 20000),                      -- a blank line starts a paragraph, "- " a list item
  unique (protocol_id, position)
);

create table public.protocol_step_products (
  step_id     uuid not null references public.protocol_steps (id) on delete cascade,
  product_id  uuid not null references public.products (id) on delete cascade,
  position    integer not null default 0,
  primary key (step_id, product_id)
);
create index protocol_step_products_product_idx on public.protocol_step_products (product_id);

create trigger protocols_touch before update on public.protocols
  for each row execute function public.touch_updated_at();

-- The tab's address: /<username>/protocols may not be a list.
alter table public.lists add constraint lists_slug_not_protocols check (slug <> 'protocols');

-- ---------------------------------------------------------------------------
-- Word for word
-- ---------------------------------------------------------------------------

-- List markers are ours, for the page to draw a list; the words are the source's.
create function private.step_in_source(step text, source uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sources s
    where s.id = source
      and private.quote_in(regexp_replace(step, '^- ', '', 'gn'), regexp_replace(s.raw_text, '^- ', '', 'gn'))
  );
$$;
revoke execute on function private.step_in_source(text, uuid) from public, anon, authenticated;

create function private.check_protocol() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_verbatim then return new; end if;
  -- The source may be deleted later (source_id then goes empty); the words were checked when they came in.
  if new.source_id is null and tg_op = 'UPDATE' and new.intro is not distinct from old.intro and new.outro is not distinct from old.outro and old.is_verbatim then return new; end if;
  if not exists (select 1 from public.sources s where s.id = new.source_id and s.profile_id = new.owner_id) then
    raise exception 'a quoted protocol needs a source of the same creator';
  end if;
  if new.intro is not null and not private.step_in_source(new.intro, new.source_id) then
    raise exception 'the introduction is not word for word in its source';
  end if;
  if new.outro is not null and not private.step_in_source(new.outro, new.source_id) then
    raise exception 'the closing words are not word for word in their source';
  end if;
  if exists (
    select 1 from public.protocol_steps t where t.protocol_id = new.id
      and not (private.step_in_source(t.title, new.source_id) and (t.body is null or private.step_in_source(t.body, new.source_id)))
  ) then
    raise exception 'a step is not word for word in its source';
  end if;
  return new;
end;
$$;
create trigger protocols_check before insert or update of intro, outro, is_verbatim, source_id, owner_id on public.protocols
  for each row execute function private.check_protocol();

create function private.check_protocol_step() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.protocols;
begin
  select * into p from public.protocols where id = new.protocol_id;
  if p.is_verbatim and not (private.step_in_source(new.title, p.source_id) and (new.body is null or private.step_in_source(new.body, p.source_id))) then
    raise exception 'a step is not word for word in its source';
  end if;
  return new;
end;
$$;
create trigger protocol_steps_check before insert or update of title, body, protocol_id on public.protocol_steps
  for each row execute function private.check_protocol_step();

create function private.check_step_product() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.protocol_steps t
    join public.protocols p on p.id = t.protocol_id
    join public.products pr on pr.owner_id = p.owner_id
    where t.id = new.step_id and pr.id = new.product_id
  ) then
    raise exception 'a step can only show a product of the same creator';
  end if;
  return new;
end;
$$;
create trigger protocol_step_products_check before insert or update on public.protocol_step_products
  for each row execute function private.check_step_product();

-- ---------------------------------------------------------------------------
-- Who may read
-- ---------------------------------------------------------------------------
create function private.protocol_is_visible(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.protocols pt join public.profiles p on p.id = pt.owner_id
    where pt.id = target and (
      (pt.published_at is not null and p.is_public and not private.quotes_only(p.id))
      or p.id = (select private.current_profile_id())
    )
  );
$$;
create function private.step_is_visible(target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.protocol_steps t where t.id = target and private.protocol_is_visible(t.protocol_id));
$$;

alter table public.protocols              enable row level security;
alter table public.protocol_steps         enable row level security;
alter table public.protocol_step_products enable row level security;

create policy "public protocols are readable" on public.protocols
  for select using ((select private.protocol_is_visible(id)));
create policy "steps follow their protocol" on public.protocol_steps
  for select using ((select private.protocol_is_visible(protocol_id)));
create policy "step products follow their step and product" on public.protocol_step_products
  for select using (
    (select private.step_is_visible(step_id))
    and ((select private.product_is_public(product_id)) or (select private.owns_product(product_id)))
  );

-- Read-only through the API: there is no screen that writes them.
revoke insert, update, delete, truncate on public.protocols, public.protocol_steps, public.protocol_step_products from anon, authenticated;
