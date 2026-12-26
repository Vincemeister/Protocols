-- Likes are gone from the app (Vince, 26 Dec 2026): saving a product is the
-- signal, and a public count of a few likes says nothing good about anyone.
--
-- Apply this only once the version of the app that no longer reads
-- product_like_counts is live: the version before it cannot load a page
-- without that view. Every like is deleted with the table.

drop view public.product_like_counts;
drop table public.likes;
