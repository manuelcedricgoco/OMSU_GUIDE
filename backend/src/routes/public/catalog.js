import { Router } from 'express';
import { notFound } from '../../lib/errors.js';
import { allRows, pageMeta, pageRange, send, unwrap, unwrapOne } from '../../lib/http.js';
import { escapeLike, orIlike } from '../../lib/query.js';
import { validate } from '../../middleware/validate.js';
import { buildCurriculumStructure, semesterLabel, termPath, yearLabel } from '../../services/curriculum.js';
import { buildComparison } from '../../services/compare.js';
import { idParams } from '../../validators/common.js';
import {
  careerListQuery,
  codeParams,
  compareQuery,
  curriculumQuery,
  departmentCodeParams,
  programListQuery,
  subjectListQuery,
} from '../../validators/public.js';

// Columns the public may see. Staff ids and review fields are never selected.
const DEPARTMENT_BRIEF = 'department:departments!department_id(id, code, name)';
export const PROGRAM_CARD = `id, program_code, program_name, overview, duration_years, skills, is_sample, ${DEPARTMENT_BRIEF}`;
const PROGRAM_DETAIL =
  'id, department_id, program_code, program_name, overview, objectives, educational_focus, duration_years, career_overview, skills, ' +
  'admission_requirements, is_sample, published_at, updated_at, ' +
  'department:departments!department_id(id, code, name, description, contact_email, contact_number, location)';
const SUBJECT_CARD = `id, subject_code, subject_name, simplified_description, units, category, is_sample, ${DEPARTMENT_BRIEF}`;
const SUBJECT_DETAIL =
  'id, subject_code, subject_name, description, simplified_description, units, lecture_units, laboratory_units, category, ' +
  `learning_outcomes, activities, sample_projects, skills, is_sample, updated_at, ${DEPARTMENT_BRIEF}`;
export const CAREER_COLUMNS =
  'id, program_id, career_title, description, required_skills, industry, workplace_examples, is_regulated, regulation_note, display_order, is_sample';
const VERSION_COLUMNS = 'id, program_id, version_name, effective_school_year, approval_reference, notes, status, published_at, is_sample, document_id';
export const ENTRY_COLUMNS =
  'id, curriculum_version_id, subject_id, year_level, semester, subject_category, display_order, notes, ' +
  'subject:subjects!subject_id(id, subject_code, subject_name, simplified_description, units, lecture_units, laboratory_units, category, status)';

async function findDepartmentByCode(db, code) {
  return unwrapOne(
    await db.from('departments').select('id, code, name, description, contact_email, contact_number, location, is_sample').ilike('code', escapeLike(code)).maybeSingle(),
    'Department',
  );
}

async function findProgramByCode(db, code, columns = PROGRAM_DETAIL) {
  return unwrapOne(await db.from('programs').select(columns).ilike('program_code', escapeLike(code)).maybeSingle(), 'Program');
}

/** The published curricula of the given programs, newest first. */
async function publishedVersions(db, programIds) {
  if (programIds.length === 0) return [];
  return unwrap(
    await db
      .from('curriculum_versions')
      .select(VERSION_COLUMNS)
      .in('program_id', programIds)
      .eq('status', 'published')
      .order('effective_school_year', { ascending: false })
      .order('published_at', { ascending: false }),
  );
}

/**
 * Adds `path` (units per term of the current published curriculum) to each
 * program, for the term strips on the home page and program lists.
 */
export async function withProgramPaths(db, programs) {
  const versions = await publishedVersions(db, programs.map((program) => program.id));
  const current = new Map();
  for (const version of versions) if (!current.has(version.program_id)) current.set(version.program_id, version);
  const versionIds = [...current.values()].map((version) => version.id);
  const rows = versionIds.length
    ? await allRows(() =>
        db
          .from('curriculum_subjects')
          .select('curriculum_version_id, year_level, semester, subject:subjects!subject_id(units)')
          .in('curriculum_version_id', versionIds)
          .order('id'),
      )
    : [];
  return programs.map((program) => {
    const version = current.get(program.id);
    if (!version) return { ...program, path: null };
    const terms = termPath(rows.filter((row) => row.curriculum_version_id === version.id));
    return {
      ...program,
      path: {
        version_id: version.id,
        version_name: version.version_name,
        effective_school_year: version.effective_school_year,
        total_units: Math.round(terms.reduce((sum, term) => sum + term.units, 0) * 100) / 100,
        subject_count: terms.reduce((sum, term) => sum + term.subjects, 0),
        terms,
      },
    };
  });
}

export async function loadCurriculumRows(db, versionIds, { withRequisites = true } = {}) {
  if (versionIds.length === 0) return { entries: [], requisites: [] };
  const entries = unwrap(await db.from('curriculum_subjects').select(ENTRY_COLUMNS).in('curriculum_version_id', versionIds));
  if (!withRequisites || entries.length === 0) return { entries, requisites: [] };
  const requisites = unwrap(
    await db
      .from('subject_prerequisites')
      .select('id, curriculum_subject_id, prerequisite_subject_id, requisite_type')
      .in('curriculum_subject_id', entries.map((entry) => entry.id)),
  );
  return { entries, requisites };
}

export function catalogRoutes(db) {
  const router = Router();

  // ---------------------------------------------------------------- departments
  router.get('/departments', async (_req, res) => {
    const [departments, programs] = await Promise.all([
      db.from('departments').select('id, code, name, description, contact_email, contact_number, location, is_sample').order('name'),
      db.from('programs').select('id, program_code, program_name, department_id').order('program_name'),
    ]);
    const programList = unwrap(programs);
    send(
      res,
      unwrap(departments).map((department) => ({
        ...department,
        programs: programList
          .filter((program) => program.department_id === department.id)
          .map(({ department_id: _departmentId, ...program }) => program),
      })),
    );
  });

  router.get('/departments/:code', validate({ params: departmentCodeParams }), async (req, res) => {
    const department = await findDepartmentByCode(db, req.valid.params.code);
    const [programs, offices] = await Promise.all([
      db.from('programs').select(PROGRAM_CARD).eq('department_id', department.id).order('program_name'),
      db
        .from('campus_offices')
        .select('id, name, office_type, description, location, contact_email, contact_number, office_hours, services')
        .eq('department_id', department.id)
        .order('display_order')
        .order('name'),
    ]);
    send(res, { ...department, programs: unwrap(programs), offices: unwrap(offices) });
  });

  // ------------------------------------------------------------------- programs
  router.get('/programs', validate({ query: programListQuery }), async (req, res) => {
    const { q, department } = req.valid.query;
    let query = db.from('programs').select(PROGRAM_CARD).order('program_name');
    if (department) {
      const found = await findDepartmentByCode(db, department);
      query = query.eq('department_id', found.id);
    }
    if (q) query = query.or(orIlike(['program_name', 'program_code', 'overview', 'educational_focus'], q));
    send(res, await withProgramPaths(db, unwrap(await query)));
  });

  router.get('/programs/:code', validate({ params: codeParams }), async (req, res) => {
    const program = await findProgramByCode(db, req.valid.params.code);
    const [careers, versions, categories, documents, related] = await Promise.all([
      db.from('career_pathways').select(CAREER_COLUMNS).eq('program_id', program.id).order('display_order').order('career_title'),
      db
        .from('curriculum_versions')
        .select('id, version_name, effective_school_year, status, published_at, is_sample')
        .eq('program_id', program.id)
        .order('effective_school_year', { ascending: false }),
      db
        .from('program_interest_categories')
        .select('weight, category:interest_categories!category_id(id, slug, name)')
        .eq('program_id', program.id)
        .order('weight', { ascending: false }),
      db.from('academic_documents').select('id, title, document_type, mime_type, file_size').eq('program_id', program.id).order('title'),
      db
        .from('programs')
        .select('id, program_code, program_name')
        .eq('department_id', program.department_id)
        .neq('id', program.id)
        .order('program_name'),
    ]);
    send(res, {
      ...program,
      careers: unwrap(careers),
      curriculum_versions: unwrap(versions),
      interest_areas: unwrap(categories)
        .filter((row) => row.category)
        .map((row) => ({ ...row.category, weight: row.weight })),
      documents: unwrap(documents),
      related_programs: unwrap(related),
    });
  });

  router.get(
    '/programs/:code/curriculum',
    validate({ params: codeParams, query: curriculumQuery }),
    async (req, res) => {
      const program = await findProgramByCode(db, req.valid.params.code, `id, program_code, program_name, duration_years, ${DEPARTMENT_BRIEF}`);
      const versions = unwrap(
        await db
          .from('curriculum_versions')
          .select(VERSION_COLUMNS)
          .eq('program_id', program.id)
          .order('effective_school_year', { ascending: false })
          .order('published_at', { ascending: false }),
      );
      const requested = req.valid.query.version;
      const version = requested
        ? versions.find((item) => item.id === requested)
        : (versions.find((item) => item.status === 'published') ?? versions[0]);
      if (!version) throw notFound(requested ? 'Curriculum version' : 'Published curriculum');

      const { entries, requisites } = await loadCurriculumRows(db, [version.id]);
      let document = null;
      if (version.document_id) {
        document = unwrap(
          await db.from('academic_documents').select('id, title, document_type, mime_type').eq('id', version.document_id).maybeSingle(),
        );
      }
      send(res, {
        program,
        version,
        versions: versions.map(({ id, version_name: name, effective_school_year: year, status }) => ({
          id,
          version_name: name,
          effective_school_year: year,
          status,
        })),
        document,
        ...buildCurriculumStructure(entries, requisites),
      });
    },
  );

  router.get('/curricula', async (_req, res) => {
    const rows = unwrap(
      await db
        .from('curriculum_versions')
        .select('id, version_name, effective_school_year, status, published_at, is_sample, program:programs!program_id(id, program_code, program_name)')
        .order('effective_school_year', { ascending: false }),
    );
    send(res, rows.filter((row) => row.program));
  });

  // -------------------------------------------------------------------- compare
  router.get('/compare', validate({ query: compareQuery }), async (req, res) => {
    const codes = req.valid.query.programs;
    const programs = unwrap(
      await db
        .from('programs')
        .select(
          'id, program_code, program_name, overview, educational_focus, duration_years, skills, admission_requirements, ' +
            DEPARTMENT_BRIEF,
        )
        .or(codes.map((code) => `program_code.ilike."${escapeLike(code)}"`).join(',')),
    );
    const missing = codes.filter(
      (code) => !programs.some((program) => program.program_code.toLowerCase() === code.toLowerCase()),
    );
    if (missing.length) throw notFound(`Program ${missing.join(', ')}`);
    // Keep the order the visitor chose.
    programs.sort(
      (a, b) =>
        codes.findIndex((code) => code.toLowerCase() === a.program_code.toLowerCase()) -
        codes.findIndex((code) => code.toLowerCase() === b.program_code.toLowerCase()),
    );

    const programIds = programs.map((program) => program.id);
    const [versions, careers] = await Promise.all([
      publishedVersions(db, programIds),
      db.from('career_pathways').select(CAREER_COLUMNS).in('program_id', programIds).order('display_order'),
    ]);
    const current = new Map();
    for (const version of versions) if (!current.has(version.program_id)) current.set(version.program_id, version);
    const { entries } = await loadCurriculumRows(db, [...current.values()].map((version) => version.id), {
      withRequisites: false,
    });
    const curricula = new Map(
      [...current.entries()].map(([programId, version]) => [
        programId,
        { version, entries: entries.filter((entry) => entry.curriculum_version_id === version.id) },
      ]),
    );
    send(res, buildComparison(programs, curricula, unwrap(careers)));
  });

  // -------------------------------------------------------------------- careers
  router.get('/careers', validate({ query: careerListQuery }), async (req, res) => {
    const { q, program } = req.valid.query;
    let query = db
      .from('career_pathways')
      .select(`${CAREER_COLUMNS}, program:programs!program_id(id, program_code, program_name, ${DEPARTMENT_BRIEF})`)
      .order('career_title');
    if (program) {
      const found = await findProgramByCode(db, program, 'id');
      query = query.eq('program_id', found.id);
    }
    if (q) query = query.or(orIlike(['career_title', 'description', 'industry'], q));
    send(res, unwrap(await query).filter((career) => career.program));
  });

  // ------------------------------------------------------------------- subjects
  router.get('/subjects', validate({ query: subjectListQuery }), async (req, res) => {
    const { q, category, department } = req.valid.query;
    let query = db.from('subjects').select(SUBJECT_CARD, { count: 'exact' }).order('subject_code').order('subject_name');
    if (category) query = query.eq('category', category);
    if (department) {
      const found = await findDepartmentByCode(db, department);
      query = query.eq('department_id', found.id);
    }
    if (q) query = query.or(orIlike(['subject_code', 'subject_name', 'simplified_description', 'description'], q));
    const [from, to] = pageRange(req.valid.query);
    const result = await query.range(from, to);
    send(res, unwrap(result), pageMeta(req.valid.query, result.count));
  });

  router.get('/subjects/:id', validate({ params: idParams }), async (req, res) => {
    const subject = unwrapOne(await db.from('subjects').select(SUBJECT_DETAIL).eq('id', req.valid.params.id).maybeSingle(), 'Subject');

    const placements = unwrap(
      await db
        .from('curriculum_subjects')
        .select(
          'id, year_level, semester, subject_category, ' +
            'version:curriculum_versions!curriculum_version_id(id, version_name, effective_school_year, status, program:programs!program_id(id, program_code, program_name))',
        )
        .eq('subject_id', subject.id),
    ).filter((row) => row.version?.program);

    const placementIds = placements.map((row) => row.id);
    const [needs, unlocks] = placementIds.length
      ? await Promise.all([
          db
            .from('subject_prerequisites')
            .select('curriculum_subject_id, requisite_type, prerequisite:subjects!prerequisite_subject_id(id, subject_code, subject_name)')
            .in('curriculum_subject_id', placementIds),
          db
            .from('subject_prerequisites')
            .select('requisite_type, entry:curriculum_subjects!curriculum_subject_id(curriculum_version_id, subject:subjects!subject_id(id, subject_code, subject_name))')
            .eq('prerequisite_subject_id', subject.id)
            .eq('requisite_type', 'prerequisite'),
        ])
      : [{ data: [] }, { data: [] }];
    const needRows = unwrap(needs);
    const unlockRows = unwrap(unlocks);

    const curricula = placements
      .map((row) => {
        const own = needRows.filter((need) => need.curriculum_subject_id === row.id && need.prerequisite);
        return {
          curriculum_version_id: row.version.id,
          version_name: row.version.version_name,
          effective_school_year: row.version.effective_school_year,
          status: row.version.status,
          program: row.version.program,
          year_level: row.year_level,
          semester: row.semester,
          term_label: `${yearLabel(row.year_level)}, ${semesterLabel(row.semester)}`,
          category: row.subject_category,
          prerequisites: own.filter((need) => need.requisite_type === 'prerequisite').map((need) => need.prerequisite),
          corequisites: own.filter((need) => need.requisite_type === 'corequisite').map((need) => need.prerequisite),
          required_for: unlockRows
            .filter((unlock) => unlock.entry?.curriculum_version_id === row.version.id && unlock.entry.subject)
            .map((unlock) => unlock.entry.subject),
        };
      })
      .sort(
        (a, b) =>
          (a.status === 'published' ? 0 : 1) - (b.status === 'published' ? 0 : 1) ||
          a.program.program_code.localeCompare(b.program.program_code) ||
          b.effective_school_year.localeCompare(a.effective_school_year),
      );

    send(res, { ...subject, curricula });
  });

  return router;
}
