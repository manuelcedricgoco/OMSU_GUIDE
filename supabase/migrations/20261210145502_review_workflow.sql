-- =============================================================================
-- OMSU-GUIDE · Migration 4 · Review and publishing workflow
-- Draft -> Submitted -> Under review -> Approved -> Published (SRS 2.10, 6.3-6.5)
-- Rejected submissions return to the department with notes.
--
-- Every function takes the acting staff member (p_actor), re-checks their role
-- and department, and runs as one transaction. They are callable only by the
-- API's service role (grants at the bottom).
-- =============================================================================

create or replace function public.require_actor(p_actor uuid, p_roles text[])
returns public.profiles
language plpgsql
stable
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = p_actor;
  if not found or not v_profile.is_active or v_profile.role is null then
    raise exception 'Your account is not active.' using hint = 'FORBIDDEN';
  end if;
  if not (v_profile.role = any (p_roles)) then
    raise exception 'You do not have permission to perform this action.' using hint = 'FORBIDDEN';
  end if;
  return v_profile;
end;
$$;

create or replace function public.assert_department_access(p_actor public.profiles, p_department_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_actor.role = 'department_rep' and p_actor.department_id is distinct from p_department_id then
    raise exception 'You can only manage records that belong to your department.' using hint = 'FORBIDDEN';
  end if;
end;
$$;

-- Department, display label and status of any reviewable record.
create or replace function public.review_entity_info(
  p_entity_type text,
  p_entity_id uuid,
  out department_id uuid,
  out entity_label text,
  out entity_status text
)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_entity_type = 'program' then
    select p.department_id, p.program_code || ' · ' || p.program_name, p.status
      into department_id, entity_label, entity_status
      from public.programs p
     where p.id = p_entity_id;
  elsif p_entity_type = 'subject' then
    select s.department_id, s.subject_code || ' · ' || s.subject_name, s.status
      into department_id, entity_label, entity_status
      from public.subjects s
     where s.id = p_entity_id;
  elsif p_entity_type = 'career_pathway' then
    select p.department_id, c.career_title || ' (' || p.program_code || ')', c.status
      into department_id, entity_label, entity_status
      from public.career_pathways c
      join public.programs p on p.id = c.program_id
     where c.id = p_entity_id;
  elsif p_entity_type = 'curriculum_version' then
    select p.department_id, p.program_code || ' · ' || v.version_name, v.status
      into department_id, entity_label, entity_status
      from public.curriculum_versions v
      join public.programs p on p.id = v.program_id
     where v.id = p_entity_id;
  else
    raise exception 'Unknown record type: %', p_entity_type using hint = 'INVALID';
  end if;

  if entity_status is null then
    raise exception 'The record was not found.' using hint = 'NOT_FOUND';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Applying approved change requests (whitelisted columns only)
-- -----------------------------------------------------------------------------
create or replace function public.apply_program_changes(p_id uuid, p_changes jsonb, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_current public.programs;
  v_next public.programs;
begin
  select * into v_current from public.programs where id = p_id for update;
  if not found then
    raise exception 'The program no longer exists.' using hint = 'NOT_FOUND';
  end if;
  v_next := jsonb_populate_record(v_current, coalesce(p_changes, '{}'::jsonb));
  update public.programs set
    department_id = v_next.department_id,
    program_name = v_next.program_name,
    program_code = v_next.program_code,
    overview = v_next.overview,
    objectives = coalesce(v_next.objectives, '{}'),
    educational_focus = v_next.educational_focus,
    duration_years = v_next.duration_years,
    career_overview = v_next.career_overview,
    skills = coalesce(v_next.skills, '{}'),
    admission_requirements = v_next.admission_requirements,
    updated_by = p_actor
  where id = p_id;
end;
$$;

create or replace function public.apply_subject_changes(p_id uuid, p_changes jsonb, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_current public.subjects;
  v_next public.subjects;
begin
  select * into v_current from public.subjects where id = p_id for update;
  if not found then
    raise exception 'The subject no longer exists.' using hint = 'NOT_FOUND';
  end if;
  v_next := jsonb_populate_record(v_current, coalesce(p_changes, '{}'::jsonb));
  update public.subjects set
    subject_code = v_next.subject_code,
    subject_name = v_next.subject_name,
    description = v_next.description,
    simplified_description = v_next.simplified_description,
    units = v_next.units,
    lecture_units = v_next.lecture_units,
    laboratory_units = v_next.laboratory_units,
    category = v_next.category,
    learning_outcomes = coalesce(v_next.learning_outcomes, '{}'),
    activities = coalesce(v_next.activities, '{}'),
    sample_projects = coalesce(v_next.sample_projects, '{}'),
    skills = coalesce(v_next.skills, '{}'),
    department_id = v_next.department_id,
    updated_by = p_actor
  where id = p_id;
end;
$$;

create or replace function public.apply_career_changes(p_id uuid, p_changes jsonb, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_current public.career_pathways;
  v_next public.career_pathways;
begin
  select * into v_current from public.career_pathways where id = p_id for update;
  if not found then
    raise exception 'The career pathway no longer exists.' using hint = 'NOT_FOUND';
  end if;
  v_next := jsonb_populate_record(v_current, coalesce(p_changes, '{}'::jsonb));
  update public.career_pathways set
    career_title = v_next.career_title,
    description = v_next.description,
    required_skills = coalesce(v_next.required_skills, '{}'),
    industry = v_next.industry,
    workplace_examples = coalesce(v_next.workplace_examples, '{}'),
    is_regulated = v_next.is_regulated,
    regulation_note = v_next.regulation_note,
    display_order = v_next.display_order,
    updated_by = p_actor
  where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Submit for review (FR-075). Submits a saved change request, or a draft record.
-- -----------------------------------------------------------------------------
create or replace function public.wf_submit(
  p_entity_type text,
  p_entity_id uuid,
  p_actor uuid,
  p_summary text default null
)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['department_rep', 'content_admin']);
  v_info record;
  v_request public.review_requests;
begin
  select * into v_info from public.review_entity_info(p_entity_type, p_entity_id);
  perform public.assert_department_access(v_actor, v_info.department_id);
  perform set_config('app.workflow', 'on', true);

  select * into v_request
    from public.review_requests
   where entity_type = p_entity_type
     and entity_id = p_entity_id
     and status in ('draft', 'submitted', 'under_review', 'approved')
   for update;

  if found then
    if v_request.status <> 'draft' then
      raise exception 'This record already has a submission in review.' using hint = 'CONFLICT';
    end if;
    update public.review_requests
       set status = 'submitted',
           submitted_by = p_actor,
           submitted_at = now(),
           summary = coalesce(nullif(btrim(p_summary), ''), summary),
           entity_label = v_info.entity_label,
           updated_by = p_actor
     where id = v_request.id
    returning * into v_request;
    return v_request;
  end if;

  if not (
    v_info.entity_status = 'draft'
    or (p_entity_type = 'curriculum_version' and v_info.entity_status = 'rejected')
  ) then
    raise exception 'There are no saved changes to submit for this record.' using hint = 'CONFLICT';
  end if;

  if p_entity_type = 'curriculum_version' then
    if not exists (select 1 from public.curriculum_subjects where curriculum_version_id = p_entity_id) then
      raise exception 'Add subjects to the curriculum before submitting it for review.' using hint = 'INVALID';
    end if;
    update public.curriculum_versions
       set status = 'submitted', submitted_by = p_actor, submitted_at = now(),
           approved_by = null, approved_at = null, updated_by = p_actor
     where id = p_entity_id;
  end if;

  insert into public.review_requests (
    entity_type, entity_id, change_type, department_id, entity_label, summary,
    status, submitted_by, submitted_at, created_by, updated_by
  ) values (
    p_entity_type, p_entity_id, 'create', v_info.department_id, v_info.entity_label,
    nullif(btrim(p_summary), ''), 'submitted', p_actor, now(), p_actor, p_actor
  )
  returning * into v_request;

  return v_request;
end;
$$;

-- -----------------------------------------------------------------------------
-- Reviewer actions (content administrators only; never on their own submission)
-- -----------------------------------------------------------------------------
create or replace function public.wf_start_review(p_request_id uuid, p_actor uuid)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
  v_request public.review_requests;
begin
  select * into v_request from public.review_requests where id = p_request_id for update;
  if not found then
    raise exception 'Submission not found.' using hint = 'NOT_FOUND';
  end if;
  if v_request.status <> 'submitted' then
    raise exception 'Only newly submitted items can be taken for review.' using hint = 'CONFLICT';
  end if;
  if v_request.submitted_by = p_actor then
    raise exception 'You cannot review your own submission.' using hint = 'FORBIDDEN';
  end if;

  perform set_config('app.workflow', 'on', true);
  update public.review_requests
     set status = 'under_review', reviewer_id = p_actor, review_started_at = now(), updated_by = p_actor
   where id = p_request_id
  returning * into v_request;

  if v_request.entity_type = 'curriculum_version' then
    update public.curriculum_versions set status = 'under_review', updated_by = p_actor
     where id = v_request.entity_id;
  end if;
  return v_request;
end;
$$;

create or replace function public.wf_approve(p_request_id uuid, p_actor uuid, p_notes text default null)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
  v_request public.review_requests;
begin
  select * into v_request from public.review_requests where id = p_request_id for update;
  if not found then
    raise exception 'Submission not found.' using hint = 'NOT_FOUND';
  end if;
  if v_request.status not in ('submitted', 'under_review') then
    raise exception 'Only submissions waiting for review can be approved.' using hint = 'CONFLICT';
  end if;
  if v_request.submitted_by = p_actor then
    raise exception 'You cannot approve your own submission.' using hint = 'FORBIDDEN';
  end if;

  perform set_config('app.workflow', 'on', true);
  update public.review_requests
     set status = 'approved',
         reviewer_id = coalesce(reviewer_id, p_actor),
         review_started_at = coalesce(review_started_at, now()),
         decided_by = p_actor,
         decided_at = now(),
         review_notes = nullif(btrim(p_notes), ''),
         updated_by = p_actor
   where id = p_request_id
  returning * into v_request;

  if v_request.entity_type = 'curriculum_version' then
    update public.curriculum_versions
       set status = 'approved', approved_by = p_actor, approved_at = now(),
           review_notes = nullif(btrim(p_notes), ''), updated_by = p_actor
     where id = v_request.entity_id;
  end if;
  return v_request;
end;
$$;

create or replace function public.wf_reject(p_request_id uuid, p_actor uuid, p_notes text)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
  v_request public.review_requests;
begin
  if nullif(btrim(p_notes), '') is null then
    raise exception 'Explain what needs to be corrected so the department can fix it.' using hint = 'INVALID';
  end if;

  select * into v_request from public.review_requests where id = p_request_id for update;
  if not found then
    raise exception 'Submission not found.' using hint = 'NOT_FOUND';
  end if;
  if v_request.status not in ('submitted', 'under_review', 'approved') then
    raise exception 'Only submissions in review can be rejected.' using hint = 'CONFLICT';
  end if;
  if v_request.submitted_by = p_actor then
    raise exception 'You cannot review your own submission. Withdraw it instead.' using hint = 'FORBIDDEN';
  end if;

  perform set_config('app.workflow', 'on', true);
  update public.review_requests
     set status = 'rejected',
         reviewer_id = coalesce(reviewer_id, p_actor),
         decided_by = p_actor,
         decided_at = now(),
         review_notes = btrim(p_notes),
         updated_by = p_actor
   where id = p_request_id
  returning * into v_request;

  if v_request.entity_type = 'curriculum_version' then
    update public.curriculum_versions
       set status = 'rejected', review_notes = btrim(p_notes),
           approved_by = null, approved_at = null, updated_by = p_actor
     where id = v_request.entity_id;
  end if;
  return v_request;
end;
$$;

-- Publishing applies the approved submission (FR-076, SRS 6.4 steps 8-10).
create or replace function public.wf_publish(
  p_request_id uuid,
  p_actor uuid,
  p_archive_previous boolean default false
)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
  v_request public.review_requests;
  v_program_id uuid;
begin
  select * into v_request from public.review_requests where id = p_request_id for update;
  if not found then
    raise exception 'Submission not found.' using hint = 'NOT_FOUND';
  end if;
  if v_request.status <> 'approved' then
    raise exception 'Only approved submissions can be published.' using hint = 'CONFLICT';
  end if;

  perform set_config('app.workflow', 'on', true);

  if v_request.entity_type = 'program' then
    if v_request.change_type = 'create' then
      update public.programs
         set status = 'active', published_at = now(), published_by = p_actor, updated_by = p_actor
       where id = v_request.entity_id and status = 'draft';
      if not found then
        raise exception 'The program is no longer a draft.' using hint = 'CONFLICT';
      end if;
    else
      perform public.apply_program_changes(v_request.entity_id, v_request.proposed_changes, p_actor);
    end if;

  elsif v_request.entity_type = 'subject' then
    if v_request.change_type = 'create' then
      update public.subjects
         set status = 'published', published_at = now(), updated_by = p_actor
       where id = v_request.entity_id and status = 'draft';
      if not found then
        raise exception 'The subject is no longer a draft.' using hint = 'CONFLICT';
      end if;
    else
      perform public.apply_subject_changes(v_request.entity_id, v_request.proposed_changes, p_actor);
    end if;

  elsif v_request.entity_type = 'career_pathway' then
    if v_request.change_type = 'create' then
      update public.career_pathways
         set status = 'published', published_at = now(), updated_by = p_actor
       where id = v_request.entity_id and status = 'draft';
      if not found then
        raise exception 'The career pathway is no longer a draft.' using hint = 'CONFLICT';
      end if;
    else
      perform public.apply_career_changes(v_request.entity_id, v_request.proposed_changes, p_actor);
    end if;

  elsif v_request.entity_type = 'curriculum_version' then
    update public.curriculum_versions
       set status = 'published', published_at = now(), published_by = p_actor, updated_by = p_actor
     where id = v_request.entity_id and status = 'approved'
    returning program_id into v_program_id;
    if v_program_id is null then
      raise exception 'The curriculum version is no longer approved.' using hint = 'CONFLICT';
    end if;

    -- Subjects encoded with this curriculum were reviewed with it.
    update public.subjects s
       set status = 'published', published_at = now(), updated_by = p_actor
      from public.curriculum_subjects cs
     where cs.curriculum_version_id = v_request.entity_id
       and cs.subject_id = s.id
       and s.status = 'draft';

    -- SRS 6.5: archive the previous version when appropriate.
    if p_archive_previous then
      update public.curriculum_versions
         set status = 'archived', archived_at = now(), updated_by = p_actor
       where program_id = v_program_id
         and status = 'published'
         and id <> v_request.entity_id;
    end if;
  end if;

  update public.review_requests
     set status = 'published', published_by = p_actor, published_at = now(), updated_by = p_actor
   where id = p_request_id
  returning * into v_request;
  return v_request;
end;
$$;

-- The submitting department (or a content administrator) can withdraw an open submission.
create or replace function public.wf_withdraw(p_request_id uuid, p_actor uuid)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['department_rep', 'content_admin']);
  v_request public.review_requests;
begin
  select * into v_request from public.review_requests where id = p_request_id for update;
  if not found then
    raise exception 'Submission not found.' using hint = 'NOT_FOUND';
  end if;
  if v_request.status not in ('draft', 'submitted', 'under_review', 'approved') then
    raise exception 'Only open submissions can be withdrawn.' using hint = 'CONFLICT';
  end if;
  perform public.assert_department_access(v_actor, v_request.department_id);

  perform set_config('app.workflow', 'on', true);
  update public.review_requests set status = 'withdrawn', updated_by = p_actor
   where id = p_request_id
  returning * into v_request;

  if v_request.entity_type = 'curriculum_version' then
    update public.curriculum_versions
       set status = 'draft', approved_by = null, approved_at = null, updated_by = p_actor
     where id = v_request.entity_id
       and status in ('submitted', 'under_review', 'approved');
  end if;
  return v_request;
end;
$$;

-- -----------------------------------------------------------------------------
-- Archive and restore published records (FR-079). Archived curricula stay
-- visible as historical reference (SRS 5.3 rule 6).
-- -----------------------------------------------------------------------------
create or replace function public.wf_archive(p_entity_type text, p_entity_id uuid, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
begin
  perform set_config('app.workflow', 'on', true);

  update public.review_requests
     set status = 'withdrawn', updated_by = p_actor
   where entity_type = p_entity_type
     and entity_id = p_entity_id
     and status in ('draft', 'submitted', 'under_review', 'approved');

  if p_entity_type = 'program' then
    update public.programs set status = 'archived', updated_by = p_actor
     where id = p_entity_id and status = 'active';
  elsif p_entity_type = 'career_pathway' then
    update public.career_pathways set status = 'archived', updated_by = p_actor
     where id = p_entity_id and status = 'published';
  elsif p_entity_type = 'curriculum_version' then
    update public.curriculum_versions set status = 'archived', archived_at = now(), updated_by = p_actor
     where id = p_entity_id and status = 'published';
  else
    raise exception 'This kind of record cannot be archived.' using hint = 'INVALID';
  end if;

  if not found then
    raise exception 'Only published records can be archived.' using hint = 'CONFLICT';
  end if;
end;
$$;

create or replace function public.wf_restore(p_entity_type text, p_entity_id uuid, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
begin
  perform set_config('app.workflow', 'on', true);

  if p_entity_type = 'program' then
    update public.programs set status = 'active', updated_by = p_actor
     where id = p_entity_id and status = 'archived';
  elsif p_entity_type = 'career_pathway' then
    update public.career_pathways set status = 'published', updated_by = p_actor
     where id = p_entity_id and status = 'archived';
  elsif p_entity_type = 'curriculum_version' then
    update public.curriculum_versions set status = 'published', archived_at = null, updated_by = p_actor
     where id = p_entity_id and status = 'archived';
  else
    raise exception 'This kind of record cannot be restored.' using hint = 'INVALID';
  end if;

  if not found then
    raise exception 'Only archived records can be restored.' using hint = 'CONFLICT';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- New curriculum version based on an existing one (subjects and requisites copied).
-- -----------------------------------------------------------------------------
create or replace function public.clone_curriculum_version(
  p_source_id uuid,
  p_version_name text,
  p_effective_school_year text,
  p_actor uuid
)
returns public.curriculum_versions
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['department_rep', 'content_admin']);
  v_source public.curriculum_versions;
  v_department_id uuid;
  v_new public.curriculum_versions;
begin
  select * into v_source from public.curriculum_versions where id = p_source_id;
  if not found then
    raise exception 'The curriculum version to copy was not found.' using hint = 'NOT_FOUND';
  end if;
  select p.department_id into v_department_id from public.programs p where p.id = v_source.program_id;
  perform public.assert_department_access(v_actor, v_department_id);

  insert into public.curriculum_versions (
    program_id, version_name, effective_school_year, notes, status, created_by, updated_by
  ) values (
    v_source.program_id, btrim(p_version_name), btrim(p_effective_school_year),
    'Based on ' || v_source.version_name || '.', 'draft', p_actor, p_actor
  )
  returning * into v_new;

  insert into public.curriculum_subjects (
    curriculum_version_id, subject_id, year_level, semester, subject_category,
    display_order, notes, created_by, updated_by
  )
  select v_new.id, cs.subject_id, cs.year_level, cs.semester, cs.subject_category,
         cs.display_order, cs.notes, p_actor, p_actor
    from public.curriculum_subjects cs
   where cs.curriculum_version_id = p_source_id;

  insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id, requisite_type, created_by)
  select new_cs.id, sp.prerequisite_subject_id, sp.requisite_type, p_actor
    from public.subject_prerequisites sp
    join public.curriculum_subjects old_cs
      on old_cs.id = sp.curriculum_subject_id
     and old_cs.curriculum_version_id = p_source_id
    join public.curriculum_subjects new_cs
      on new_cs.curriculum_version_id = v_new.id
     and new_cs.subject_id = old_cs.subject_id;

  return v_new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Dashboard figures (SRS 9.9). p_department_id narrows them for department reps.
-- -----------------------------------------------------------------------------
create or replace function public.admin_dashboard_counts(p_department_id uuid default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'programs', (select count(*) from public.programs p
                  where p_department_id is null or p.department_id = p_department_id),
    'active_programs', (select count(*) from public.programs p
                         where p.status = 'active' and (p_department_id is null or p.department_id = p_department_id)),
    'subjects', (select count(*) from public.subjects s
                  where p_department_id is null or s.department_id = p_department_id),
    'published_curricula', (select count(*) from public.curriculum_versions v
                              join public.programs p on p.id = v.program_id
                             where v.status = 'published'
                               and (p_department_id is null or p.department_id = p_department_id)),
    'draft_curricula', (select count(*) from public.curriculum_versions v
                          join public.programs p on p.id = v.program_id
                         where v.status in ('draft', 'rejected')
                           and (p_department_id is null or p.department_id = p_department_id)),
    'pending_submissions', (select count(*) from public.review_requests r
                             where r.status in ('submitted', 'under_review', 'approved')
                               and (p_department_id is null or r.department_id = p_department_id)),
    'rejected_submissions', (select count(*) from public.review_requests r
                              where r.status = 'rejected'
                                and r.decided_at > now() - interval '30 days'
                                and (p_department_id is null or r.department_id = p_department_id)),
    'pending_feedback', (select count(*) from public.feedback f where f.status = 'pending'),
    'pending_documents', (select count(*) from public.academic_documents d
                           where d.verification_status = 'pending'
                             and (p_department_id is null or d.department_id = p_department_id)),
    'staff_accounts', (select count(*) from public.profiles pr where pr.is_active)
  );
$$;

-- -----------------------------------------------------------------------------
-- Only the API's service role may call these functions.
-- -----------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.require_actor(uuid, text[])',
    'public.assert_department_access(public.profiles, uuid)',
    'public.review_entity_info(text, uuid)',
    'public.apply_program_changes(uuid, jsonb, uuid)',
    'public.apply_subject_changes(uuid, jsonb, uuid)',
    'public.apply_career_changes(uuid, jsonb, uuid)',
    'public.wf_submit(text, uuid, uuid, text)',
    'public.wf_start_review(uuid, uuid)',
    'public.wf_approve(uuid, uuid, text)',
    'public.wf_reject(uuid, uuid, text)',
    'public.wf_publish(uuid, uuid, boolean)',
    'public.wf_withdraw(uuid, uuid)',
    'public.wf_archive(text, uuid, uuid)',
    'public.wf_restore(text, uuid, uuid)',
    'public.clone_curriculum_version(uuid, text, text, uuid)',
    'public.admin_dashboard_counts(uuid)'
  ]
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end;
$$;
