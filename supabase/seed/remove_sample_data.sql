-- =============================================================================
-- OMSU-GUIDE · REMOVE SAMPLE DATA
--
-- Permanently deletes every record still marked is_sample = true, so the site
-- can go live with verified records only. Run it in the Supabase SQL editor
-- (or psql) once the real programs, subjects and curricula are encoded.
--
-- Kept on purpose:
--   * records a content administrator marked verified (is_sample = false);
--   * sample records that verified records still depend on, such as a sample
--     subject used in a verified curriculum, or a sample department that
--     staff accounts belong to. The report at the end lists what remains, so
--     an administrator can re-point or verify those records and run this again;
--   * the general glossary, FAQs, links and assessment questions, which are
--     not marked sample. Review them in the admin portal.
--
-- Everything is removed in one transaction: if any step fails, nothing is
-- deleted. Deletions are recorded in the audit log without a staff account.
-- =============================================================================
begin;

-- Sample records are deleted outside the review workflow, including published
-- ones, so the workflow flag is switched on for this transaction only.
select set_config('app.workflow', 'on', true);

-- 1. Sample submissions in the review queue.
delete from public.review_requests where is_sample;

-- 2. Sample curriculum versions (their subject lists and requisites cascade).
delete from public.curriculum_versions where is_sample;

-- 3. Sample career pathways.
delete from public.career_pathways where is_sample;

-- 4. Sample programs nothing verified depends on.
delete from public.programs p
 where p.is_sample
   and not exists (select 1 from public.curriculum_versions v where v.program_id = p.id)
   and not exists (select 1 from public.career_pathways c where c.program_id = p.id);

-- 5. Sample subjects no remaining curriculum uses.
delete from public.subjects s
 where s.is_sample
   and not exists (select 1 from public.curriculum_subjects cs where cs.subject_id = s.id)
   and not exists (select 1 from public.subject_prerequisites sp where sp.prerequisite_subject_id = s.id);

-- 6. Sample departments nothing depends on.
delete from public.departments d
 where d.is_sample
   and not exists (select 1 from public.programs p where p.department_id = d.id)
   and not exists (select 1 from public.subjects s where s.department_id = d.id)
   and not exists (select 1 from public.profiles pr where pr.department_id = d.id)
   and not exists (select 1 from public.academic_documents ad where ad.department_id = d.id);

-- 7. Other sample content.
delete from public.announcements where is_sample;
delete from public.campus_offices where is_sample;
delete from public.glossary_terms where is_sample;
delete from public.faqs where is_sample;
delete from public.external_links where is_sample;

-- 8. Open submissions about records that no longer exist. Closed ones stay as history.
delete from public.review_requests r
 where r.status in ('draft', 'submitted', 'under_review', 'approved')
   and not case r.entity_type
         when 'program' then exists (select 1 from public.programs x where x.id = r.entity_id)
         when 'subject' then exists (select 1 from public.subjects x where x.id = r.entity_id)
         when 'career_pathway' then exists (select 1 from public.career_pathways x where x.id = r.entity_id)
         when 'curriculum_version' then exists (select 1 from public.curriculum_versions x where x.id = r.entity_id)
         else true
       end;

-- What is still marked sample (all zeros means the site is free of sample data).
select 'departments' as table_name, count(*) as still_sample from public.departments where is_sample
union all select 'programs', count(*) from public.programs where is_sample
union all select 'subjects', count(*) from public.subjects where is_sample
union all select 'curriculum_versions', count(*) from public.curriculum_versions where is_sample
union all select 'career_pathways', count(*) from public.career_pathways where is_sample
union all select 'announcements', count(*) from public.announcements where is_sample
union all select 'campus_offices', count(*) from public.campus_offices where is_sample
union all select 'faqs', count(*) from public.faqs where is_sample
union all select 'glossary_terms', count(*) from public.glossary_terms where is_sample
union all select 'external_links', count(*) from public.external_links where is_sample
union all select 'review_requests', count(*) from public.review_requests where is_sample;

commit;
