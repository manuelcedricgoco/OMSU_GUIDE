-- =============================================================================
-- OMSU-GUIDE · Migration 10 · Drafts in review cannot be deleted
--
-- A draft program, subject or career pathway with a submission waiting for
-- review (submitted, under review or approved) could still be deleted, which
-- left an orphaned item in the review queue. Deleting it now requires
-- withdrawing the submission first.
-- =============================================================================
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
    if exists (
      select 1 from public.review_requests r
       where r.entity_type = v_entity_type
         and r.entity_id = old.id
         and r.status in ('submitted', 'under_review', 'approved')
    ) then
      raise exception 'This draft is in review and cannot be deleted. Withdraw the submission first.'
        using hint = 'LOCKED';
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
