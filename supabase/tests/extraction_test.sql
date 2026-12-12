-- =============================================================================
-- OMSU-GUIDE · Database test: turning a checked AI reading of a curriculum file
-- into a draft curriculum (apply_curriculum_extraction).
--
-- Run it in the Supabase SQL editor (or psql). Everything happens inside one
-- transaction that is ROLLED BACK at the end, so it leaves nothing behind.
-- The "log" value it returns should contain only lines starting "ok".
-- =============================================================================
begin;

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'reader.smoke@example.com', '{"full_name":"Smoke Reader"}'),
  ('11111111-1111-4111-8111-111111111112', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'other.smoke@example.com', '{"full_name":"Other Department"}');

-- As the API does it: the service role, with the staff member's id in a header.
set local role service_role;
select set_config('request.headers', '{"x-actor-id":"11111111-1111-4111-8111-111111111111"}', true);

do $$
declare
  c_actor constant uuid := '11111111-1111-4111-8111-111111111111';
  c_other constant uuid := '11111111-1111-4111-8111-111111111112';
  c_department constant uuid := '33333333-3333-4333-8333-000000000001';
  c_other_department constant uuid := '33333333-3333-4333-8333-000000000002';
  c_program constant uuid := '33333333-3333-4333-8333-000000000003';
  c_document constant uuid := '33333333-3333-4333-8333-000000000004';
  c_reading constant uuid := '33333333-3333-4333-8333-000000000005';
  v_shared public.subjects;
  v_rows jsonb;
  v_version public.curriculum_versions;
  v_count integer;
  v_log text := '';
begin
  update public.profiles set full_name = 'Smoke Reader', role = 'content_admin', is_active = true, must_change_password = false where id = c_actor;
  insert into public.departments (id, name, code, created_by, updated_by)
  values (c_department, 'Smoke Department', 'SMOKE4', c_actor, c_actor),
         (c_other_department, 'Other Smoke Department', 'SMOKE5', c_actor, c_actor);
  update public.profiles set full_name = 'Other Department', role = 'department_rep', department_id = c_other_department, is_active = true, must_change_password = false where id = c_other;
  insert into public.programs (id, department_id, program_name, program_code, duration_years, created_by, updated_by)
  values (c_program, c_department, 'Smoke Program', 'SMOKEX', 4, c_actor, c_actor);
  insert into public.academic_documents (id, title, document_type, file_path, original_filename, mime_type, file_size, department_id, program_id, uploaded_by, updated_by)
  values (c_document, 'Smoke prospectus', 'prospectus', 'smoke/prospectus.pdf', 'prospectus.pdf', 'application/pdf', 1000, c_department, c_program, c_actor, c_actor);

  -- A published subject that everyone shares, such as a General Education subject.
  select * into v_shared from public.subjects where status = 'published' order by subject_code limit 1;

  v_rows := jsonb_build_array(
    jsonb_build_object('subject_code', 'SMK 101', 'subject_name', 'Smoke Basics', 'units', 3, 'lecture_units', 2, 'laboratory_units', 1,
      'year_level', 1, 'semester', 'first', 'category', 'major', 'prerequisites', '[]'::jsonb, 'corequisites', '[]'::jsonb, 'note', '', 'checked', true),
    jsonb_build_object('subject_code', v_shared.subject_code, 'subject_name', v_shared.subject_name, 'units', v_shared.units,
      'year_level', 1, 'semester', 'first', 'category', v_shared.category, 'prerequisites', '[]'::jsonb, 'corequisites', '[]'::jsonb, 'checked', true),
    jsonb_build_object('subject_code', 'SMK 102', 'subject_name', 'More Smoke', 'units', 3,
      'year_level', 1, 'semester', 'second', 'category', 'major', 'prerequisites', '["smk 101"]'::jsonb, 'corequisites', '[]'::jsonb,
      'note', '2nd year standing', 'checked', true)
  );
  insert into public.curriculum_extractions (id, document_id, program_id, status, rows, created_by, updated_by)
  values (c_reading, c_document, c_program, 'ready', v_rows, c_actor, c_actor);
  v_log := v_log || 'ok   save an AI reading' || E'\n';

  -- Each refusal: the rows, the actor, and part of the message it must give.
  declare
    v_cases jsonb := jsonb_build_array(
      jsonb_build_array('refuses rows nobody ticked', jsonb_set(v_rows, '{0,checked}', 'false'), c_actor, 'Tick every subject'),
      jsonb_build_array('refuses two subjects with one code', jsonb_set(v_rows, '{2,subject_code}', '"smk 101"'), c_actor, 'use the same code'),
      jsonb_build_array('refuses a requisite that is not in the list', jsonb_set(v_rows, '{2,prerequisites}', '["SMK 999"]'), c_actor, 'SMK 999 is not in the list'),
      jsonb_build_array('refuses a prerequisite in the same term', jsonb_set(v_rows, '{2,semester}', '"first"'), c_actor, 'earlier term'),
      jsonb_build_array('refuses a representative of another department', v_rows, c_other, 'your department'),
      jsonb_build_array('refuses an empty list', '[]'::jsonb, c_actor, 'at least one subject')
    );
    v_case jsonb;
  begin
    for v_case in select value from jsonb_array_elements(v_cases) loop
      begin
        perform public.apply_curriculum_extraction(c_reading, v_case -> 1, 'Smoke Read ' || md5(v_case ->> 0), '2026-2027', (v_case ->> 2)::uuid);
        v_log := v_log || 'FAIL (accepted) ' || (v_case ->> 0) || E'\n';
      exception when others then
        v_log := v_log || case when sqlerrm ilike '%' || (v_case ->> 3) || '%' then 'ok   ' else 'FAIL (' || sqlerrm || ') ' end || (v_case ->> 0) || E'\n';
      end;
    end loop;
  end;

  select count(*) into v_count from public.curriculum_versions where program_id = c_program;
  v_log := v_log || case when v_count = 0 then 'ok   ' else 'FAIL ' end || E'a refused reading leaves nothing behind\n';

  v_version := public.apply_curriculum_extraction(c_reading, v_rows, 'Smoke Read Curriculum', '2026-2027', c_actor);
  v_log := v_log || case when v_version.status = 'draft' and v_version.program_id = c_program then 'ok   ' else 'FAIL ' end || E'makes a draft curriculum\n';
  v_log := v_log || case when v_version.document_id is null then 'ok   ' else 'FAIL ' end || E'links the file only once it is verified\n';

  select count(*) into v_count from public.curriculum_subjects where curriculum_version_id = v_version.id;
  v_log := v_log || case when v_count = 3 then 'ok   ' else 'FAIL (' || v_count || ') ' end || E'places every subject\n';

  select count(*) into v_count from public.subjects where subject_code in ('SMK 101', 'SMK 102') and status = 'draft' and department_id = c_department;
  v_log := v_log || case when v_count = 2 then 'ok   ' else 'FAIL (' || v_count || ') ' end || E'adds new subjects as drafts of the department\n';

  select count(*) into v_count from public.subjects where lower(subject_code) = lower(v_shared.subject_code) and lower(subject_name) = lower(v_shared.subject_name);
  v_log := v_log || case when v_count = 1 then 'ok   ' else 'FAIL (' || v_count || ') ' end || E'reuses a subject that is already in the list\n';

  select count(*) into v_count
    from public.subject_prerequisites sp
    join public.curriculum_subjects cs on cs.id = sp.curriculum_subject_id
   where cs.curriculum_version_id = v_version.id and sp.requisite_type = 'prerequisite';
  v_log := v_log || case when v_count = 1 then 'ok   ' else 'FAIL (' || v_count || ') ' end || E'adds the prerequisite\n';

  select count(*) into v_count from public.curriculum_subjects where curriculum_version_id = v_version.id and notes = '2nd year standing';
  v_log := v_log || case when v_count = 1 then 'ok   ' else 'FAIL ' end || E'keeps the note of a subject\n';

  select count(*) into v_count from public.curriculum_extractions where id = c_reading and status = 'applied' and curriculum_version_id = v_version.id and applied_by = c_actor;
  v_log := v_log || case when v_count = 1 then 'ok   ' else 'FAIL ' end || E'marks the reading as used\n';

  begin
    perform public.apply_curriculum_extraction(c_reading, v_rows, 'Smoke Read Again', '2026-2027', c_actor);
    v_log := v_log || 'FAIL (accepted) ' || E'refuses to use a reading twice\n';
  exception when others then
    v_log := v_log || case when sqlerrm ilike '%not waiting%' then 'ok   ' else 'FAIL (' || sqlerrm || ') ' end || E'refuses to use a reading twice\n';
  end;

  select count(*) into v_count from public.audit_logs where created_at = now() and entity_type in ('curriculum_extractions', 'curriculum_versions', 'subjects', 'curriculum_subjects', 'subject_prerequisites') and user_id is distinct from c_actor;
  v_log := v_log || case when v_count = 0 then 'ok   ' else 'FAIL (' || v_count || ' unnamed) ' end || E'the audit trail names who made each change\n';
  select count(distinct entity_type) into v_count from public.audit_logs where created_at = now() and entity_type in ('curriculum_extractions', 'curriculum_versions', 'subjects', 'curriculum_subjects', 'subject_prerequisites');
  v_log := v_log || case when v_count = 5 then 'ok   ' else 'FAIL (' || v_count || ') ' end || E'the audit trail covers the reading and everything made from it\n';

  perform set_config('smoke.log', v_log, true);
end;
$$;

select current_setting('smoke.log', true) as log;

rollback;
