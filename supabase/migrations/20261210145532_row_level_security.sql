-- =============================================================================
-- OMSU-GUIDE · Migration 5 · Row Level Security, grants and public search
-- (SRS 11.3: restrict public access to approved published information)
--
--   * anon/authenticated can only SELECT published information
--   * no INSERT/UPDATE/DELETE for anon/authenticated at all: every write goes
--     through the API (service role) after authentication and role checks
--   * feedback, review queue and audit trail are invisible to the public roles
-- =============================================================================

do $$
declare
  t text;
begin
  foreach t in array array[
    'departments', 'profiles', 'programs', 'academic_documents', 'curriculum_versions',
    'subjects', 'curriculum_subjects', 'subject_prerequisites', 'career_pathways',
    'announcements', 'feedback', 'audit_logs', 'review_requests', 'glossary_terms',
    'faqs', 'external_links', 'campus_offices', 'site_settings', 'interest_categories',
    'assessment_questions', 'assessment_options', 'assessment_option_weights',
    'program_interest_categories'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on table public.%I from anon, authenticated', t);
  end loop;
end;
$$;

-- Private tables: no public read either (defence in depth on top of RLS).
revoke select on table public.feedback, public.audit_logs, public.review_requests from anon, authenticated;
revoke select on table public.profiles from anon;

-- -----------------------------------------------------------------------------
-- Public read policies
-- -----------------------------------------------------------------------------
create policy "Public can read active departments"
  on public.departments for select to anon, authenticated
  using (is_active);

create policy "Public can read active programs"
  on public.programs for select to anon, authenticated
  using (status = 'active');

create policy "Public can read published and archived curricula of active programs"
  on public.curriculum_versions for select to anon, authenticated
  using (
    status in ('published', 'archived')
    and exists (select 1 from public.programs p where p.id = program_id and p.status = 'active')
  );

create policy "Public can read subjects placed in public curricula"
  on public.curriculum_subjects for select to anon, authenticated
  using (
    exists (
      select 1
        from public.curriculum_versions v
        join public.programs p on p.id = v.program_id
       where v.id = curriculum_version_id
         and v.status in ('published', 'archived')
         and p.status = 'active'
    )
  );

create policy "Public can read published subjects"
  on public.subjects for select to anon, authenticated
  using (status = 'published');

create policy "Public can read requisites of public curriculum entries"
  on public.subject_prerequisites for select to anon, authenticated
  using (
    exists (
      select 1
        from public.curriculum_subjects cs
        join public.curriculum_versions v on v.id = cs.curriculum_version_id
        join public.programs p on p.id = v.program_id
       where cs.id = curriculum_subject_id
         and v.status in ('published', 'archived')
         and p.status = 'active'
    )
  );

create policy "Public can read published careers of active programs"
  on public.career_pathways for select to anon, authenticated
  using (
    status = 'published'
    and exists (select 1 from public.programs p where p.id = program_id and p.status = 'active')
  );

create policy "Public can read current announcements"
  on public.announcements for select to anon, authenticated
  using (status = 'published' and start_date <= now() and (expiry_date is null or expiry_date > now()));

create policy "Public can read verified public documents"
  on public.academic_documents for select to anon, authenticated
  using (verification_status = 'verified' and is_public);

create policy "Public can read published glossary terms"
  on public.glossary_terms for select to anon, authenticated
  using (is_published);

create policy "Public can read published FAQs"
  on public.faqs for select to anon, authenticated
  using (is_published);

create policy "Public can read published links"
  on public.external_links for select to anon, authenticated
  using (is_published);

create policy "Public can read published directory entries"
  on public.campus_offices for select to anon, authenticated
  using (is_published);

create policy "Public can read site settings"
  on public.site_settings for select to anon, authenticated
  using (true);

create policy "Public can read active interest categories"
  on public.interest_categories for select to anon, authenticated
  using (is_active);

create policy "Public can read active assessment questions"
  on public.assessment_questions for select to anon, authenticated
  using (is_active);

create policy "Public can read options of active questions"
  on public.assessment_options for select to anon, authenticated
  using (exists (select 1 from public.assessment_questions q where q.id = question_id and q.is_active));

create policy "Public can read assessment option weights"
  on public.assessment_option_weights for select to anon, authenticated
  using (true);

create policy "Public can read interest mapping of active programs"
  on public.program_interest_categories for select to anon, authenticated
  using (exists (select 1 from public.programs p where p.id = program_id and p.status = 'active'));

create policy "Staff can read their own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Public search (FR-003, FR-068). Runs with the caller's rights, so RLS applies.
-- -----------------------------------------------------------------------------
create or replace function public.search_public(p_query text, p_limit integer default 20)
returns table (
  result_type text,
  result_id uuid,
  title text,
  subtitle text,
  code text,
  link_key text,
  score real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with params as (
    select
      btrim(coalesce(p_query, '')) as q,
      '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern,
      least(greatest(coalesce(p_limit, 20), 1), 50) as lim
  ),
  results as (
    select 'program'::text as result_type, p.id as result_id, p.program_name as title,
           d.name as subtitle, p.program_code as code, p.program_code as link_key,
           (greatest(extensions.similarity(p.program_name, params.q), extensions.similarity(p.program_code, params.q))
             + case when lower(p.program_code) = lower(params.q) then 2 else 0 end
             + case when p.program_name ilike params.pattern or p.program_code ilike params.pattern then 1 else 0 end
           )::double precision as score
      from public.programs p
      join public.departments d on d.id = p.department_id
     cross join params
     where p.status = 'active'
       and (p.program_name ilike params.pattern or p.program_code ilike params.pattern
            or p.overview ilike params.pattern or extensions.similarity(p.program_name, params.q) > 0.3)

    union all
    select 'subject', s.id, s.subject_name, s.subject_code, s.subject_code, s.id::text,
           (greatest(extensions.similarity(s.subject_name, params.q), extensions.similarity(s.subject_code, params.q))
             + case when lower(s.subject_code) = lower(params.q) then 1.5 else 0 end
             + case when s.subject_name ilike params.pattern or s.subject_code ilike params.pattern then 0.8 else 0 end
           )::double precision
      from public.subjects s
     cross join params
     where s.status = 'published'
       and (s.subject_name ilike params.pattern or s.subject_code ilike params.pattern
            or s.description ilike params.pattern or s.simplified_description ilike params.pattern
            or extensions.similarity(s.subject_name, params.q) > 0.35)

    union all
    select 'department', d.id, d.name, d.code, d.code, d.id::text,
           (extensions.similarity(d.name, params.q)
             + case when d.name ilike params.pattern or d.code ilike params.pattern then 0.7 else 0 end
           )::double precision
      from public.departments d
     cross join params
     where d.is_active
       and (d.name ilike params.pattern or d.code ilike params.pattern or d.description ilike params.pattern)

    union all
    select 'career', c.id, c.career_title, p.program_code || ' · ' || coalesce(c.industry, 'Career pathway'),
           p.program_code, p.program_code,
           (extensions.similarity(c.career_title, params.q)
             + case when c.career_title ilike params.pattern then 0.6 else 0 end
           )::double precision
      from public.career_pathways c
      join public.programs p on p.id = c.program_id
     cross join params
     where c.status = 'published' and p.status = 'active'
       and (c.career_title ilike params.pattern or c.industry ilike params.pattern or c.description ilike params.pattern)

    union all
    select 'glossary', g.id, g.term, left(g.definition, 140), null, g.id::text,
           (extensions.similarity(g.term, params.q)
             + case when g.term ilike params.pattern then 0.6 else 0 end
           )::double precision
      from public.glossary_terms g
     cross join params
     where g.is_published
       and (g.term ilike params.pattern or g.definition ilike params.pattern)

    union all
    select 'faq', f.id, f.question, left(f.answer, 140), null, f.id::text,
           (extensions.similarity(f.question, params.q)
             + case when f.question ilike params.pattern then 0.4 else 0 end
           )::double precision
      from public.faqs f
     cross join params
     where f.is_published
       and (f.question ilike params.pattern or f.answer ilike params.pattern)

    union all
    select 'office', o.id, o.name, coalesce(o.location, initcap(o.office_type)), null, o.id::text,
           (extensions.similarity(o.name, params.q)
             + case when o.name ilike params.pattern then 0.6 else 0 end
           )::double precision
      from public.campus_offices o
     cross join params
     where o.is_published
       and (o.name ilike params.pattern or o.description ilike params.pattern
            or array_to_string(o.services, ' ') ilike params.pattern)
  )
  select r.result_type, r.result_id, r.title, r.subtitle, r.code, r.link_key, r.score::real
    from results r
   cross join params
   where char_length(params.q) >= 2
   order by r.score desc, r.title
   limit (select lim from params);
$$;

revoke all on function public.search_public(text, integer) from public;
grant execute on function public.search_public(text, integer) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Internal helper and trigger functions are not part of the public API.
-- -----------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.set_updated_at()',
    'public.workflow_active()',
    'public.content_snapshot(jsonb)',
    'public.request_actor_id()',
    'public.audit_row_change()',
    'public.prevent_audit_log_changes()',
    'public.enforce_reviewed_content()',
    'public.enforce_curriculum_version_rules()',
    'public.term_rank(integer, text)',
    'public.enforce_curriculum_assignment_rules()',
    'public.validate_subject_prerequisite()',
    'public.validate_curriculum_term_change()',
    'public.cleanup_requisites_after_removal()',
    'public.protect_verified_documents()',
    'public.handle_new_auth_user()',
    'public.handle_auth_user_email_change()',
    'public.protect_last_system_admin()'
  ]
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;
