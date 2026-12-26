-- Other pages that show a product, for its pictures.
--
-- Many shops turn servers away (Ray-Ban, Sony, YETI, REI, Home Depot), and
-- then a product has no picture until somebody names another page by hand.
-- Whoever extracts a candidate looks its product up anyway, so they note the
-- other pages here (another shop, the maker's own site, a review), and the app
-- tries them by itself, in order, when the product's own page gives nothing.
-- Never public: `candidates` is closed to the API, and the function below
-- answers only an admin.

alter table public.candidates
  add column picture_pages text[] not null default '{}'
  check (cardinality(picture_pages) <= 5);

comment on column public.candidates.picture_pages is
  'Up to five other pages that show this very product, best first; read for its pictures when product_url gives none';

-- The pages noted for a published product, by every candidate that led to it.
create function public.seed_picture_pages(product uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(page order by reviewed desc nulls last, nth), '{}')
  from (
    select distinct on (n.page) n.page, n.nth, c.reviewed_at as reviewed
    from public.candidates c
    cross join lateral unnest(c.picture_pages) with ordinality as n(page, nth)
    where private.is_admin() and c.matched_product_id = product and c.status in ('approved', 'merged')
    order by n.page, c.reviewed_at desc nulls last, n.nth
  ) pages;
$$;

revoke execute on function public.seed_picture_pages(uuid) from public, anon;
grant execute on function public.seed_picture_pages(uuid) to authenticated;
