-- =============================================================================
-- OMSU-GUIDE · Migration 2 · Review queue, information hub, assessment, settings
-- (SRS 2.6, 2.8, 2.9, 2.10 and the "additional recommended tables" in 5.4)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- review_requests: one row per submission in the publishing workflow (FR-075/076)
--   change_type = create  -> a draft record submitted for first publication
--   change_type = update  -> proposed edits to a record that is already public;
--                            proposed_changes is applied only when published
-- -----------------------------------------------------------------------------
create table public.review_requests (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid not null,
  change_type text not null,
  department_id uuid,
  entity_label text not null,
  summary text,
  proposed_changes jsonb,
  base_values jsonb,
  status text not null default 'draft',
  is_sample boolean not null default false,
  submitted_by uuid,
  submitted_at timestamptz,
  reviewer_id uuid,
  review_started_at timestamptz,
  decided_by uuid,
  decided_at timestamptz,
  review_notes text,
  published_by uuid,
  published_at timestamptz,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint review_requests_department_fk foreign key (department_id)
    references public.departments (id) on delete set null,
  constraint review_requests_entity_type_check check (entity_type in ('program', 'subject', 'career_pathway', 'curriculum_version')),
  constraint review_requests_change_type_check check (change_type in ('create', 'update')),
  constraint review_requests_status_check check (status in ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'published', 'withdrawn')),
  constraint review_requests_update_has_changes check (change_type <> 'update' or jsonb_typeof(proposed_changes) = 'object'),
  constraint review_requests_rejection_has_notes check (status <> 'rejected' or nullif(btrim(review_notes), '') is not null),
  constraint review_requests_curriculum_is_versioned check (entity_type <> 'curriculum_version' or change_type = 'create')
);
-- Only one open submission per record at a time.
create unique index review_requests_one_open_per_entity on public.review_requests (entity_type, entity_id)
  where status in ('draft', 'submitted', 'under_review', 'approved');
create index review_requests_queue_idx on public.review_requests (status, submitted_at);
create index review_requests_department_idx on public.review_requests (department_id, status);
create index review_requests_entity_idx on public.review_requests (entity_type, entity_id, created_at desc);
comment on table public.review_requests is 'Submissions moving through Draft -> Submitted -> Under review -> Approved -> Published (or Rejected/Withdrawn).';

-- -----------------------------------------------------------------------------
-- Information hub (MOD-008)
-- -----------------------------------------------------------------------------
create table public.glossary_terms (
  id uuid primary key default gen_random_uuid(),
  term text not null,
  definition text not null,
  related_terms text[] not null default '{}',
  is_published boolean not null default false,
  is_sample boolean not null default false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint glossary_terms_term_length check (char_length(btrim(term)) between 2 and 120),
  constraint glossary_terms_definition_length check (char_length(btrim(definition)) between 5 and 2000)
);
create unique index glossary_terms_term_key on public.glossary_terms (lower(term));

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text not null default 'general',
  display_order integer not null default 0,
  is_published boolean not null default false,
  is_sample boolean not null default false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint faqs_category_check check (category in ('general', 'admission', 'programs', 'curriculum', 'enrollment', 'careers', 'platform')),
  constraint faqs_question_length check (char_length(btrim(question)) between 5 and 300),
  constraint faqs_answer_length check (char_length(btrim(answer)) between 5 and 4000)
);
create index faqs_public_idx on public.faqs (is_published, category, display_order);

create table public.external_links (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  url text not null,
  description text,
  category text not null default 'official',
  display_order integer not null default 0,
  is_published boolean not null default false,
  is_sample boolean not null default false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint external_links_url_format check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  constraint external_links_category_check check (category in ('official', 'admission', 'scholarship', 'government', 'other')),
  constraint external_links_label_length check (char_length(btrim(label)) between 2 and 120)
);
create index external_links_public_idx on public.external_links (is_published, category, display_order);

-- -----------------------------------------------------------------------------
-- Campus directory: offices, facilities and student services (MOD-009)
-- -----------------------------------------------------------------------------
create table public.campus_offices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  office_type text not null default 'office',
  description text,
  location text,
  contact_email text,
  contact_number text,
  office_hours text,
  services text[] not null default '{}',
  department_id uuid,
  display_order integer not null default 0,
  is_published boolean not null default false,
  is_sample boolean not null default false,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campus_offices_department_fk foreign key (department_id)
    references public.departments (id) on delete set null,
  constraint campus_offices_type_check check (office_type in ('office', 'facility', 'service')),
  constraint campus_offices_name_length check (char_length(btrim(name)) between 2 and 160),
  constraint campus_offices_email_format check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
create index campus_offices_public_idx on public.campus_offices (is_published, office_type, display_order);
create index campus_offices_department_idx on public.campus_offices (department_id);

-- -----------------------------------------------------------------------------
-- Site settings: a single row managed by system administrators
-- -----------------------------------------------------------------------------
create table public.site_settings (
  id smallint primary key default 1,
  platform_name text not null default 'OMSU-GUIDE',
  university_name text not null default 'Occidental Mindoro State University',
  campus_name text not null default 'Mamburao Campus',
  tagline text not null default 'Know Your Course. Understand Your Future.',
  disclaimer text not null default 'The academic information presented on OMSU-GUIDE is intended to help prospective and current students explore academic programs and understand curriculum structures. While information is reviewed and maintained by authorized personnel, users should confirm official admission, enrollment, and academic requirements with Occidental Mindoro State University and the appropriate academic department.',
  contact_email text,
  contact_number text,
  address text,
  website_url text,
  facebook_url text,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint site_settings_singleton check (id = 1),
  constraint site_settings_website_format check (website_url is null or website_url ~ '^https://[^\s]+$'),
  constraint site_settings_facebook_format check (facebook_url is null or facebook_url ~ '^https://[^\s]+$'),
  constraint site_settings_email_format check (contact_email is null or contact_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
insert into public.site_settings (id) values (1);

-- -----------------------------------------------------------------------------
-- Course interest assessment (MOD-006)
--   option weights point answers at interest categories; programs are mapped to
--   categories by authorized staff once the official program list is known.
-- -----------------------------------------------------------------------------
create table public.interest_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name text not null,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint interest_categories_slug_key unique (slug),
  constraint interest_categories_slug_format check (slug ~ '^[a-z][a-z0-9_]{1,39}$'),
  constraint interest_categories_name_length check (char_length(btrim(name)) between 2 and 80)
);

create table public.assessment_questions (
  id uuid primary key default gen_random_uuid(),
  prompt text not null,
  help_text text,
  allow_multiple boolean not null default false,
  max_choices smallint,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assessment_questions_prompt_length check (char_length(btrim(prompt)) between 5 and 300),
  constraint assessment_questions_max_choices check (max_choices is null or (allow_multiple and max_choices between 2 and 10))
);

create table public.assessment_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  label text not null,
  display_order integer not null default 0,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint assessment_options_question_fk foreign key (question_id)
    references public.assessment_questions (id) on delete cascade,
  constraint assessment_options_label_length check (char_length(btrim(label)) between 1 and 200)
);
create index assessment_options_question_idx on public.assessment_options (question_id, display_order);

create table public.assessment_option_weights (
  option_id uuid not null,
  category_id uuid not null,
  weight smallint not null,
  primary key (option_id, category_id),
  constraint assessment_option_weights_option_fk foreign key (option_id)
    references public.assessment_options (id) on delete cascade,
  constraint assessment_option_weights_category_fk foreign key (category_id)
    references public.interest_categories (id) on delete cascade,
  constraint assessment_option_weights_range check (weight between 1 and 5)
);
create index assessment_option_weights_category_idx on public.assessment_option_weights (category_id);

create table public.program_interest_categories (
  program_id uuid not null,
  category_id uuid not null,
  weight smallint not null default 3,
  primary key (program_id, category_id),
  constraint program_interest_categories_program_fk foreign key (program_id)
    references public.programs (id) on delete cascade,
  constraint program_interest_categories_category_fk foreign key (category_id)
    references public.interest_categories (id) on delete cascade,
  constraint program_interest_categories_range check (weight between 1 and 5)
);
create index program_interest_categories_category_idx on public.program_interest_categories (category_id);

-- -----------------------------------------------------------------------------
-- Actor foreign keys for the tables above
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('review_requests', 'submitted_by'), ('review_requests', 'reviewer_id'), ('review_requests', 'decided_by'),
      ('review_requests', 'published_by'), ('review_requests', 'created_by'), ('review_requests', 'updated_by'),
      ('glossary_terms', 'created_by'), ('glossary_terms', 'updated_by'),
      ('faqs', 'created_by'), ('faqs', 'updated_by'),
      ('external_links', 'created_by'), ('external_links', 'updated_by'),
      ('campus_offices', 'created_by'), ('campus_offices', 'updated_by'),
      ('site_settings', 'updated_by'),
      ('interest_categories', 'created_by'), ('interest_categories', 'updated_by'),
      ('assessment_questions', 'created_by'), ('assessment_questions', 'updated_by'),
      ('assessment_options', 'created_by'), ('assessment_options', 'updated_by')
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
