-- =============================================================================
-- OMSU-GUIDE · Migration 9 · Sample-data flag
--
-- 1. `is_sample` is metadata, not content: when a content administrator has
--    checked a record against official documents and clears the flag, that is
--    not a content change and needs no new review. (The API lets only content
--    administrators change it.)
-- 2. site_has_sample_data() tells the public site whether visitors can see any
--    sample record, so it can show the "sample data" banner. It runs with the
--    caller's rights, so row level security limits it to visible rows.
-- =============================================================================

create or replace function public.content_snapshot(p_row jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select p_row - array[
    'status', 'updated_at', 'updated_by', 'created_at', 'created_by', 'published_at',
    'published_by', 'submitted_by', 'submitted_at', 'approved_by', 'approved_at',
    'archived_at', 'review_notes', 'is_sample'
  ];
$$;

create or replace function public.site_has_sample_data()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.departments where is_sample)
      or exists (select 1 from public.programs where is_sample)
      or exists (select 1 from public.subjects where is_sample)
      or exists (select 1 from public.curriculum_versions where is_sample)
      or exists (select 1 from public.career_pathways where is_sample)
      or exists (select 1 from public.announcements where is_sample)
      or exists (select 1 from public.campus_offices where is_sample)
      or exists (select 1 from public.faqs where is_sample)
      or exists (select 1 from public.glossary_terms where is_sample)
      or exists (select 1 from public.external_links where is_sample);
$$;

revoke all on function public.site_has_sample_data() from public;
grant execute on function public.site_has_sample_data() to anon, authenticated, service_role;
