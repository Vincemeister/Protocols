-- Two more kinds of notification, for the weekly deal check on a page its
-- creator has claimed (20261229120100_deal_checks_claimed.sql). On their own
-- because Postgres does not let a new enum value be used in the transaction
-- that adds it.
alter type public.notification_kind add value if not exists 'deal_hidden';   -- its link was gone twice, so it is off the page
alter type public.notification_kind add value if not exists 'deal_changed';  -- the creator gave other terms than the page shows
