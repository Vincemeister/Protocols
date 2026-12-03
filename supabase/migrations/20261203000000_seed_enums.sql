-- Seed pipeline, step 1 of 2: new values for an existing type.
--
-- Postgres will not let a new enum value be used in the transaction that adds
-- it, so these two lines live in their own migration, ahead of the one that
-- uses them (20261203000100_seed_pipeline.sql).
--
--   stale    a code that has not been seen in its creator's sources for a
--            while: still on the product page, off the Codes tab
--   retired  taken down by the creator; nothing switches it back on

alter type public.referral_status add value if not exists 'stale';
alter type public.referral_status add value if not exists 'retired';
