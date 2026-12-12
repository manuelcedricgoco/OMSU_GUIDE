-- =============================================================================
-- OMSU-GUIDE · Database smoke test: review workflow, content locks, curriculum
-- rules, audit trail and public access.
--
-- Run it in the Supabase SQL editor (or psql). Everything happens inside one
-- transaction that is ROLLED BACK at the end, so it leaves nothing behind.
-- The single "log" value it returns should contain only lines starting "ok".
-- Each blocked action is checked for the exact reason (the error hint), so a
-- test cannot pass because something failed for an unrelated reason.
-- =============================================================================
begin;

-- Throwaway accounts (rolled back; they never exist outside this transaction).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rep.smoke@example.com', '{"full_name":"Smoke Rep"}'),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin.a.smoke@example.com', '{"full_name":"Smoke Admin A"}'),
  ('33333333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin.b.smoke@example.com', '{"full_name":"Smoke Admin B"}'),
  ('44444444-4444-4444-8444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sysadmin.smoke@example.com', '{"full_name":"Smoke System Admin"}');

insert into public.departments (name, code)
values ('Smoke Test Department', 'SMOKE'), ('Smoke Other Department', 'SMOKE2');

update public.profiles
   set role = 'department_rep', is_active = true,
       department_id = (select id from public.departments where code = 'SMOKE')
 where id = '11111111-1111-4111-8111-111111111111';
update public.profiles set role = 'content_admin', is_active = true
 where id in ('22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333');
update public.profiles set role = 'system_admin', is_active = true
 where id = '44444444-4444-4444-8444-444444444444';

-- Everything below runs as the API's service role, the way the backend does.
set local role service_role;

do $$
declare
  c_rep constant uuid := '11111111-1111-4111-8111-111111111111';
  c_admin_a constant uuid := '22222222-2222-4222-8222-222222222222';
  c_admin_b constant uuid := '33333333-3333-4333-8333-333333333333';
  c_sysadmin constant uuid := '44444444-4444-4444-8444-444444444444';
  v_dept uuid;
  v_other_dept uuid;
  v_prog uuid;
  v_other_prog uuid;
  v_req public.review_requests;
  v_cv uuid;
  v_clone public.curriculum_versions;
  v_s1 uuid;
  v_s2 uuid;
  v_s3 uuid;
  v_text text;
  v_count integer;
  v_hint text;
  v_log text := '';
begin
  select id into v_dept from public.departments where code = 'SMOKE';
  select id into v_other_dept from public.departments where code = 'SMOKE2';

  -- The backend sends the signed-in staff member's id with each request.
  perform set_config('request.headers', json_build_object('x-actor-id', c_rep)::text, true);

  insert into public.programs (department_id, program_name, program_code, overview, created_by, updated_by)
  values (v_dept, 'Smoke Test Program', 'SMOKEPROG', 'Draft overview', c_rep, c_rep)
  returning id into v_prog;
  v_log := v_log || E'ok   01 a draft program can be created\n';

  begin
    insert into public.programs (department_id, program_name, program_code, status, published_at)
    values (v_dept, 'Sneaky Program', 'SNEAKY', 'active', now());
    v_log := v_log || E'FAIL 02 a program was created already active\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'WORKFLOW' then 'ok   02 new programs must start as drafts'
                           else 'FAIL 02 unexpected error: ' || sqlerrm end || E'\n';
  end;

  update public.programs set overview = 'Edited draft' where id = v_prog;
  v_log := v_log || E'ok   03 drafts can be edited\n';

  begin
    update public.programs set status = 'active', published_at = now() where id = v_prog;
    v_log := v_log || E'FAIL 04 status changed outside the workflow\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'WORKFLOW' then 'ok   04 status cannot change outside the workflow'
                           else 'FAIL 04 unexpected error: ' || sqlerrm end || E'\n';
  end;

  v_req := public.wf_submit('program', v_prog, c_rep, 'New program');
  v_log := v_log || case when v_req.status = 'submitted' and v_req.change_type = 'create' then 'ok   05' else 'FAIL 05' end
                 || ' department rep submitted the new program' || E'\n';

  v_log := v_log || case when coalesce(current_setting('app.workflow', true), '') <> 'on' then 'ok   06' else 'FAIL 06' end
                 || E' the workflow bypass ends when the workflow function returns\n';

  begin
    update public.programs set overview = 'Sneaky edit' where id = v_prog;
    v_log := v_log || E'FAIL 07 a record in review was edited\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'LOCKED' then 'ok   07 records in review are locked'
                           else 'FAIL 07 unexpected error: ' || sqlerrm end || E'\n';
  end;

  begin
    perform public.wf_approve(v_req.id, c_rep, null);
    v_log := v_log || E'FAIL 08 a department rep approved a submission\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'FORBIDDEN' then 'ok   08 department reps cannot approve'
                           else 'FAIL 08 unexpected error: ' || sqlerrm end || E'\n';
  end;

  begin
    perform public.wf_approve(v_req.id, c_sysadmin, null);
    v_log := v_log || E'FAIL 09 the system administrator approved content\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'FORBIDDEN' then 'ok   09 the system administrator cannot approve content'
                           else 'FAIL 09 unexpected error: ' || sqlerrm end || E'\n';
  end;

  begin
    perform public.wf_publish(v_req.id, c_admin_a, false);
    v_log := v_log || E'FAIL 10 an unapproved submission was published\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'CONFLICT' then 'ok   10 only approved submissions can be published'
                           else 'FAIL 10 unexpected error: ' || sqlerrm end || E'\n';
  end;

  perform set_config('request.headers', json_build_object('x-actor-id', c_admin_a)::text, true);
  v_req := public.wf_start_review(v_req.id, c_admin_a);
  v_req := public.wf_approve(v_req.id, c_admin_a, 'Checked against the program guide');
  v_req := public.wf_publish(v_req.id, c_admin_a, false);
  select status into v_text from public.programs where id = v_prog;
  v_log := v_log || case when v_text = 'active' and v_req.status = 'published' then 'ok   11' else 'FAIL 11' end
                 || ' content admin reviewed, approved and published the program (' || v_text || ')' || E'\n';

  select count(*) into v_count from public.audit_logs
   where entity_type = 'programs' and entity_id = v_prog and action = 'status:active' and user_id = c_admin_a;
  v_log := v_log || case when v_count = 1 then 'ok   12' else 'FAIL 12' end
                 || ' the audit trail credits the publisher (' || v_count || ' entry)' || E'\n';

  begin
    update public.programs set overview = 'Direct edit' where id = v_prog;
    v_log := v_log || E'FAIL 13 a published program was edited in place\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'WORKFLOW' then 'ok   13 published programs cannot be edited in place'
                           else 'FAIL 13 unexpected error: ' || sqlerrm end || E'\n';
  end;

  perform set_config('request.headers', json_build_object('x-actor-id', c_rep)::text, true);
  insert into public.review_requests (entity_type, entity_id, change_type, department_id, entity_label,
                                      proposed_changes, status, created_by, updated_by)
  values ('program', v_prog, 'update', v_dept, 'SMOKEPROG',
          jsonb_build_object('overview', 'Updated through review', 'skills', jsonb_build_array('Teamwork', 'Coding')),
          'draft', c_rep, c_rep);
  v_req := public.wf_submit('program', v_prog, c_rep, 'Update the overview');
  perform set_config('request.headers', json_build_object('x-actor-id', c_admin_b)::text, true);
  v_req := public.wf_approve(v_req.id, c_admin_b, null);
  v_req := public.wf_publish(v_req.id, c_admin_b, false);
  select overview || ' / ' || array_to_string(skills, ',') into v_text from public.programs where id = v_prog;
  v_log := v_log || case when v_text = 'Updated through review / Teamwork,Coding' then 'ok   14' else 'FAIL 14' end
                 || ' an approved change request is applied on publish (' || v_text || ')' || E'\n';

  insert into public.programs (department_id, program_name, program_code, created_by, updated_by)
  values (v_other_dept, 'Other Department Program', 'SMOKEOTHER', c_admin_b, c_admin_b)
  returning id into v_other_prog;
  begin
    perform public.wf_submit('program', v_other_prog, c_rep, null);
    v_log := v_log || E'FAIL 15 a rep submitted another department''s program\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'FORBIDDEN' then 'ok   15 department reps only manage their own department'
                           else 'FAIL 15 unexpected error: ' || sqlerrm end || E'\n';
  end;

  perform set_config('request.headers', json_build_object('x-actor-id', c_admin_a)::text, true);
  insert into public.subjects (subject_code, subject_name, department_id, created_by, updated_by)
  values ('SMK 101', 'Smoke Subject One', v_dept, c_admin_a, c_admin_a)
  returning id into v_s1;
  v_req := public.wf_submit('subject', v_s1, c_admin_a, null);
  begin
    perform public.wf_approve(v_req.id, c_admin_a, null);
    v_log := v_log || E'FAIL 16 an administrator approved their own submission\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'FORBIDDEN' then 'ok   16 nobody can approve their own submission'
                           else 'FAIL 16 unexpected error: ' || sqlerrm end || E'\n';
  end;

  perform set_config('request.headers', json_build_object('x-actor-id', c_rep)::text, true);
  insert into public.subjects (subject_code, subject_name, department_id, created_by, updated_by)
  values ('SMK 102', 'Smoke Subject Two', v_dept, c_rep, c_rep)
  returning id into v_s2;
  insert into public.subjects (subject_code, subject_name, department_id, created_by, updated_by)
  values ('SMK 201', 'Smoke Subject Three', v_dept, c_rep, c_rep)
  returning id into v_s3;

  insert into public.curriculum_versions (program_id, version_name, effective_school_year, created_by, updated_by)
  values (v_prog, 'Smoke 2026 Curriculum', '2026-2027', c_rep, c_rep)
  returning id into v_cv;
  insert into public.curriculum_subjects (curriculum_version_id, subject_id, year_level, semester, subject_category)
  values (v_cv, v_s1, 1, 'first', 'major'), (v_cv, v_s2, 1, 'second', 'major'), (v_cv, v_s3, 2, 'first', 'major');
  insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id)
  select id, v_s1 from public.curriculum_subjects where curriculum_version_id = v_cv and subject_id = v_s2;
  v_log := v_log || E'ok   17 a curriculum can be drafted with a valid prerequisite\n';

  begin
    insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id)
    select id, v_s3 from public.curriculum_subjects where curriculum_version_id = v_cv and subject_id = v_s1;
    v_log := v_log || E'FAIL 18 a prerequisite from a later term was accepted\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'INVALID' then 'ok   18 prerequisites must come from an earlier term'
                           else 'FAIL 18 unexpected error: ' || sqlerrm end || E'\n';
  end;

  begin
    update public.curriculum_subjects set year_level = 2, semester = 'second'
     where curriculum_version_id = v_cv and subject_id = v_s1;
    v_log := v_log || E'FAIL 19 a move that breaks prerequisite order was accepted\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'INVALID' then 'ok   19 moving a subject cannot break prerequisite order'
                           else 'FAIL 19 unexpected error: ' || sqlerrm end || E'\n';
  end;

  v_req := public.wf_submit('curriculum_version', v_cv, c_rep, 'First curriculum');
  begin
    delete from public.curriculum_subjects where curriculum_version_id = v_cv and subject_id = v_s3;
    v_log := v_log || E'FAIL 20 a submitted curriculum was changed\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'LOCKED' then 'ok   20 submitted curricula are locked'
                           else 'FAIL 20 unexpected error: ' || sqlerrm end || E'\n';
  end;

  begin
    update public.subjects set description = 'Sneaky edit' where id = v_s3;
    v_log := v_log || E'FAIL 21 a subject in a curriculum under review was edited\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'LOCKED' then 'ok   21 subjects in a curriculum under review are locked'
                           else 'FAIL 21 unexpected error: ' || sqlerrm end || E'\n';
  end;

  perform set_config('request.headers', json_build_object('x-actor-id', c_admin_b)::text, true);
  begin
    perform public.wf_reject(v_req.id, c_admin_b, '   ');
    v_log := v_log || E'FAIL 22 a rejection without notes was accepted\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'INVALID' then 'ok   22 a rejection must say what to correct'
                           else 'FAIL 22 unexpected error: ' || sqlerrm end || E'\n';
  end;
  v_req := public.wf_reject(v_req.id, c_admin_b, 'Add the second-year subjects.');
  select status into v_text from public.curriculum_versions where id = v_cv;
  v_log := v_log || case when v_text = 'rejected' then 'ok   23' else 'FAIL 23' end
                 || ' a rejected curriculum returns for correction (' || v_text || ')' || E'\n';

  perform set_config('request.headers', json_build_object('x-actor-id', c_rep)::text, true);
  update public.curriculum_subjects set display_order = 2 where curriculum_version_id = v_cv and subject_id = v_s3;
  v_req := public.wf_submit('curriculum_version', v_cv, c_rep, 'Corrected');
  perform set_config('request.headers', json_build_object('x-actor-id', c_admin_b)::text, true);
  v_req := public.wf_approve(v_req.id, c_admin_b, null);
  v_req := public.wf_publish(v_req.id, c_admin_b, true);
  select count(*) into v_count from public.subjects where id in (v_s1, v_s2, v_s3) and status = 'published';
  select status into v_text from public.curriculum_versions where id = v_cv;
  v_log := v_log || case when v_count = 3 and v_text = 'published' then 'ok   24' else 'FAIL 24' end
                 || ' the corrected curriculum was published with its ' || v_count || ' subjects' || E'\n';

  select count(*) into v_count from public.review_requests
   where entity_type = 'subject' and entity_id = v_s1 and status in ('draft', 'submitted', 'under_review', 'approved');
  v_log := v_log || case when v_count = 0 then 'ok   25' else 'FAIL 25' end
                 || E' publishing the curriculum closed its subjects'' own submissions\n';

  perform set_config('request.headers', json_build_object('x-actor-id', c_rep)::text, true);
  v_clone := public.clone_curriculum_version(v_cv, 'Smoke 2027 Curriculum', '2027-2028', c_rep);
  select count(*) into v_count from public.curriculum_subjects where curriculum_version_id = v_clone.id;
  select count(*) + v_count * 10 into v_count
    from public.subject_prerequisites sp
    join public.curriculum_subjects cs on cs.id = sp.curriculum_subject_id
   where cs.curriculum_version_id = v_clone.id;
  v_log := v_log || case when v_count = 31 and v_clone.status = 'draft' then 'ok   26' else 'FAIL 26' end
                 || ' a new version copies subjects and requisites (code ' || v_count || ', expect 31)' || E'\n';

  begin
    delete from public.curriculum_versions where id = v_cv;
    v_log := v_log || E'FAIL 27 a published curriculum was deleted\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'WORKFLOW' then 'ok   27 published curricula cannot be deleted'
                           else 'FAIL 27 unexpected error: ' || sqlerrm end || E'\n';
  end;

  begin
    update public.audit_logs set action = 'tampered' where user_id = c_rep;
    v_log := v_log || E'FAIL 28 the audit trail was modified\n';
  exception when others then
    v_log := v_log || 'ok   28 the API cannot modify the audit trail (' || sqlerrm || ')' || E'\n';
  end;

  perform set_config('request.headers', json_build_object('x-actor-id', c_admin_b)::text, true);
  v_req := public.wf_submit('program', v_other_prog, c_admin_b, null);
  begin
    delete from public.programs where id = v_other_prog;
    v_log := v_log || E'FAIL 29 a draft waiting for review was deleted\n';
  exception when others then
    get stacked diagnostics v_hint = pg_exception_hint;
    v_log := v_log || case when v_hint = 'LOCKED' then 'ok   29 drafts waiting for review cannot be deleted'
                           else 'FAIL 29 unexpected error: ' || sqlerrm end || E'\n';
  end;

  perform set_config('smoke.log', v_log, true);
end;
$$;

-- Public visitor checks (the publishable key maps to the anon role).
set local role anon;

do $$
declare
  v_log text := current_setting('smoke.log', true);
  v_count integer;
  v_state text;
begin
  select count(*) into v_count from public.programs where program_code in ('SMOKEPROG', 'SMOKEOTHER');
  v_log := v_log || case when v_count = 1 then 'ok   30' else 'FAIL 30' end
                 || ' visitors see only the published program (' || v_count || ')' || E'\n';

  select count(*) into v_count
    from public.curriculum_versions v join public.programs p on p.id = v.program_id
   where p.program_code = 'SMOKEPROG';
  v_log := v_log || case when v_count = 1 then 'ok   31' else 'FAIL 31' end
                 || ' visitors see ' || v_count || E' curriculum version; the draft copy stays hidden\n';

  select count(*) into v_count
    from public.curriculum_subjects cs
    join public.curriculum_versions v on v.id = cs.curriculum_version_id
    join public.programs p on p.id = v.program_id
   where p.program_code = 'SMOKEPROG';
  v_log := v_log || case when v_count = 3 then 'ok   32' else 'FAIL 32' end
                 || ' visitors see the ' || v_count || E' subjects of the published curriculum only\n';

  begin
    select count(*) into v_count from public.review_requests;
    v_log := v_log || E'FAIL 33 visitors can read the review queue\n';
  exception when insufficient_privilege then
    v_log := v_log || E'ok   33 visitors cannot read the review queue\n';
  end;

  begin
    select count(*) into v_count from public.profiles;
    v_log := v_log || E'FAIL 34 visitors can read staff profiles\n';
  exception when insufficient_privilege then
    v_log := v_log || E'ok   34 visitors cannot read staff profiles\n';
  end;

  begin
    insert into public.feedback (target_type, message) values ('page', 'Direct insert attempt');
    v_log := v_log || E'FAIL 35 visitors can write directly to the database\n';
  exception when insufficient_privilege then
    v_log := v_log || E'ok   35 visitors cannot write directly to the database\n';
  end;

  begin
    perform public.wf_publish('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000', false);
    v_log := v_log || E'FAIL 36 visitors can call the workflow functions\n';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v_log := v_log || case when v_state = '42501' then 'ok   36 visitors cannot call the workflow functions'
                           else 'FAIL 36 unexpected error: ' || sqlerrm end || E'\n';
  end;

  select count(*) into v_count from public.search_public('smoke subject', 10);
  v_log := v_log || case when v_count >= 3 then 'ok   37' else 'FAIL 37' end
                 || ' public search found ' || v_count || E' results\n';

  perform set_config('smoke.log', v_log, true);
end;
$$;

select current_setting('smoke.log', true) as log;

rollback;
