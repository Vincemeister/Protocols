-- A third kind of notification: someone asked something about a curated page
-- (20261224040100_page_requests.sql). On its own because Postgres does not
-- let a new enum value be used in the transaction that adds it.
alter type public.notification_kind add value if not exists 'request';
