-- =============================================================================
-- OMSU-GUIDE · Migration 13 · Curriculum files read by AI, checked by staff
-- (SRS Part XV, item 3).
--
-- AI only proposes rows. Nothing reaches the subject list or a curriculum until
-- a staff member has compared every row with the file and ticked it, and even
-- then everything arrives as a draft that goes through the normal review.
-- =============================================================================

create table public.curriculum_extractions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null,
  program_id uuid not null,
  -- reading: AI is reading the file. ready: the rows wait to be checked.
  -- failed: the reading did not work. applied: a draft curriculum was made from it.
  status text not null default 'reading',
  -- One object per subject: subject_code, subject_name, units, lecture_units,
  -- laboratory_units, year_level, semester, category, prerequisites[],
  -- corequisites[], note, checked.
  rows jsonb not null default '[]'::jsonb,
  -- What the reader said it could not read clearly.
  notes text,
  -- Why a reading failed: busy (the free AI limit was reached), failed, no_subjects.
  error text,
  curriculum_version_id uuid,
  created_by uuid,
  updated_by uuid,
  applied_by uuid,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curriculum_extractions_document_fk foreign key (document_id)
    references public.academic_documents (id) on delete cascade,
  constraint curriculum_extractions_program_fk foreign key (program_id)
    references public.programs (id) on delete cascade,
  constraint curriculum_extractions_version_fk foreign key (curriculum_version_id)
    references public.curriculum_versions (id) on delete set null,
  constraint curriculum_extractions_status_check check (status in ('reading', 'ready', 'failed', 'applied')),
  constraint curriculum_extractions_rows_is_list check (jsonb_typeof(rows) = 'array'),
  constraint curriculum_extractions_applied_has_date check (status <> 'applied' or applied_at is not null)
);
create index curriculum_extractions_document_idx on public.curriculum_extractions (document_id, created_at desc);
create index curriculum_extractions_program_idx on public.curriculum_extractions (program_id);
create index curriculum_extractions_version_idx on public.curriculum_extractions (curriculum_version_id);
comment on table public.curriculum_extractions is
  'Subjects that AI read from an uploaded curriculum file, waiting for staff to check them (SRS Part XV, item 3).';

create trigger set_updated_at before update on public.curriculum_extractions
  for each row execute function public.set_updated_at();
create trigger audit_row_change after insert or update or delete on public.curriculum_extractions
  for each row execute function public.audit_row_change();

alter table public.curriculum_extractions enable row level security;
revoke all on table public.curriculum_extractions from anon, authenticated;
grant select, insert, update, delete on table public.curriculum_extractions to service_role;

-- -----------------------------------------------------------------------------
-- Turns checked rows into a new draft curriculum version, in one transaction.
-- Subjects already in the subject list (same code and title) are reused; the
-- others are added as draft subjects of the program's department.
-- -----------------------------------------------------------------------------
create or replace function public.apply_curriculum_extraction(
  p_extraction_id uuid,
  p_rows jsonb,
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
  v_extraction public.curriculum_extractions;
  v_program public.programs;
  v_document public.academic_documents;
  v_version public.curriculum_versions;
  v_subject public.subjects;
  v_row jsonb;
  v_place bigint;
  v_code text;
  v_kind text;
  v_requisite text;
  v_entry_id uuid;
  -- lower(code) -> subject id, and row place -> curriculum_subjects id
  v_subjects jsonb := '{}'::jsonb;
  v_entries jsonb := '{}'::jsonb;
begin
  select * into v_extraction from public.curriculum_extractions where id = p_extraction_id for update;
  if not found then
    raise exception 'The AI reading was not found.' using hint = 'NOT_FOUND';
  end if;
  if v_extraction.status <> 'ready' then
    raise exception 'This AI reading is not waiting to be checked.' using hint = 'CONFLICT';
  end if;

  select * into v_program from public.programs where id = v_extraction.program_id;
  perform public.assert_department_access(v_actor, v_program.department_id);

  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'Keep at least one subject.' using hint = 'INVALID';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) r where (r.value ->> 'checked') is distinct from 'true') then
    raise exception 'Tick every subject after comparing it with the file.' using hint = 'INVALID';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) r
     group by lower(btrim(r.value ->> 'subject_code'))
    having count(*) > 1
  ) then
    raise exception 'Two subjects in the list use the same code.' using hint = 'INVALID';
  end if;

  select * into v_document from public.academic_documents where id = v_extraction.document_id;

  insert into public.curriculum_versions (
    program_id, version_name, effective_school_year, notes, document_id, status, created_by, updated_by
  ) values (
    v_program.id, btrim(p_version_name), btrim(p_effective_school_year),
    'Read by AI from ' || v_document.title || ', then checked by staff.',
    case when v_document.verification_status = 'verified' and v_document.program_id = v_program.id then v_document.id end,
    'draft', p_actor, p_actor
  )
  returning * into v_version;

  for v_row, v_place in select r.value, r.ordinality from jsonb_array_elements(p_rows) with ordinality as r loop
    v_code := lower(btrim(v_row ->> 'subject_code'));
    select * into v_subject
      from public.subjects s
     where lower(s.subject_code) = v_code
       and lower(s.subject_name) = lower(btrim(v_row ->> 'subject_name'));
    if found then
      if v_actor.role = 'department_rep'
         and v_subject.status <> 'published'
         and v_subject.department_id is not null
         and v_subject.department_id <> v_actor.department_id then
        raise exception '% (%) is a draft of another department. Ask a content administrator to publish it first.',
          v_subject.subject_code, v_subject.subject_name using hint = 'FORBIDDEN';
      end if;
    else
      insert into public.subjects (
        subject_code, subject_name, units, lecture_units, laboratory_units, category,
        department_id, status, created_by, updated_by
      ) values (
        btrim(v_row ->> 'subject_code'), btrim(v_row ->> 'subject_name'),
        (v_row ->> 'units')::numeric, (v_row ->> 'lecture_units')::numeric, (v_row ->> 'laboratory_units')::numeric,
        coalesce(v_row ->> 'category', 'major')::public.subject_category,
        v_program.department_id, 'draft', p_actor, p_actor
      )
      returning * into v_subject;
    end if;

    insert into public.curriculum_subjects (
      curriculum_version_id, subject_id, year_level, semester, subject_category, display_order, notes, created_by, updated_by
    ) values (
      v_version.id, v_subject.id, (v_row ->> 'year_level')::smallint, v_row ->> 'semester',
      coalesce(v_row ->> 'category', v_subject.category::text)::public.subject_category,
      v_place, nullif(btrim(coalesce(v_row ->> 'note', '')), ''), p_actor, p_actor
    )
    returning id into v_entry_id;

    v_subjects := v_subjects || jsonb_build_object(v_code, v_subject.id);
    v_entries := v_entries || jsonb_build_object(v_place::text, v_entry_id);
  end loop;

  -- Requisites point at subjects of this list, by code. The requisite trigger
  -- checks that prerequisites come earlier and corequisites in the same term.
  for v_row, v_place in select r.value, r.ordinality from jsonb_array_elements(p_rows) with ordinality as r loop
    foreach v_kind in array array['prerequisite', 'corequisite'] loop
      for v_requisite in select jsonb_array_elements_text(coalesce(v_row -> (v_kind || 's'), '[]'::jsonb)) loop
        if not v_subjects ? lower(btrim(v_requisite)) then
          raise exception 'The requisite % is not in the list.', v_requisite using hint = 'INVALID';
        end if;
        insert into public.subject_prerequisites (curriculum_subject_id, prerequisite_subject_id, requisite_type, created_by)
        values ((v_entries ->> v_place::text)::uuid, (v_subjects ->> lower(btrim(v_requisite)))::uuid, v_kind, p_actor)
        on conflict (curriculum_subject_id, prerequisite_subject_id) do nothing;
      end loop;
    end loop;
  end loop;

  update public.curriculum_extractions
     set status = 'applied',
         rows = p_rows,
         curriculum_version_id = v_version.id,
         applied_by = p_actor,
         applied_at = now(),
         updated_by = p_actor
   where id = p_extraction_id;

  return v_version;
end;
$$;

revoke all on function public.apply_curriculum_extraction(uuid, jsonb, text, text, uuid) from public, anon, authenticated;
grant execute on function public.apply_curriculum_extraction(uuid, jsonb, text, text, uuid) to service_role;
