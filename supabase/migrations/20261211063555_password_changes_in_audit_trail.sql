-- =============================================================================
-- OMSU-GUIDE · Migration 11 · Password changes show in the audit trail
-- =============================================================================
-- Passwords live in Supabase Auth, which the audit trail does not cover. The
-- API writes this time whenever one is changed or reset, so the trail shows
-- that it happened and who did it. The password itself is never stored here.
alter table public.profiles add column password_changed_at timestamptz;
comment on column public.profiles.password_changed_at is
  'When the password was last set through OMSU-GUIDE (SRS 7.6, audit trail). Null until the first change.';
