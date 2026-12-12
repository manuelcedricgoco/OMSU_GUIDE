-- =============================================================================
-- OMSU-GUIDE · Database test: every other kind of change staff can save
-- (accounts, settings, reports, news, questions, offices, documents, the
-- interest check, sample records, drafts).
--
-- Run it in the Supabase SQL editor (or psql). Everything happens inside one
-- transaction that is ROLLED BACK at the end, so it leaves nothing behind.
-- The "log" value it returns should contain only lines starting "ok". The
-- review workflow itself is covered by workflow_smoke_test.sql.
-- =============================================================================
begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'staff.smoke@example.com', '{"full_name":"Smoke Staff"}');

-- As the API does it: the service role, with the staff member's id in a header.
set local role service_role;
select set_config('request.headers', '{"x-actor-id":"11111111-1111-4111-8111-111111111111"}', true);

do $$
declare
  v_steps text[] := array[
    -- name, then the statement
    'activate an account', $q$update public.profiles set full_name = 'Smoke Staff', role = 'content_admin', is_active = true, must_change_password = true where id = '11111111-1111-4111-8111-111111111111'$q$,
    'finish the first password change', $q$update public.profiles set must_change_password = false where id = '11111111-1111-4111-8111-111111111111'$q$,
    'change the site settings', $q$update public.site_settings set tagline = 'Smoke tagline', contact_email = 'smoke@example.com', website_url = 'https://example.com', updated_by = '11111111-1111-4111-8111-111111111111' where id = 1$q$,

    'receive a report', $q$insert into public.feedback (id, target_type, target_id, target_label, page_url, message, email) values ('22222222-2222-4222-8222-000000000001', 'program', null, 'BSIT', '/programs/BSIT', 'The total units look wrong here.', null)$q$,
    'resolve a report', $q$update public.feedback set status = 'resolved', admin_notes = 'Corrected', reviewed_by = '11111111-1111-4111-8111-111111111111', reviewed_at = now(), updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000001'$q$,

    'add a department', $q$insert into public.departments (id, name, code, created_by, updated_by) values ('22222222-2222-4222-8222-000000000002', 'Smoke Department', 'SMOKE3', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'edit a department', $q$update public.departments set location = 'Second floor', updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000002'$q$,
    'add an office', $q$insert into public.campus_offices (id, name, office_type, services, department_id, display_order, is_published, created_by, updated_by) values ('22222222-2222-4222-8222-000000000003', 'Smoke Office', 'office', array['Advising'], '22222222-2222-4222-8222-000000000002', 1, true, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'edit an office', $q$update public.campus_offices set office_hours = 'Monday to Friday', updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000003'$q$,
    'delete an office', $q$delete from public.campus_offices where id = '22222222-2222-4222-8222-000000000003'$q$,

    'add news', $q$insert into public.announcements (id, title, content, category, start_date, status, created_by, updated_by) values ('22222222-2222-4222-8222-000000000004', 'Smoke news', 'Something happens soon.', 'general', current_date, 'draft', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'publish news', $q$update public.announcements set status = 'published', published_at = now(), published_by = '11111111-1111-4111-8111-111111111111', updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000004'$q$,
    'delete news', $q$delete from public.announcements where id = '22222222-2222-4222-8222-000000000004'$q$,
    'add a question and answer', $q$insert into public.faqs (id, question, answer, category, display_order, is_published, created_by, updated_by) values ('22222222-2222-4222-8222-000000000005', 'Smoke question?', 'Smoke answer.', 'general', 1, true, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'delete a question and answer', $q$delete from public.faqs where id = '22222222-2222-4222-8222-000000000005'$q$,
    'add a glossary term', $q$insert into public.glossary_terms (id, term, definition, related_terms, is_published, created_by, updated_by) values ('22222222-2222-4222-8222-000000000006', 'Smoke term', 'What a smoke term means.', array['Unit'], true, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'delete a glossary term', $q$delete from public.glossary_terms where id = '22222222-2222-4222-8222-000000000006'$q$,
    'add a link', $q$insert into public.external_links (id, label, url, category, display_order, is_published, created_by, updated_by) values ('22222222-2222-4222-8222-000000000007', 'Smoke link', 'https://example.com/page', 'official', 1, true, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'delete a link', $q$delete from public.external_links where id = '22222222-2222-4222-8222-000000000007'$q$,

    'add an interest area', $q$insert into public.interest_categories (id, slug, name, display_order, is_active, created_by, updated_by) values ('22222222-2222-4222-8222-000000000008', 'smoke_area', 'Smoke area', 99, true, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'add an interest question', $q$insert into public.assessment_questions (id, prompt, allow_multiple, max_choices, display_order, is_active, created_by, updated_by) values ('22222222-2222-4222-8222-000000000009', 'Which smoke do you like?', true, 2, 99, true, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'add an answer', $q$insert into public.assessment_options (id, question_id, label, display_order, created_by, updated_by) values ('22222222-2222-4222-8222-000000000010', '22222222-2222-4222-8222-000000000009', 'All of them', 1, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'weigh an answer', $q$insert into public.assessment_option_weights (option_id, category_id, weight) values ('22222222-2222-4222-8222-000000000010', '22222222-2222-4222-8222-000000000008', 3)$q$,
    'clear the weights of an answer', $q$delete from public.assessment_option_weights where option_id = '22222222-2222-4222-8222-000000000010'$q$,
    'match a program to an interest area', $q$insert into public.program_interest_categories (program_id, category_id, weight) select id, '22222222-2222-4222-8222-000000000008', 5 from public.programs limit 1$q$,
    'clear the interest areas of a program', $q$delete from public.program_interest_categories where category_id = '22222222-2222-4222-8222-000000000008'$q$,
    'delete an interest question with its answers', $q$delete from public.assessment_questions where id = '22222222-2222-4222-8222-000000000009'$q$,
    'delete an interest area', $q$delete from public.interest_categories where id = '22222222-2222-4222-8222-000000000008'$q$,

    'draft a program', $q$insert into public.programs (id, department_id, program_name, program_code, duration_years, created_by, updated_by) values ('22222222-2222-4222-8222-000000000011', '22222222-2222-4222-8222-000000000002', 'Smoke Program', 'SMOKEP', 4, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'draft a career', $q$insert into public.career_pathways (id, program_id, career_title, required_skills, is_regulated, regulation_note, created_by, updated_by) values ('22222222-2222-4222-8222-000000000012', '22222222-2222-4222-8222-000000000011', 'Smoke Specialist', array['Patience'], true, 'Needs a license.', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'edit a draft career', $q$update public.career_pathways set industry = 'Testing', updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000012'$q$,
    'draft a curriculum', $q$insert into public.curriculum_versions (id, program_id, version_name, effective_school_year, status, created_by, updated_by) values ('22222222-2222-4222-8222-000000000013', '22222222-2222-4222-8222-000000000011', 'Smoke Curriculum', '2026-2027', 'draft', '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'place subjects in a curriculum', $q$insert into public.curriculum_subjects (curriculum_version_id, subject_id, year_level, semester, subject_category, display_order, notes, created_by, updated_by) select '22222222-2222-4222-8222-000000000013', id, 1, case row_number() over (order by subject_code) when 1 then 'first' else 'second' end, 'major', 1, null, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111' from (select id, subject_code from public.subjects order by subject_code limit 2) s$q$,
    'add a prerequisite', $q$insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id, requisite_type, created_by) select later.id, earlier.subject_id, 'prerequisite', '11111111-1111-4111-8111-111111111111' from public.curriculum_subjects later join public.curriculum_subjects earlier on earlier.curriculum_version_id = later.curriculum_version_id and earlier.semester = 'first' where later.curriculum_version_id = '22222222-2222-4222-8222-000000000013' and later.semester = 'second'$q$,
    'remove a prerequisite', $q$delete from public.subject_prerequisites where curriculum_subject_id in (select id from public.curriculum_subjects where curriculum_version_id = '22222222-2222-4222-8222-000000000013')$q$,

    'upload a document', $q$insert into public.academic_documents (id, title, document_type, file_path, original_filename, mime_type, file_size, department_id, program_id, verification_status, is_public, uploaded_by, updated_by) values ('22222222-2222-4222-8222-000000000014', 'Smoke document', 'curriculum', 'smoke/a.pdf', 'a.pdf', 'application/pdf', 1000, '22222222-2222-4222-8222-000000000002', '22222222-2222-4222-8222-000000000011', 'pending', false, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'return a document', $q$update public.academic_documents set verification_status = 'rejected', is_public = false, review_notes = 'Unreadable scan', verified_by = null, verified_at = null, updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000014'$q$,
    'verify a document', $q$update public.academic_documents set verification_status = 'verified', is_public = true, review_notes = null, verified_by = '11111111-1111-4111-8111-111111111111', verified_at = now(), updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000014'$q$,
    'link a document to a curriculum', $q$update public.curriculum_versions set document_id = '22222222-2222-4222-8222-000000000014', updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000013'$q$,
    'link a document to a published curriculum', $q$update public.curriculum_versions set document_id = '22222222-2222-4222-8222-000000000014', updated_by = '11111111-1111-4111-8111-111111111111' where id = (select id from public.curriculum_versions where status = 'published' limit 1)$q$,
    'hide a document', $q$update public.academic_documents set is_public = false, updated_by = '11111111-1111-4111-8111-111111111111' where id = '22222222-2222-4222-8222-000000000014'$q$,
    'upload another document', $q$insert into public.academic_documents (id, title, document_type, file_path, original_filename, mime_type, file_size, uploaded_by, updated_by) values ('22222222-2222-4222-8222-000000000015', 'Smoke picture', 'other', 'general/b.png', 'b.png', 'image/png', 1000, '11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111')$q$,
    'delete an unverified document', $q$delete from public.academic_documents where id = '22222222-2222-4222-8222-000000000015'$q$,

    'empty a draft curriculum', $q$delete from public.curriculum_subjects where curriculum_version_id = '22222222-2222-4222-8222-000000000013'$q$,
    'delete a draft curriculum', $q$delete from public.curriculum_versions where id = '22222222-2222-4222-8222-000000000013'$q$,
    'delete a draft career', $q$delete from public.career_pathways where id = '22222222-2222-4222-8222-000000000012'$q$
  ];
  -- Marking a sample record as checked must work on published records too.
  -- (Skipped once the sample data is gone.)
  v_sample_tables constant text[] := array['programs', 'subjects', 'career_pathways', 'curriculum_versions', 'departments', 'announcements', 'faqs', 'glossary_terms', 'external_links', 'campus_offices'];
  v_table text;
  v_count integer;
  v_log text := '';
begin
  foreach v_table in array v_sample_tables loop
    execute format('select count(*) from public.%I where is_sample', v_table) into v_count;
    if v_count > 0 then
      v_steps := v_steps || array['mark a sample record as checked (' || v_table || ')',
        format($q$update public.%1$I set is_sample = false, updated_by = '11111111-1111-4111-8111-111111111111' where id = (select id from public.%1$I where is_sample limit 1)$q$, v_table)];
    end if;
  end loop;

  for i in 1 .. array_length(v_steps, 1) by 2 loop
    begin
      execute v_steps[i + 1];
      get diagnostics v_count = row_count;
      v_log := v_log || case when v_count > 0 then 'ok   ' else 'FAIL (no rows) ' end || v_steps[i] || E'\n';
    exception when others then
      v_log := v_log || 'FAIL ' || v_steps[i] || ': ' || sqlerrm || E'\n';
    end;
  end loop;

  -- Every change above must be in the audit trail under the staff member's name
  -- (except receiving a report, which is a visitor's action).
  select count(*) into v_count from public.audit_logs where created_at = now() and user_id is distinct from '11111111-1111-4111-8111-111111111111';
  v_log := v_log || case when v_count <= 1 then 'ok   ' else 'FAIL (' || v_count || ' unnamed) ' end || E'the audit trail names who made each change\n';
  select count(distinct entity_type) into v_count from public.audit_logs where created_at = now();
  v_log := v_log || case when v_count >= 17 then 'ok   ' else 'FAIL ' end || 'the audit trail covers ' || v_count || E' kinds of record\n';
  select count(*) into v_count from public.audit_logs where created_at = now() and entity_type = 'feedback' and action = 'create';
  v_log := v_log || case when v_count = 0 then 'ok   ' else 'FAIL ' end || E'visitors'' reports are not logged as staff actions\n';

  perform set_config('smoke.log', v_log, true);
end;
$$;

select current_setting('smoke.log', true) as log;

rollback;
