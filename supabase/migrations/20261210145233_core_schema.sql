-- =============================================================================
-- OMSU-GUIDE · Migration 1 · Core academic schema (SRS Part V, tables 1-12)
-- =============================================================================
-- Conventions
--   * uuid primary keys, timestamptz audit columns, text + CHECK instead of varchar
--   * list-like fields (objectives, skills, outcomes ...) are text[] so the UI can
--     render them as lists
--   * created_by / updated_by / *_by columns reference profiles (on delete set null)
--   * is_sample marks seeded demonstration records that are NOT verified
--     university information (see supabase/seed/remove_sample_data.sql)
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- Keeps updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Subject classification shared by subjects and curriculum assignments (FR-023).
create domain public.subject_category as text
  check (value in (
    'general_education', 'core', 'major', 'professional', 'elective',
    'minor', 'practicum', 'nstp', 'physical_education', 'other'
  ));

-- -----------------------------------------------------------------------------
-- TABLE 1: departments
-- -----------------------------------------------------------------------------
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null,
  description text,
  contact_email text,
  contact_number text,
  location text,
  is_active boolean not null default true,
  is_sample boolean not null default false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_name_length check (char_length(btrim(name)) between 2 and 160),
  constraint departments_code_format check (code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$'),
  constraint departments_email_format check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
create unique index departments_code_key on public.departments (lower(code));
create unique index departments_name_key on public.departments (lower(name));
comment on table public.departments is 'Academic departments represented at Mamburao Campus (SRS table 1).';

-- -----------------------------------------------------------------------------
-- TABLE 8: profiles (created early: other tables reference it)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  role text,
  department_id uuid,
  is_active boolean not null default false,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_department_fk foreign key (department_id)
    references public.departments (id) on delete restrict,
  constraint profiles_role_check check (role is null or role in ('department_rep', 'content_admin', 'system_admin')),
  constraint profiles_rep_needs_department check (role is distinct from 'department_rep' or department_id is not null),
  constraint profiles_active_needs_role check (not is_active or role is not null)
);
create index profiles_department_idx on public.profiles (department_id);
create index profiles_role_idx on public.profiles (role) where is_active;
comment on table public.profiles is 'Authorized staff accounts (SRS table 8). Public visitors never have accounts. A new sign-up gets no role and no access until a system administrator approves it.';

-- -----------------------------------------------------------------------------
-- TABLE 2: programs
-- -----------------------------------------------------------------------------
create table public.programs (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null,
  program_name text not null,
  program_code text not null,
  overview text,
  objectives text[] not null default '{}',
  educational_focus text,
  duration_years smallint,
  career_overview text,
  skills text[] not null default '{}',
  admission_requirements text,
  status text not null default 'draft',
  is_sample boolean not null default false,
  published_at timestamptz,
  published_by uuid,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint programs_department_fk foreign key (department_id)
    references public.departments (id) on delete restrict,
  constraint programs_status_check check (status in ('draft', 'active', 'archived')),
  constraint programs_name_length check (char_length(btrim(program_name)) between 3 and 200),
  constraint programs_code_format check (program_code ~ '^[A-Za-z][A-Za-z0-9._()-]{0,29}$'),
  constraint programs_duration_check check (duration_years is null or duration_years between 1 and 6),
  constraint programs_active_needs_publication check (status = 'draft' or published_at is not null)
);
create unique index programs_code_key on public.programs (lower(program_code));
create index programs_department_idx on public.programs (department_id);
create index programs_status_idx on public.programs (status);
create index programs_name_trgm_idx on public.programs using gin (program_name extensions.gin_trgm_ops);
comment on table public.programs is 'Degree programs (SRS table 2). Only status = active is public.';

-- -----------------------------------------------------------------------------
-- TABLE 9: academic_documents (before curriculum_versions, which references it)
-- -----------------------------------------------------------------------------
create table public.academic_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  document_type text not null default 'curriculum',
  file_path text not null,
  original_filename text not null,
  mime_type text not null,
  file_size bigint not null,
  department_id uuid,
  program_id uuid,
  verification_status text not null default 'pending',
  is_public boolean not null default false,
  review_notes text,
  verified_by uuid,
  verified_at timestamptz,
  uploaded_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_documents_department_fk foreign key (department_id)
    references public.departments (id) on delete restrict,
  constraint academic_documents_program_fk foreign key (program_id)
    references public.programs (id) on delete set null,
  constraint academic_documents_path_key unique (file_path),
  constraint academic_documents_type_check check (document_type in ('curriculum', 'program_guide', 'prospectus', 'memorandum', 'other')),
  constraint academic_documents_status_check check (verification_status in ('pending', 'verified', 'rejected')),
  constraint academic_documents_mime_check check (mime_type in ('application/pdf', 'image/png', 'image/jpeg')),
  constraint academic_documents_size_check check (file_size > 0 and file_size <= 10485760),
  constraint academic_documents_public_needs_verification check (not is_public or verification_status = 'verified'),
  constraint academic_documents_title_length check (char_length(btrim(title)) between 3 and 200)
);
create index academic_documents_status_idx on public.academic_documents (verification_status, created_at desc);
create index academic_documents_department_idx on public.academic_documents (department_id);
create index academic_documents_program_idx on public.academic_documents (program_id);
comment on table public.academic_documents is 'Uploaded curriculum and supporting documents (SRS table 9). Files live in the private storage bucket academic-documents.';

-- -----------------------------------------------------------------------------
-- TABLE 3: curriculum_versions
-- -----------------------------------------------------------------------------
create table public.curriculum_versions (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null,
  version_name text not null,
  effective_school_year text not null,
  approval_reference text,
  notes text,
  document_id uuid,
  status text not null default 'draft',
  review_notes text,
  is_sample boolean not null default false,
  submitted_by uuid,
  submitted_at timestamptz,
  approved_by uuid,
  approved_at timestamptz,
  published_by uuid,
  published_at timestamptz,
  archived_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curriculum_versions_program_fk foreign key (program_id)
    references public.programs (id) on delete restrict,
  constraint curriculum_versions_document_fk foreign key (document_id)
    references public.academic_documents (id) on delete set null,
  constraint curriculum_versions_status_check check (status in ('draft', 'submitted', 'under_review', 'approved', 'published', 'rejected', 'archived')),
  constraint curriculum_versions_name_length check (char_length(btrim(version_name)) between 3 and 120),
  constraint curriculum_versions_school_year check (
    case
      when effective_school_year ~ '^[0-9]{4}-[0-9]{4}$'
        then substr(effective_school_year, 6, 4)::int = substr(effective_school_year, 1, 4)::int + 1
      else false
    end
  ),
  -- SRS 5.3 rule 4: a curriculum version cannot be published without approval.
  constraint curriculum_versions_publication_needs_approval check (
    status not in ('published', 'archived') or (approved_at is not null and published_at is not null)
  )
);
create unique index curriculum_versions_name_key on public.curriculum_versions (program_id, lower(version_name));
create index curriculum_versions_program_status_idx on public.curriculum_versions (program_id, status);
create index curriculum_versions_document_idx on public.curriculum_versions (document_id);
comment on table public.curriculum_versions is 'Curriculum versions per program (SRS table 3). Published and archived versions are public; drafts and pending versions are not.';

-- -----------------------------------------------------------------------------
-- TABLE 4: subjects (reusable across programs and curriculum versions)
-- -----------------------------------------------------------------------------
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  subject_code text not null,
  subject_name text not null,
  description text,
  simplified_description text,
  units numeric(4,1),
  lecture_units numeric(4,1),
  laboratory_units numeric(4,1),
  category public.subject_category not null default 'major',
  learning_outcomes text[] not null default '{}',
  activities text[] not null default '{}',
  sample_projects text[] not null default '{}',
  skills text[] not null default '{}',
  department_id uuid,
  status text not null default 'draft',
  is_sample boolean not null default false,
  published_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subjects_department_fk foreign key (department_id)
    references public.departments (id) on delete restrict,
  constraint subjects_status_check check (status in ('draft', 'published')),
  constraint subjects_code_format check (subject_code ~ '^[A-Za-z0-9][A-Za-z0-9 ._()/-]{0,29}$'),
  constraint subjects_name_length check (char_length(btrim(subject_name)) between 2 and 200),
  constraint subjects_units_range check (units is null or units between 0 and 30),
  constraint subjects_lecture_units_range check (lecture_units is null or lecture_units between 0 and 30),
  constraint subjects_laboratory_units_range check (laboratory_units is null or laboratory_units between 0 and 30),
  constraint subjects_published_has_date check (status = 'draft' or published_at is not null)
);
create unique index subjects_code_name_key on public.subjects (lower(subject_code), lower(subject_name));
create index subjects_department_idx on public.subjects (department_id);
create index subjects_status_idx on public.subjects (status);
create index subjects_name_trgm_idx on public.subjects using gin (subject_name extensions.gin_trgm_ops);
create index subjects_code_trgm_idx on public.subjects using gin (subject_code extensions.gin_trgm_ops);
comment on table public.subjects is 'Reusable subject catalogue (SRS table 4). department_id is null for shared subjects such as General Education.';
comment on column public.subjects.description is 'Official course description.';
comment on column public.subjects.simplified_description is 'Student-friendly explanation. Not an official description (SRS 2.4).';

-- -----------------------------------------------------------------------------
-- TABLE 5: curriculum_subjects
-- -----------------------------------------------------------------------------
create table public.curriculum_subjects (
  id uuid primary key default gen_random_uuid(),
  curriculum_version_id uuid not null,
  subject_id uuid not null,
  year_level smallint not null,
  semester text not null,
  subject_category public.subject_category not null,
  display_order integer not null default 0,
  notes text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint curriculum_subjects_version_fk foreign key (curriculum_version_id)
    references public.curriculum_versions (id) on delete cascade,
  constraint curriculum_subjects_subject_fk foreign key (subject_id)
    references public.subjects (id) on delete restrict,
  constraint curriculum_subjects_year_range check (year_level between 1 and 6),
  constraint curriculum_subjects_semester_check check (semester in ('first', 'second', 'summer')),
  -- SRS 5.3 rule 9: no duplicate assignment of a subject within a curriculum version.
  constraint curriculum_subjects_unique_subject unique (curriculum_version_id, subject_id)
);
create index curriculum_subjects_term_idx on public.curriculum_subjects (curriculum_version_id, year_level, semester, display_order);
create index curriculum_subjects_subject_idx on public.curriculum_subjects (subject_id);
comment on table public.curriculum_subjects is 'Places a subject in a curriculum version, year level and term (SRS table 5).';

-- -----------------------------------------------------------------------------
-- TABLE 6: subject_prerequisites (prerequisites and corequisites, FR-022)
-- -----------------------------------------------------------------------------
create table public.subject_prerequisites (
  id uuid primary key default gen_random_uuid(),
  curriculum_subject_id uuid not null,
  prerequisite_subject_id uuid not null,
  requisite_type text not null default 'prerequisite',
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint subject_prerequisites_assignment_fk foreign key (curriculum_subject_id)
    references public.curriculum_subjects (id) on delete cascade,
  constraint subject_prerequisites_subject_fk foreign key (prerequisite_subject_id)
    references public.subjects (id) on delete restrict,
  constraint subject_prerequisites_type_check check (requisite_type in ('prerequisite', 'corequisite')),
  constraint subject_prerequisites_unique unique (curriculum_subject_id, prerequisite_subject_id)
);
create index subject_prerequisites_subject_idx on public.subject_prerequisites (prerequisite_subject_id);
comment on table public.subject_prerequisites is 'Prerequisite and corequisite links inside one curriculum version (SRS table 6).';

-- -----------------------------------------------------------------------------
-- TABLE 7: career_pathways
-- -----------------------------------------------------------------------------
create table public.career_pathways (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null,
  career_title text not null,
  description text,
  required_skills text[] not null default '{}',
  industry text,
  workplace_examples text[] not null default '{}',
  is_regulated boolean not null default false,
  regulation_note text,
  display_order integer not null default 0,
  status text not null default 'draft',
  is_sample boolean not null default false,
  published_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint career_pathways_program_fk foreign key (program_id)
    references public.programs (id) on delete cascade,
  constraint career_pathways_status_check check (status in ('draft', 'published', 'archived')),
  constraint career_pathways_title_length check (char_length(btrim(career_title)) between 2 and 160),
  -- FR-057: regulated professions must explain the licensing requirement.
  constraint career_pathways_regulation_note check (not is_regulated or nullif(btrim(regulation_note), '') is not null),
  constraint career_pathways_published_has_date check (status = 'draft' or published_at is not null)
);
create index career_pathways_program_idx on public.career_pathways (program_id, status, display_order);
comment on table public.career_pathways is 'Possible career paths per program (SRS table 7). Never a promise of employment.';

-- -----------------------------------------------------------------------------
-- TABLE 10: announcements
-- -----------------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  content text not null,
  category text not null default 'general',
  start_date timestamptz not null default now(),
  expiry_date timestamptz,
  status text not null default 'draft',
  is_sample boolean not null default false,
  published_at timestamptz,
  published_by uuid,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint announcements_category_check check (category in ('admission', 'enrollment', 'academic', 'scholarship', 'event', 'general')),
  constraint announcements_status_check check (status in ('draft', 'published', 'archived')),
  constraint announcements_title_length check (char_length(btrim(title)) between 3 and 200),
  constraint announcements_content_length check (char_length(btrim(content)) between 1 and 10000),
  constraint announcements_dates_check check (expiry_date is null or expiry_date > start_date)
);
create index announcements_public_idx on public.announcements (status, start_date desc);

-- -----------------------------------------------------------------------------
-- TABLE 11: feedback (visitor correction requests, MOD-011)
-- -----------------------------------------------------------------------------
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  target_type text not null,
  target_id uuid,
  target_label text,
  page_url text,
  message text not null,
  email text,
  status text not null default 'pending',
  admin_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint feedback_target_type_check check (target_type in ('program', 'subject', 'curriculum', 'department', 'career', 'page', 'other')),
  constraint feedback_status_check check (status in ('pending', 'reviewed', 'resolved', 'rejected')),
  constraint feedback_message_length check (char_length(btrim(message)) between 10 and 2000),
  constraint feedback_email_format check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  constraint feedback_label_length check (target_label is null or char_length(target_label) <= 200),
  constraint feedback_page_url_length check (page_url is null or char_length(page_url) <= 500)
);
create index feedback_status_idx on public.feedback (status, created_at desc);
comment on column public.feedback.email is 'Optional contact address supplied by the visitor (personal data under RA 10173; never shown publicly).';

-- -----------------------------------------------------------------------------
-- TABLE 12: audit_logs (append-only; immutability enforced in migration 3)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_user_idx on public.audit_logs (user_id, created_at desc);
comment on column public.audit_logs.user_id is 'Actor (profiles.id). Deliberately not a foreign key, so the trail survives account removal. Null means a direct database change (for example a migration or seed).';

-- -----------------------------------------------------------------------------
-- Actor foreign keys (who created / edited / reviewed / published)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('departments', 'created_by'), ('departments', 'updated_by'),
      ('programs', 'created_by'), ('programs', 'updated_by'), ('programs', 'published_by'),
      ('academic_documents', 'verified_by'), ('academic_documents', 'uploaded_by'), ('academic_documents', 'updated_by'),
      ('curriculum_versions', 'submitted_by'), ('curriculum_versions', 'approved_by'),
      ('curriculum_versions', 'published_by'), ('curriculum_versions', 'created_by'), ('curriculum_versions', 'updated_by'),
      ('subjects', 'created_by'), ('subjects', 'updated_by'),
      ('curriculum_subjects', 'created_by'), ('curriculum_subjects', 'updated_by'),
      ('subject_prerequisites', 'created_by'),
      ('career_pathways', 'created_by'), ('career_pathways', 'updated_by'),
      ('announcements', 'published_by'), ('announcements', 'created_by'), ('announcements', 'updated_by'),
      ('feedback', 'reviewed_by'), ('feedback', 'updated_by')
    ) as t(table_name, column_name)
  loop
    execute format(
      'alter table public.%I add constraint %I foreign key (%I) references public.profiles (id) on delete set null',
      r.table_name, r.table_name || '_' || r.column_name || '_fk', r.column_name
    );
    execute format(
      'create index %I on public.%I (%I)',
      r.table_name || '_' || r.column_name || '_idx', r.table_name, r.column_name
    );
  end loop;
end;
$$;
