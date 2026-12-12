-- =============================================================================
-- OMSU-GUIDE · Migration 3 · Triggers: timestamps, audit trail, content locks,
-- curriculum integrity and staff profiles
-- =============================================================================

-- -----------------------------------------------------------------------------
-- updated_at maintenance
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'departments', 'profiles', 'programs', 'academic_documents', 'curriculum_versions',
    'subjects', 'curriculum_subjects', 'career_pathways', 'announcements', 'feedback',
    'review_requests', 'glossary_terms', 'faqs', 'external_links', 'campus_offices',
    'site_settings', 'interest_categories', 'assessment_questions', 'assessment_options'
  ]
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Workflow switch. The review workflow functions turn this on for the length of
-- their transaction; ordinary writes cannot change status or edit locked records.
-- -----------------------------------------------------------------------------
create or replace function public.workflow_active()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('app.workflow', true), '') = 'on';
$$;

-- Content of a row without bookkeeping columns, used to tell real edits apart
-- from status/actor/timestamp changes.
create or replace function public.content_snapshot(p_row jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select p_row - array[
    'status', 'updated_at', 'updated_by', 'created_at', 'created_by', 'published_at',
    'published_by', 'submitted_by', 'submitted_at', 'approved_by', 'approved_at',
    'archived_at', 'review_notes'
  ];
$$;

-- -----------------------------------------------------------------------------
-- Audit trail (FR-077, FR-080, NFR-017, NFR-025)
-- The API passes the signed-in staff member's id in the x-actor-id request
-- header; PostgREST exposes request headers to SQL as request.headers.
-- -----------------------------------------------------------------------------
create or replace function public.request_actor_id()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_headers text := current_setting('request.headers', true);
  v_actor text;
begin
  if v_headers is not null and v_headers <> '' then
    begin
      v_actor := v_headers::json ->> 'x-actor-id';
    exception when others then
      v_actor := null;
    end;
  end if;
  if v_actor ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return v_actor::uuid;
  end if;
  return auth.uid();
end;
$$;

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_old jsonb;
  v_new jsonb;
  v_action text;
  v_id_text text;
  v_entity_id uuid;
begin
  if tg_op = 'INSERT' then
    v_row := to_jsonb(new);
    v_new := v_row;
    v_action := 'create';
  elsif tg_op = 'UPDATE' then
    v_row := to_jsonb(new);
    select coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
      into v_new
      from jsonb_each(v_row) as n
     where n.key <> 'updated_at'
       and to_jsonb(old) -> n.key is distinct from n.value;
    if v_new = '{}'::jsonb then
      return new;
    end if;
    select coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb)
      into v_old
      from jsonb_each(to_jsonb(old)) as o
     where v_new ? o.key;
    v_action := case when v_new ? 'status' then 'status:' || (v_new ->> 'status') else 'update' end;
  else
    v_row := to_jsonb(old);
    v_old := v_row;
    v_action := 'delete';
  end if;

  v_id_text := coalesce(v_row ->> 'id', v_row ->> 'program_id', v_row ->> 'option_id');
  if v_id_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_entity_id := v_id_text::uuid;
  end if;

  insert into public.audit_logs (user_id, action, entity_type, entity_id, old_values, new_values)
  values (public.request_actor_id(), v_action, tg_table_name, v_entity_id, v_old, v_new);

  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'departments', 'profiles', 'programs', 'academic_documents', 'curriculum_versions',
    'subjects', 'curriculum_subjects', 'subject_prerequisites', 'career_pathways',
    'announcements', 'review_requests', 'glossary_terms', 'faqs', 'external_links',
    'campus_offices', 'site_settings', 'interest_categories', 'assessment_questions',
    'assessment_options', 'assessment_option_weights', 'program_interest_categories'
  ]
  loop
    execute format(
      'create trigger audit_row_change after insert or update or delete on public.%I for each row execute function public.audit_row_change()',
      t
    );
  end loop;
end;
$$;

-- Visitor submissions are not administrative actions; only staff handling of
-- feedback is audited (data minimisation under RA 10173).
create trigger audit_row_change after update or delete on public.feedback
  for each row execute function public.audit_row_change();

-- The audit trail is append-only.
create or replace function public.prevent_audit_log_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Audit log entries cannot be changed or deleted.' using hint = 'FORBIDDEN';
end;
$$;

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_log_changes();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function public.prevent_audit_log_changes();

-- -----------------------------------------------------------------------------
-- Reviewed content: programs, subjects, career pathways
--   * new rows start as drafts
--   * status changes only through the workflow functions
--   * published rows cannot be edited in place (edits become change requests)
--   * rows with a submission in review are locked
--   * only drafts can be deleted
-- -----------------------------------------------------------------------------
create or replace function public.enforce_reviewed_content()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_entity_type text := case tg_table_name
    when 'programs' then 'program'
    when 'subjects' then 'subject'
    else 'career_pathway'
  end;
begin
  if public.workflow_active() then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'New records start as drafts and are published through the review workflow.'
        using hint = 'WORKFLOW';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'Only drafts can be deleted. Archive published records instead.'
        using hint = 'WORKFLOW';
    end if;
    return old;
  end if;

  if new.status is distinct from old.status then
    raise exception 'Status changes go through the review workflow.' using hint = 'WORKFLOW';
  end if;

  if public.content_snapshot(to_jsonb(new)) is distinct from public.content_snapshot(to_jsonb(old)) then
    if old.status <> 'draft' then
      raise exception 'This record is published. Save your edits as a change request and submit it for review.'
        using hint = 'WORKFLOW';
    end if;
    if exists (
      select 1 from public.review_requests r
       where r.entity_type = v_entity_type
         and r.entity_id = old.id
         and r.status in ('submitted', 'under_review', 'approved')
    ) then
      raise exception 'This record is in review and cannot be edited until the review is finished.'
        using hint = 'LOCKED';
    end if;
    if tg_table_name = 'subjects' and exists (
      select 1
        from public.curriculum_subjects cs
        join public.curriculum_versions v on v.id = cs.curriculum_version_id
       where cs.subject_id = old.id
         and v.status in ('submitted', 'under_review', 'approved')
    ) then
      raise exception 'This subject belongs to a curriculum that is in review and cannot be edited right now.'
        using hint = 'LOCKED';
    end if;
  end if;

  return new;
end;
$$;

create trigger enforce_reviewed_content before insert or update or delete on public.programs
  for each row execute function public.enforce_reviewed_content();
create trigger enforce_reviewed_content before insert or update or delete on public.subjects
  for each row execute function public.enforce_reviewed_content();
create trigger enforce_reviewed_content before insert or update or delete on public.career_pathways
  for each row execute function public.enforce_reviewed_content();

-- -----------------------------------------------------------------------------
-- Curriculum versions (SRS 5.3 rules 4, 6, 7)
-- -----------------------------------------------------------------------------
create or replace function public.enforce_curriculum_version_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.workflow_active() then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'New curriculum versions start as drafts.' using hint = 'WORKFLOW';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status not in ('draft', 'rejected') then
      raise exception 'Submitted, approved, published and archived curriculum versions cannot be deleted.'
        using hint = 'WORKFLOW';
    end if;
    return old;
  end if;

  if new.status is distinct from old.status then
    raise exception 'Curriculum status changes go through the review workflow.' using hint = 'WORKFLOW';
  end if;

  -- Attaching a verified document is allowed at any stage; everything else is
  -- frozen once the version leaves draft.
  if old.status not in ('draft', 'rejected')
     and (public.content_snapshot(to_jsonb(new)) - 'document_id')
         is distinct from (public.content_snapshot(to_jsonb(old)) - 'document_id') then
    raise exception 'This curriculum version is locked. Create a new version to make changes.'
      using hint = 'LOCKED';
  end if;

  return new;
end;
$$;

create trigger enforce_curriculum_version_rules before insert or update or delete on public.curriculum_versions
  for each row execute function public.enforce_curriculum_version_rules();

-- Orders terms inside a curriculum: year 1 first semester = 11, summer = x3.
create or replace function public.term_rank(p_year_level integer, p_semester text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select p_year_level * 10 + case p_semester when 'first' then 1 when 'second' then 2 else 3 end;
$$;

-- Subject assignments and requisites can only change while the version is editable.
create or replace function public.enforce_curriculum_assignment_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_version_ids uuid[];
begin
  if public.workflow_active() then
    return coalesce(new, old);
  end if;

  if tg_table_name = 'curriculum_subjects' then
    v_version_ids := array_remove(array[
      (v_new ->> 'curriculum_version_id')::uuid,
      (v_old ->> 'curriculum_version_id')::uuid
    ], null);
  else
    select array_agg(cs.curriculum_version_id)
      into v_version_ids
      from public.curriculum_subjects cs
     where cs.id in ((v_new ->> 'curriculum_subject_id')::uuid, (v_old ->> 'curriculum_subject_id')::uuid);
  end if;

  if exists (
    select 1 from public.curriculum_versions v
     where v.id = any (coalesce(v_version_ids, '{}'))
       and v.status not in ('draft', 'rejected')
  ) then
    raise exception 'This curriculum version is locked. Create a new version to make changes.'
      using hint = 'LOCKED';
  end if;

  return coalesce(new, old);
end;
$$;

create trigger enforce_curriculum_assignment_rules before insert or update or delete on public.curriculum_subjects
  for each row execute function public.enforce_curriculum_assignment_rules();
create trigger enforce_curriculum_assignment_rules before insert or update or delete on public.subject_prerequisites
  for each row execute function public.enforce_curriculum_assignment_rules();

-- Requisites must point to a different subject in the same curriculum version;
-- prerequisites must come in an earlier term, corequisites in the same term.
create or replace function public.validate_subject_prerequisite()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_assignment public.curriculum_subjects%rowtype;
  v_requisite public.curriculum_subjects%rowtype;
begin
  select * into v_assignment from public.curriculum_subjects where id = new.curriculum_subject_id;
  if v_assignment.subject_id = new.prerequisite_subject_id then
    raise exception 'A subject cannot be its own prerequisite.' using hint = 'INVALID';
  end if;

  select * into v_requisite
    from public.curriculum_subjects
   where curriculum_version_id = v_assignment.curriculum_version_id
     and subject_id = new.prerequisite_subject_id;
  if not found then
    raise exception 'The requisite subject must be part of the same curriculum version.' using hint = 'INVALID';
  end if;

  if new.requisite_type = 'prerequisite'
     and public.term_rank(v_requisite.year_level, v_requisite.semester)
         >= public.term_rank(v_assignment.year_level, v_assignment.semester) then
    raise exception 'A prerequisite must be scheduled in an earlier term than the subject that requires it.'
      using hint = 'INVALID';
  end if;

  if new.requisite_type = 'corequisite'
     and public.term_rank(v_requisite.year_level, v_requisite.semester)
         <> public.term_rank(v_assignment.year_level, v_assignment.semester) then
    raise exception 'A corequisite must be scheduled in the same term.' using hint = 'INVALID';
  end if;

  return new;
end;
$$;

create trigger validate_subject_prerequisite before insert or update on public.subject_prerequisites
  for each row execute function public.validate_subject_prerequisite();

-- Moving a subject to another term must keep its requisites consistent.
create or replace function public.validate_curriculum_term_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_rank integer := public.term_rank(new.year_level, new.semester);
begin
  if new.year_level = old.year_level and new.semester = old.semester then
    return new;
  end if;

  -- Its own prerequisites must still come earlier.
  if exists (
    select 1
      from public.subject_prerequisites sp
      join public.curriculum_subjects req
        on req.curriculum_version_id = new.curriculum_version_id
       and req.subject_id = sp.prerequisite_subject_id
     where sp.curriculum_subject_id = new.id
       and (
         (sp.requisite_type = 'prerequisite' and public.term_rank(req.year_level, req.semester) >= v_rank)
         or (sp.requisite_type = 'corequisite' and public.term_rank(req.year_level, req.semester) <> v_rank)
       )
  ) then
    raise exception 'Moving this subject would place it before or beside one of its prerequisites. Update its requisites first.'
      using hint = 'INVALID';
  end if;

  -- Subjects that require it must still come later.
  if exists (
    select 1
      from public.subject_prerequisites sp
      join public.curriculum_subjects dep on dep.id = sp.curriculum_subject_id
     where dep.curriculum_version_id = new.curriculum_version_id
       and sp.prerequisite_subject_id = new.subject_id
       and (
         (sp.requisite_type = 'prerequisite' and v_rank >= public.term_rank(dep.year_level, dep.semester))
         or (sp.requisite_type = 'corequisite' and v_rank <> public.term_rank(dep.year_level, dep.semester))
       )
  ) then
    raise exception 'Other subjects list this one as a requisite. Moving it would break that order; update their requisites first.'
      using hint = 'INVALID';
  end if;

  return new;
end;
$$;

create trigger validate_curriculum_term_change before update on public.curriculum_subjects
  for each row execute function public.validate_curriculum_term_change();

-- Removing a subject from a version also removes requisite links that point to it.
create or replace function public.cleanup_requisites_after_removal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from public.subject_prerequisites sp
   using public.curriculum_subjects dep
   where dep.id = sp.curriculum_subject_id
     and dep.curriculum_version_id = old.curriculum_version_id
     and sp.prerequisite_subject_id = old.subject_id;
  return old;
end;
$$;

create trigger cleanup_requisites_after_removal after delete on public.curriculum_subjects
  for each row execute function public.cleanup_requisites_after_removal();

-- -----------------------------------------------------------------------------
-- Documents: verified files cannot be deleted through ordinary operations.
-- -----------------------------------------------------------------------------
create or replace function public.protect_verified_documents()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.verification_status = 'verified' and not public.workflow_active() then
    raise exception 'Verified documents cannot be deleted.' using hint = 'WORKFLOW';
  end if;
  return old;
end;
$$;

create trigger protect_verified_documents before delete on public.academic_documents
  for each row execute function public.protect_verified_documents();

-- -----------------------------------------------------------------------------
-- Staff profiles
-- -----------------------------------------------------------------------------
-- Every new auth user gets a profile with no role and no access.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create or replace function public.handle_auth_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_auth_user_email_change();

-- Never lock everyone out: keep at least one active system administrator.
create or replace function public.protect_last_system_admin()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_losing_admin boolean;
begin
  if old.role is distinct from 'system_admin' or not old.is_active then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    v_losing_admin := true;
  else
    v_losing_admin := new.role is distinct from 'system_admin' or not new.is_active;
  end if;

  if v_losing_admin and not exists (
    select 1 from public.profiles p
     where p.role = 'system_admin' and p.is_active and p.id <> old.id
  ) then
    raise exception 'At least one active system administrator is required.' using hint = 'CONFLICT';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger protect_last_system_admin before update or delete on public.profiles
  for each row execute function public.protect_last_system_admin();
