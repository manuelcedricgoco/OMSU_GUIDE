-- =============================================================================
-- OMSU-GUIDE · Migration 7 · Explicit grants for the API roles
--
-- This project uses Supabase's opt-in Data API default: tables and functions
-- created by postgres are not readable or callable by anon, authenticated or
-- service_role until granted. These are the least grants the system needs:
--   * anon/authenticated: SELECT on public information (RLS still limits rows)
--   * authenticated:      SELECT on profiles (RLS limits it to the signed-in user)
--   * service_role:       the API after authentication and role checks -
--                         read/write on content, read-only on the audit trail
-- =============================================================================

grant select on table
  public.departments, public.programs, public.curriculum_versions, public.subjects,
  public.curriculum_subjects, public.subject_prerequisites, public.career_pathways,
  public.announcements, public.academic_documents, public.glossary_terms, public.faqs,
  public.external_links, public.campus_offices, public.site_settings,
  public.interest_categories, public.assessment_questions, public.assessment_options,
  public.assessment_option_weights, public.program_interest_categories
to anon, authenticated;

grant select on table public.profiles to authenticated;

grant select, insert, update, delete on table
  public.departments, public.profiles, public.programs, public.curriculum_versions,
  public.subjects, public.curriculum_subjects, public.subject_prerequisites,
  public.career_pathways, public.announcements, public.academic_documents,
  public.feedback, public.review_requests, public.glossary_terms, public.faqs,
  public.external_links, public.campus_offices, public.site_settings,
  public.interest_categories, public.assessment_questions, public.assessment_options,
  public.assessment_option_weights, public.program_interest_categories
to service_role;

-- The audit trail is written only by triggers; the API may read it.
grant select on table public.audit_logs to service_role;

-- Helpers called by triggers that run with the writer's rights, plus the
-- trigger functions themselves (they cannot be called directly).
grant execute on function
  public.workflow_active(),
  public.content_snapshot(jsonb),
  public.term_rank(integer, text),
  public.request_actor_id(),
  public.set_updated_at(),
  public.audit_row_change(),
  public.prevent_audit_log_changes(),
  public.enforce_reviewed_content(),
  public.enforce_curriculum_version_rules(),
  public.enforce_curriculum_assignment_rules(),
  public.validate_subject_prerequisite(),
  public.validate_curriculum_term_change(),
  public.cleanup_requisites_after_removal(),
  public.protect_verified_documents(),
  public.protect_last_system_admin()
to service_role;

-- Supabase's RLS auto-enable event trigger function is not an API endpoint
-- (flagged by the security advisor as callable by anon/authenticated).
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end;
$$;
