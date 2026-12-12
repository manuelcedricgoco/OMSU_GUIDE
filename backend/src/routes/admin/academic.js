import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { unwrap } from '../../lib/http.js';
import { orIlike } from '../../lib/query.js';
import { isRep } from '../../middleware/auth.js';
import { REVIEWABLE } from '../../services/reviewable.js';
import {
  careerCreate,
  careerUpdate,
  programCreate,
  programUpdate,
  subjectCreate,
  subjectUpdate,
} from '../../validators/academic.js';
import { SUBJECT_CATEGORIES, booleanQuery, pagination, searchTerm, uuid } from '../../validators/common.js';
import { NO_ROWS, allOf, loadOne } from './helpers.js';
import { reviewableRouter } from './reviewable.js';

export function programRoutes() {
  return reviewableRouter({
    config: REVIEWABLE.program,
    createSchema: programCreate,
    updateSchema: programUpdate,
    listQuery: z.object({
      q: searchTerm.optional(),
      status: z.enum(['draft', 'active', 'archived']).optional(),
      department_id: uuid.optional(),
    }),
    applyListFilters(query, filters, staff) {
      if (isRep(staff)) query = query.eq('department_id', staff.department_id);
      else if (filters.department_id) query = query.eq('department_id', filters.department_id);
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.q) query = query.or(orIlike(['program_name', 'program_code'], filters.q));
      return query;
    },
    order: [['program_name', { ascending: true }]],
    createDepartment: async (_req, body) => body.department_id,
    async detail(req, program) {
      const [careers, versions, categories] = await Promise.all([
        req.db
          .from('career_pathways')
          .select('id, career_title, industry, status, display_order, is_sample')
          .eq('program_id', program.id)
          .order('display_order')
          .order('career_title'),
        req.db
          .from('curriculum_versions')
          .select('id, version_name, effective_school_year, status, submitted_at, published_at, archived_at, is_sample')
          .eq('program_id', program.id)
          .order('effective_school_year', { ascending: false }),
        req.db
          .from('program_interest_categories')
          .select('weight, category:interest_categories!category_id(id, slug, name)')
          .eq('program_id', program.id),
      ]);
      return {
        careers: unwrap(careers),
        curriculum_versions: unwrap(versions),
        interest_areas: unwrap(categories)
          .filter((row) => row.category)
          .map((row) => ({ ...row.category, weight: row.weight })),
      };
    },
    archivable: true,
  });
}

export function subjectRoutes() {
  return reviewableRouter({
    config: REVIEWABLE.subject,
    createSchema: subjectCreate,
    updateSchema: subjectUpdate,
    listQuery: pagination.extend({
      q: searchTerm.optional(),
      status: z.enum(['draft', 'published']).optional(),
      category: z.enum(SUBJECT_CATEGORIES).optional(),
      department_id: uuid.optional(),
      shared: booleanQuery.optional(),
      page_size: z.coerce.number().int().min(1).max(100).default(50),
    }),
    applyListFilters(query, filters, staff) {
      if (filters.department_id) query = query.eq('department_id', filters.department_id);
      if (filters.shared) query = query.is('department_id', null);
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.category) query = query.eq('category', filters.category);
      // Representatives see their department's subjects, shared subjects and
      // everything already published.
      return allOf(query, [
        isRep(staff) ? `department_id.eq.${staff.department_id},department_id.is.null,status.eq.published` : null,
        filters.q ? orIlike(['subject_code', 'subject_name'], filters.q) : null,
      ]);
    },
    paginate: true,
    order: [
      ['subject_code', { ascending: true }],
      ['subject_name', { ascending: true }],
    ],
    canRepRead: (_staff, subject) => subject.status === 'published' || subject.department_id === null,
    async createDepartment(req, body) {
      // Representatives create subjects for their own department by default.
      if (isRep(req.staff) && body.department_id === null) body.department_id = req.staff.department_id;
      return body.department_id;
    },
    async detail(req, subject) {
      const placements = unwrap(
        await req.db
          .from('curriculum_subjects')
          .select(
            'id, year_level, semester, subject_category, ' +
              'version:curriculum_versions!curriculum_version_id(id, version_name, effective_school_year, status, program:programs!program_id(id, program_code, program_name))',
          )
          .eq('subject_id', subject.id),
      );
      return { curricula: placements.filter((row) => row.version) };
    },
  });
}

export function careerRoutes() {
  return reviewableRouter({
    config: REVIEWABLE.career_pathway,
    createSchema: careerCreate,
    updateSchema: careerUpdate,
    listQuery: z.object({
      q: searchTerm.optional(),
      program_id: uuid.optional(),
      status: z.enum(['draft', 'published', 'archived']).optional(),
    }),
    async listScope(req) {
      if (!isRep(req.staff)) return null;
      const programs = unwrap(await req.db.from('programs').select('id').eq('department_id', req.staff.department_id));
      return programs.map((program) => program.id);
    },
    applyListFilters(query, filters, _staff, programIds) {
      if (programIds) query = query.in('program_id', programIds.length ? programIds : [NO_ROWS]);
      if (filters.program_id) query = query.eq('program_id', filters.program_id);
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.q) query = query.or(orIlike(['career_title', 'industry'], filters.q));
      return query;
    },
    order: [
      ['display_order', { ascending: true }],
      ['career_title', { ascending: true }],
    ],
    async createDepartment(req, body) {
      const program = await loadOne(req.db, 'programs', 'id, department_id', body.program_id, 'Program');
      return program.department_id;
    },
    async checkChanges(_req, career, changes) {
      const merged = { ...career, ...changes };
      if (merged.is_regulated && !merged.regulation_note) {
        throw new AppError(422, 'INVALID', 'Explain the license or exam requirement for a regulated career.');
      }
    },
    archivable: true,
  });
}
