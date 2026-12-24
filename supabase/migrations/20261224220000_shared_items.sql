-- One product, everyone who recommends it (24 Dec 2026).
--
-- A product row belongs to one creator: it is their review, in their list,
-- with their link. When Rich Roll and Kevin Rose both recommend the same
-- creatine, that is two rows, and until now nothing said they are the same
-- thing. This migration adds that: an *item* is the thing itself, and each
-- product points at its item.
--
--   private.items       the thing: a name for whoever looks at the table, and its shared pictures
--   private.item_keys   how it is recognised: a key made from brand and name (several may lead to one item)
--   products.item_id    which thing a creator's product is
--   products.is_book    a book is recognised by title and author, anything else by brand and name
--   reviews.sponsored   the creator was paid to say it: shown, labelled, and never counted as a recommendation
--
-- Items live in the `private` schema, closed to the API: the table also
-- knows products nobody may see yet (drafts, hidden profiles). A visitor
-- only ever sees the item_id of products they can already read, and two
-- products with the same item_id are the same thing.
--
-- Matching is by exact key, never by likeness: a wrong "also recommended by"
-- puts words about one product under another, which is worse than a missed
-- one. What the key forgives is how a name is written (case, accents,
-- punctuation, "The", a repeated brand, a book's subtitle, an author's
-- middle initial). What it misses is joined by hand: seed_same_item().
--
-- Everything here is done by triggers, so approving, typing in a product and
-- renaming one all go through it, and no existing function changes.

create table private.items (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,                      -- as the first product had it; only for reading this table
  brand       text,
  image_urls  text[] not null default '{}',       -- the shared set, copied to every curated product of this item
  created_at  timestamptz not null default now()
);

create table private.item_keys (
  key      text primary key,
  item_id  uuid not null references private.items (id) on delete cascade
);
create index item_keys_item_idx on private.item_keys (item_id);

alter table public.products
  add column item_id uuid references private.items (id) on delete restrict,
  add column is_book boolean;                     -- null: not known
create index products_item_idx on public.products (item_id);

alter table public.reviews add column sponsored boolean not null default false;

-- ---------------------------------------------------------------------------
-- The key
-- ---------------------------------------------------------------------------

-- "Can’t Hurt Me" and "Can't hurt me" → "cant hurt me"; "Gabor Maté" → "gabor mate".
create function private.item_words(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    translate(
      regexp_replace(lower(coalesce(t, '')), U&'[''\2018\2019`]', '', 'g'),
      'àáâãäåçèéêëìíîïñòóôõöøùúûüýÿ', 'aaaaaaceeeeiiiinoooooouuuuyy'),
    '[^a-z0-9]+', ' ', 'g'));
$$;

-- Null when a product cannot be told apart safely: no brand, or nothing left of the name.
create function private.item_key(name text, brand text, book boolean) returns text
language plpgsql immutable set search_path = '' as $$
declare
  n text;
  b text;
  first_author text;
begin
  if coalesce(book, false) then
    -- "Awareness: Conversations with the Masters" is "Awareness". The author's surname keeps two books of one title apart.
    n := private.item_words(split_part(name, ':', 1));
    first_author := private.item_words(regexp_replace(coalesce(brand, ''), '\s*(,|&|;|\mand\M|\mwith\M).*$', '', 'i'));
    -- "Will and Ariel Durant": the first name alone is no surname, so take the last.
    b := case when position(' ' in first_author) > 0 then first_author else private.item_words(brand) end;
    b := regexp_replace(b, ' (jr|sr|phd|md|ii|iii)$', '');
    b := substring(b from '[^ ]+$');
  else
    n := private.item_words(regexp_replace(name, '\([^)]*\)', ' ', 'g'));
    b := regexp_replace(regexp_replace(private.item_words(brand), '^the ', ''), ' (app|inc|llc|ltd|co)$', '');
  end if;
  n := regexp_replace(n, '^(the|a|an) ', '');
  -- "Momentous Creatine" by Momentous and "Creatine" by Momentous are one product.
  if not coalesce(book, false) and b <> '' and starts_with(n, b || ' ') then
    n := substring(n from length(b) + 2);
  end if;
  if coalesce(n, '') = '' or coalesce(b, '') = '' then return null; end if;
  return case when coalesce(book, false) then 'book' else 'thing' end || '|' || b || '|' || n;
end;
$$;

-- The item a key leads to, made if it is new.
create function private.item_for(k text, name text, brand text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  item uuid;
begin
  if k is null then return null; end if;
  select i.item_id into item from private.item_keys i where i.key = k;
  if item is not null then return item; end if;
  insert into private.items (name, brand) values (btrim(name), nullif(btrim(brand), '')) returning id into item;
  insert into private.item_keys (key, item_id) values (k, item) on conflict (key) do nothing;
  if not found then
    -- Someone else added the same key a moment ago: theirs stands.
    delete from private.items i where i.id = item;
    select i.item_id into item from private.item_keys i where i.key = k;
  end if;
  return item;
end;
$$;

-- ---------------------------------------------------------------------------
-- Linking a product to its item
-- ---------------------------------------------------------------------------

create function private.link_product_item() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  k text;
  shared text[];
begin
  -- A printed book's Amazon address carries its ISBN: ten digits, where everything else has a letter code.
  if new.is_book is null and new.source_url ~* '^https?://([a-z0-9-]+\.)*amazon\.[a-z.]+/(.*/)?(dp|gp/product)/[0-9]{9}[0-9x]([/?#]|$)' then
    new.is_book := true;
  end if;

  k := private.item_key(new.name, new.brand, new.is_book);
  if tg_op = 'INSERT' then
    new.item_id := private.item_for(k, new.name, new.brand);
  elsif old.item_id is null or k is distinct from private.item_key(old.name, old.brand, old.is_book) then
    new.item_id := private.item_for(k, new.name, new.brand);
  elsif new.item_id is distinct from old.item_id and coalesce(current_setting('favolist.moving_items', true), '') <> 'on' then
    -- The link is worked out here or set by an admin (seed_same_item); a creator cannot attach their product to something else.
    new.item_id := old.item_id;
  end if;

  -- A curated product without pictures starts with the ones its item already has.
  if new.item_id is not null and coalesce(cardinality(new.image_urls), 0) = 0 and new.image_url is null
     and exists (select 1 from public.profiles p where p.id = new.owner_id and p.curation_status <> 'claimed') then
    select i.image_urls into shared from private.items i where i.id = new.item_id;
    if cardinality(shared) > 0 then
      new.image_urls := shared;
      new.image_url := shared[1];
    end if;
  end if;
  return new;
end;
$$;
create trigger products_link_item before insert or update of name, brand, is_book, source_url, item_id on public.products
  for each row execute function private.link_product_item();

-- An item nobody has any more is forgotten.
create function private.forget_empty_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.item_id is not null and (tg_op = 'DELETE' or new.item_id is distinct from old.item_id) then
    delete from private.items i
    where i.id = old.item_id and not exists (select 1 from public.products p where p.item_id = i.id);
  end if;
  return null;
end;
$$;
create trigger products_forget_item after delete or update on public.products
  for each row execute function private.forget_empty_item();

-- ---------------------------------------------------------------------------
-- One set of pictures for every curated copy
-- ---------------------------------------------------------------------------
-- Changing the pictures of one curated product (a better page, a new order)
-- changes them for the item, and so for every curated product of it. A
-- creator's own products are never touched and never give their pictures away.
create function private.share_item_pictures() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.item_id is null or coalesce(cardinality(new.image_urls), 0) = 0 then return null; end if;
  if not exists (select 1 from public.profiles p where p.id = new.owner_id and p.curation_status <> 'claimed') then return null; end if;

  if tg_op = 'UPDATE' and new.image_urls is distinct from old.image_urls and new.item_id is not distinct from old.item_id then
    update private.items i set image_urls = new.image_urls where i.id = new.item_id and i.image_urls is distinct from new.image_urls;
    if found then
      update public.products pr
      set image_urls = new.image_urls, image_url = new.image_urls[1]
      from public.profiles p
      where pr.item_id = new.item_id and pr.id <> new.id and p.id = pr.owner_id and p.curation_status <> 'claimed'
        and pr.image_urls is distinct from new.image_urls;
    end if;
  else
    -- Newly linked: it gives the item its first pictures, and never replaces the ones others already show.
    update private.items i set image_urls = new.image_urls where i.id = new.item_id and cardinality(i.image_urls) = 0;
  end if;
  return null;
end;
$$;
create trigger products_share_pictures after insert or update of image_urls, item_id, is_book, name, brand, source_url on public.products
  for each row execute function private.share_item_pictures();

-- ---------------------------------------------------------------------------
-- What the approval queue knows about a product
-- ---------------------------------------------------------------------------
-- Approving records which product a candidate became. That is the moment to
-- carry over whether it is a book, and whether the creator was paid to say
-- it: a product counts as sponsored while every mention of it is a sponsor's read.
create function private.mark_product_from_candidate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  paid boolean;
begin
  if new.matched_product_id is null or new.status not in ('approved', 'merged') then return null; end if;
  update public.products p set is_book = (new.item_kind = 'book')
  where p.id = new.matched_product_id and new.item_kind is not null and p.is_book is distinct from (new.item_kind = 'book');

  select bool_and(c.speaker = 'sponsor_read') into paid
  from public.candidates c where c.matched_product_id = new.matched_product_id and c.status in ('approved', 'merged');
  update public.reviews r set sponsored = coalesce(paid, false)
  where r.product_id = new.matched_product_id and r.sponsored is distinct from coalesce(paid, false);
  return null;
end;
$$;
create trigger candidates_mark_product after insert or update of status, matched_product_id, item_kind, speaker on public.candidates
  for each row execute function private.mark_product_from_candidate();

-- ---------------------------------------------------------------------------
-- By hand: the matches the key misses, and the ones it gets wrong
-- ---------------------------------------------------------------------------

-- "These two products are the same thing": everything linked to the second's
-- item moves to the first's, and so will anything later that carries its key.
create function private.same_item(product uuid, other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  keep uuid;
  gone uuid;
begin
  select p.item_id into keep from public.products p where p.id = product;
  select p.item_id into gone from public.products p where p.id = other;
  if keep is null or gone is null then raise exception 'both products need a brand first'; end if;
  if keep = gone then return; end if;
  update private.item_keys k set item_id = keep where k.item_id = gone;
  perform set_config('favolist.moving_items', 'on', true);
  update public.products p set item_id = keep where p.item_id = gone;
  perform set_config('favolist.moving_items', '', true);
end;
$$;

-- "This one is something else": the product gets an item of its own, which no key leads to.
create function private.own_item(product uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pr public.products;
  own uuid;
begin
  select * into pr from public.products p where p.id = product;
  if pr.id is null then raise exception 'no such product'; end if;
  insert into private.items (name, brand) values (pr.name, pr.brand) returning id into own;
  perform set_config('favolist.moving_items', 'on', true);
  update public.products p set item_id = own where p.id = product;
  perform set_config('favolist.moving_items', '', true);
end;
$$;

-- The two above are for the project's owner (the SQL editor, a seeding session); these are the same for an admin signed in to the app.
create function public.seed_same_item(product uuid, other uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform private.same_item(product, other);
end;
$$;
create function public.seed_own_item(product uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform private.own_item(product);
end;
$$;
revoke execute on function private.same_item(uuid, uuid), private.own_item(uuid), private.item_for(text, text, text) from public, anon, authenticated;
revoke execute on function public.seed_same_item(uuid, uuid), public.seed_own_item(uuid) from public, anon;
grant execute on function public.seed_same_item(uuid, uuid), public.seed_own_item(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- What is already here
-- ---------------------------------------------------------------------------
-- The bookkeeping dates stay as they are: nobody edited anything.
alter table public.products disable trigger products_touch;
alter table public.reviews  disable trigger reviews_touch;

update public.products p set is_book = k.book
from (select c.matched_product_id as id, bool_or(c.item_kind = 'book') as book
      from public.candidates c where c.status in ('approved', 'merged') and c.item_kind is not null group by 1) k
where p.id = k.id;
-- Fires the link for every product that has none yet (its is_book did not change above).
update public.products p set name = p.name where p.item_id is null;

update public.reviews r set sponsored = true
from (select c.matched_product_id as id from public.candidates c
      where c.status in ('approved', 'merged') and c.matched_product_id is not null
      group by 1 having bool_and(c.speaker = 'sponsor_read')) s
where r.product_id = s.id;

alter table public.products enable trigger products_touch;
alter table public.reviews  enable trigger reviews_touch;

-- /creators is an app address now, so it may not be a username. (/most-recommended
-- cannot be one: usernames have no hyphens.) A rule of its own beside the older list.
alter table public.profiles add constraint profiles_username_not_creators check (username::text <> 'creators');

create or replace function public.username_available(candidate text) returns boolean
language sql stable security definer set search_path = '' as $$
  select candidate ~ '^[a-z0-9._]{3,30}$'
    and candidate not in (
      'about', 'admin', 'api', 'auth', 'brand', 'claim', 'codes', 'contact', 'create', 'creators', 'dev', 'explore',
      'favolist', 'follows', 'home', 'legal', 'lists', 'new', 'notifications', 'privacy', 'products',
      'referrals', 'requests', 'saved', 'search', 'settings', 'static', 'terms', 'welcome', 'www'
    )
    and not exists (select 1 from public.profiles p where p.username = candidate::public.citext);
$$;
