-- =============================================================================
-- OMSU-GUIDE · Migration 8 · Scope the workflow flag to each workflow call
--
-- The workflow functions switch on `app.workflow` so their own status changes
-- pass the content-lock triggers. set_config(..., true) lasts until the end of
-- the transaction, so a later statement in the same transaction could slip past
-- the locks. Each function now restores the previous value before it returns;
-- when a function fails, the rollback restores it as well.
-- Publishing a curriculum also closes the open "new subject" submissions of the
-- subjects it publishes, since they went live with the curriculum.
-- =============================================================================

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
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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
  else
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
  end if;

  perform set_config('app.workflow', v_flag, true);
  return v_request;
end;
$$;

create or replace function public.wf_start_review(p_request_id uuid, p_actor uuid)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

  perform set_config('app.workflow', v_flag, true);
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
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

  perform set_config('app.workflow', v_flag, true);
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
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

  perform set_config('app.workflow', v_flag, true);
  return v_request;
end;
$$;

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
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

    update public.subjects s
       set status = 'published', published_at = now(), updated_by = p_actor
      from public.curriculum_subjects cs
     where cs.curriculum_version_id = v_request.entity_id
       and cs.subject_id = s.id
       and s.status = 'draft';

    update public.review_requests r
       set status = 'published',
           published_by = p_actor,
           published_at = now(),
           review_notes = coalesce(r.review_notes, 'Published together with ' || v_request.entity_label || '.'),
           updated_by = p_actor
      from public.curriculum_subjects cs
     where cs.curriculum_version_id = v_request.entity_id
       and r.entity_type = 'subject'
       and r.entity_id = cs.subject_id
       and r.change_type = 'create'
       and r.status in ('draft', 'submitted', 'under_review', 'approved');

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

  perform set_config('app.workflow', v_flag, true);
  return v_request;
end;
$$;

create or replace function public.wf_withdraw(p_request_id uuid, p_actor uuid)
returns public.review_requests
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['department_rep', 'content_admin']);
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

  perform set_config('app.workflow', v_flag, true);
  return v_request;
end;
$$;

create or replace function public.wf_archive(p_entity_type text, p_entity_id uuid, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

  perform set_config('app.workflow', v_flag, true);
end;
$$;

create or replace function public.wf_restore(p_entity_type text, p_entity_id uuid, p_actor uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_actor public.profiles := public.require_actor(p_actor, array['content_admin']);
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

  perform set_config('app.workflow', v_flag, true);
end;
$$;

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
  v_flag text := coalesce(current_setting('app.workflow', true), '');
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

  -- The copy is a new draft: every row goes through the normal checks.
  perform set_config('app.workflow', '', true);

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

  perform set_config('app.workflow', v_flag, true);
  return v_new;
end;
$$;
