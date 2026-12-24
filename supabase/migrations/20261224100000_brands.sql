-- One logo per brand, shared by its products (Vini's backlog, 14 Dec 2026).
--
-- Until now each product kept its own copy of its brand's logo, so the same
-- logo was fetched and stored once per product, and a wrong one had to be
-- put right once per product. A brand is now a row of its own:
--
--   * brands.logo_url is shown by every product of that brand;
--   * brands.badge says how: the logo alone, the logo with the name, or
--     (as before) decided by the logo's shape in the browser;
--   * products.brand_id is filled by the database from the brand's name, so
--     nothing that writes a product has to know about it;
--   * products.show_brand_logo is the creator's way to leave the logo off
--     one product (a different company of the same name, say).
--
-- products.brand_logo_url stays: it is what a product shows while its brand
-- has no shared logo. Nothing is deleted here.
--
-- Who may set a shared logo: an admin only. It appears on other creators'
-- pages, so a logo found by one creator stays on that creator's product.

-- The spelling that makes two names the same brand: "WHOOP" and "Whoop",
-- "Slow-Mag" and "Slow Mag". Letters are otherwise left as they are.
create function private.brand_key(name text) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(lower(translate(name, '®™©', '')), '[[:space:]_-]+', ' ', 'g')), '');
$$;

create table public.brands (
  id          uuid primary key default gen_random_uuid(),
  key         text not null unique,
  name        text not null check (length(btrim(name)) > 0),
  logo_url    text,          -- always a Supabase Storage URL, never a hotlink
  badge       text not null default 'auto' check (badge in ('auto', 'logo', 'logo_name')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger brands_touch before update on public.brands
  for each row execute function public.touch_updated_at();

alter table public.brands enable row level security;
-- A brand without a logo may come from somebody's unpublished draft: it is nobody else's business.
create policy "brands with a logo are readable" on public.brands
  for select using (logo_url is not null or (select private.is_admin()));
create policy "admins edit brands" on public.brands
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
-- Rows are made by the trigger below, never through the API.
revoke insert, update, delete, truncate on public.brands from anon, authenticated;
grant update (logo_url, badge) on public.brands to authenticated;

alter table public.products
  add column brand_id uuid references public.brands (id) on delete set null,
  add column show_brand_logo boolean not null default true;
create index products_brand_idx on public.products (brand_id);

-- A book's "brand" is its author, who is not a brand. A product is a book when
-- it sits in a list called Books or was queued as one (most new creators file
-- theirs under "Fiction", "Mindset books" and so on). So a product with a
-- brand's name but no brand_id is a book, and the badge never names its author.
create function private.is_book_product(product uuid, list uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lists l where l.id = list and btrim(l.name) ~* '^books?$')
      or exists (select 1 from public.candidates c where c.matched_product_id = product and c.item_kind = 'book');
$$;

-- A product's brand, by its name; made on first sight.
create function private.link_brand() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  wanted text := private.brand_key(new.brand);
begin
  new.brand_id := null;
  if wanted is null or private.is_book_product(new.id, new.list_id) then
    return new;
  end if;
  insert into public.brands (key, name) values (wanted, btrim(new.brand)) on conflict (key) do nothing;
  select b.id into new.brand_id from public.brands b where b.key = wanted;
  return new;
end;
$$;
create trigger products_link_brand before insert or update of brand, list_id on public.products
  for each row execute function private.link_brand();

-- Approving makes the product first and ties the candidate to it afterwards,
-- so only then is it known to be a book.
create function private.unlink_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.products set brand_id = null where id = new.matched_product_id and brand_id is not null;
  return null;
end;
$$;
create trigger candidates_unlink_author after insert or update of matched_product_id on public.candidates
  for each row when (new.matched_product_id is not null and new.item_kind = 'book') execute function private.unlink_author();

-- The letters of a name or an address, for telling whether a page is the brand's own (src/lib/brands/site.ts has the same rule).
create function private.brand_letters(value text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(translate(lower(value), 'øåäáàöóòüúéèêíñç', 'oaaaaooouueeeinc'), '[^a-z0-9]', '', 'g');
$$;

-- The products there are now: link them (the trigger does the work), then
-- give each brand the newest logo a curated product found on the brand's own
-- site. A logo found on a retailer's page may be the retailer's, so it stays
-- on its one product.
update public.products set brand = brand where brand is not null;

update public.brands b set logo_url = found.logo
from (
  select distinct on (pr.brand_id) pr.brand_id, pr.brand_logo_url as logo
  from public.products pr
  join public.profiles p on p.id = pr.owner_id and p.curation_status = 'curated'
  where pr.brand_id is not null and pr.brand_logo_url is not null
    and length(private.brand_letters(pr.brand)) >= 3
    and strpos(private.brand_letters(regexp_replace(pr.source_domain, '\.[^.]+$', '')), private.brand_letters(pr.brand)) > 0
  order by pr.brand_id, pr.created_at desc
) found
where found.brand_id = b.id;

-- The Brands screen, in one answer (a list of rows would be cut at the API's
-- thousand): every brand with a product on a curated or public page, how many
-- products it has, and their pages, where its logo can be looked for.
create function public.seed_brands() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'logo_url', b.logo_url, 'badge', b.badge, 'products', x.products, 'pages', x.pages
  ) order by b.key), '[]'::jsonb)
  from public.brands b
  join (
    select pr.brand_id, count(*)::int as products,
           coalesce(jsonb_agg(distinct pr.source_url) filter (where pr.source_url is not null), '[]'::jsonb) as pages
    from public.products pr join public.profiles p on p.id = pr.owner_id
    where pr.brand_id is not null and (p.curation_status = 'curated' or private.product_is_public(pr.id))
    group by pr.brand_id
  ) x on x.brand_id = b.id
  where private.is_admin();
$$;

-- The brand of one product (none for a book, which is then said), for whoever runs the pipeline (a hidden curated profile's products cannot be read directly).
create function public.seed_brand_of(product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', b.id, 'name', b.name, 'logo_url', b.logo_url, 'book', private.is_book_product(pr.id, pr.list_id))
  from public.products pr left join public.brands b on b.id = pr.brand_id
  where pr.id = product and private.is_admin();
$$;

-- The shared logo for a name as a creator types it (only brands that have one; the access rule above applies).
create function public.brand_named(wanted text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('logo_url', b.logo_url, 'badge', b.badge)
  from public.brands b where b.key = private.brand_key(wanted) and b.logo_url is not null;
$$;

revoke execute on function public.seed_brands(), public.seed_brand_of(uuid), public.brand_named(text) from public, anon;
grant execute on function public.seed_brands(), public.seed_brand_of(uuid), public.brand_named(text) to authenticated;

-- Shared logos live in a folder of their own, brands/, not in the folder of
-- whoever fetched them: that one is emptied when its owner deletes their account.
create policy "admins upload brand logos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'images' and (storage.foldername(name))[1] = 'brands' and (select private.is_admin()));
create policy "admins see brand logos" on storage.objects
  for select to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = 'brands' and (select private.is_admin()));
create policy "admins delete brand logos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'images' and (storage.foldername(name))[1] = 'brands' and (select private.is_admin()));
