import { Router } from 'express';
import { z } from 'zod';
import { badRequest, forbidden, locked, notFound } from '../../lib/errors.js';
import { allRows, send, unwrap } from '../../lib/http.js';
import { assertDepartmentAccess, isContentAdmin, isRep } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { buildCurriculumStructure, curriculumWarnings } from '../../services/curriculum.js';
import { REVIEWABLE } from '../../services/reviewable.js';
import {
  curriculumClone,
  curriculumCreate,
  curriculumEntryCreate,
  curriculumEntryUpdate,
  curriculumUpdate,
  entryParams,
  requisiteCreate,
  requisiteParams,
  submitBody,
} from '../../validators/academic.js';
import { idParams, uuid } from '../../validators/common.js';
import { ENTRY_COLUMNS, loadCurriculumRows } from '../public/catalog.js';
import { NO_ROWS, attachOpenReviews, contentAdminOnly, definedOnly, editorsOnly, loadOne, reviewState, rpc } from './helpers.js';

const config = REVIEWABLE.curriculum_version;
const VERSION_SELECT = `${config.select}, document:academic_documents!document_id(id, title, verification_status, is_public)`;
const EDITABLE_STATUSES = ['draft', 'rejected'];
const STATUSES = ['draft', 'submitted', 'under_review', 'approved', 'published', 'rejected', 'archived'];
const REQUISITE_COLUMNS = 'id, curriculum_subject_id, prerequisite_subject_id, requisite_type';

const roundUnits = (value) => Math.round(value * 100) / 100;

async function loadVersion(req, id = req.valid.params.id) {
  return loadOne(req.db, 'curriculum_versions', VERSION_SELECT, id, 'Curriculum version');
}

/** Loads a version the staff member may change and that is still a draft (or was returned for correction). */
async function loadEditableVersion(req) {
  const version = await loadVersion(req);
  assertDepartmentAccess(req.staff, config.departmentId(version));
  if (!EDITABLE_STATUSES.includes(version.status)) {
    throw locked('This curriculum version is locked. Create a new version to make changes.');
  }
  return version;
}

export function curriculumRoutes() {
  const router = Router();

  router.get(
    '/',
    validate({ query: z.object({ program_id: uuid.optional(), status: z.enum(STATUSES).optional() }) }),
    async (req, res) => {
      const filters = req.valid.query;
      const programIds = isRep(req.staff)
        ? unwrap(await req.db.from('programs').select('id').eq('department_id', req.staff.department_id)).map((row) => row.id)
        : null;

      let query = req.db
        .from('curriculum_versions')
        .select(
          'id, program_id, version_name, effective_school_year, status, review_notes, submitted_at, approved_at, published_at, archived_at, is_sample, updated_at, ' +
            'program:programs!program_id(id, program_code, program_name, department_id)',
        )
        .order('updated_at', { ascending: false });
      if (programIds) query = query.in('program_id', programIds.length ? programIds : [NO_ROWS]);
      if (filters.program_id) query = query.eq('program_id', filters.program_id);
      if (filters.status) query = query.eq('status', filters.status);
      const versions = unwrap(await query);

      const totals = new Map();
      if (versions.length) {
        const rows = await allRows(() =>
          req.db
            .from('curriculum_subjects')
            .select('curriculum_version_id, subject:subjects!subject_id(units)')
            .in('curriculum_version_id', versions.map((version) => version.id))
            .order('id'),
        );
        for (const row of rows) {
          const total = totals.get(row.curriculum_version_id) ?? { subject_count: 0, total_units: 0 };
          total.subject_count += 1;
          total.total_units = roundUnits(total.total_units + (Number(row.subject?.units) || 0));
          totals.set(row.curriculum_version_id, total);
        }
      }
      const withReviews = await attachOpenReviews(req.db, config.entityType, versions);
      send(
        res,
        withReviews.map((version) => ({ ...version, ...(totals.get(version.id) ?? { subject_count: 0, total_units: 0 }) })),
      );
    },
  );

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const version = await loadVersion(req);
    assertDepartmentAccess(req.staff, config.departmentId(version));
    const { entries, requisites } = await loadCurriculumRows(req.db, [version.id]);
    const structure = buildCurriculumStructure(entries, requisites);
    const review = await reviewState(req.db, config.entityType, version.id);
    send(res, {
      ...version,
      ...review,
      ...structure,
      warnings: curriculumWarnings(structure),
      editable: EDITABLE_STATUSES.includes(version.status),
    });
  });

  router.post('/', editorsOnly, validate({ body: curriculumCreate }), async (req, res) => {
    const program = await loadOne(req.db, 'programs', 'id, department_id', req.valid.body.program_id, 'Program');
    assertDepartmentAccess(req.staff, program.department_id);
    const created = unwrap(
      await req.db
        .from('curriculum_versions')
        .insert({ ...req.valid.body, status: 'draft', created_by: req.staff.id, updated_by: req.staff.id })
        .select(VERSION_SELECT)
        .single(),
    );
    send(res, created, undefined, 201);
  });

  router.patch('/:id', editorsOnly, validate({ params: idParams, body: curriculumUpdate }), async (req, res) => {
    const changes = definedOnly(req.valid.body);
    if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
    const version = await loadVersion(req);
    assertDepartmentAccess(req.staff, config.departmentId(version));
    // Everything is locked once the version leaves draft (the database enforces
    // this too), except that a content administrator can still link the
    // official document.
    const onlyDocument = Object.keys(changes).every((field) => field === 'document_id');
    if (!EDITABLE_STATUSES.includes(version.status) && !(onlyDocument && isContentAdmin(req.staff))) {
      throw locked(
        onlyDocument
          ? 'Only a content administrator can change the official document now.'
          : 'This curriculum version is locked. Create a new version to make changes.',
      );
    }
    if (changes.document_id) {
      const document = await loadOne(req.db, 'academic_documents', 'id, program_id, verification_status', changes.document_id, 'Document');
      if (document.verification_status !== 'verified' || document.program_id !== version.program_id) {
        throw badRequest('Choose a verified document of this program.');
      }
    }
    const updated = unwrap(
      await req.db
        .from('curriculum_versions')
        .update({ ...changes, updated_by: req.staff.id })
        .eq('id', version.id)
        .select(VERSION_SELECT)
        .single(),
    );
    send(res, updated);
  });

  router.delete('/:id', editorsOnly, validate({ params: idParams }), async (req, res) => {
    const version = await loadVersion(req);
    assertDepartmentAccess(req.staff, config.departmentId(version));
    unwrap(await req.db.from('curriculum_versions').delete().eq('id', version.id));
    res.status(204).end();
  });

  router.post('/:id/clone', editorsOnly, validate({ params: idParams, body: curriculumClone }), async (req, res) => {
    const source = await loadVersion(req);
    assertDepartmentAccess(req.staff, config.departmentId(source));
    const created = await rpc(req.db, 'clone_curriculum_version', {
      p_source_id: source.id,
      p_version_name: req.valid.body.version_name,
      p_effective_school_year: req.valid.body.effective_school_year,
      p_actor: req.staff.id,
    });
    send(res, created, { message: `Copied ${source.version_name} into a new draft.` }, 201);
  });

  // --------------------------------------------------------- subjects in a term
  router.post('/:id/entries', editorsOnly, validate({ params: idParams, body: curriculumEntryCreate }), async (req, res) => {
    const version = await loadEditableVersion(req);
    const body = req.valid.body;
    const subject = await loadOne(req.db, 'subjects', 'id, category, status, department_id', body.subject_id, 'Subject');
    if (
      isRep(req.staff) &&
      subject.status !== 'published' &&
      subject.department_id !== null &&
      subject.department_id !== req.staff.department_id
    ) {
      throw forbidden('This subject is a draft of another department.');
    }

    let displayOrder = body.display_order;
    if (displayOrder === undefined) {
      const last = unwrap(
        await req.db
          .from('curriculum_subjects')
          .select('display_order')
          .eq('curriculum_version_id', version.id)
          .eq('year_level', body.year_level)
          .eq('semester', body.semester)
          .order('display_order', { ascending: false })
          .limit(1),
      );
      displayOrder = (last[0]?.display_order ?? 0) + 1;
    }

    const created = unwrap(
      await req.db
        .from('curriculum_subjects')
        .insert({
          curriculum_version_id: version.id,
          subject_id: subject.id,
          year_level: body.year_level,
          semester: body.semester,
          subject_category: body.subject_category ?? subject.category,
          display_order: displayOrder,
          notes: body.notes ?? null,
          created_by: req.staff.id,
          updated_by: req.staff.id,
        })
        .select(ENTRY_COLUMNS)
        .single(),
    );
    send(res, created, undefined, 201);
  });

  router.patch(
    '/:id/entries/:entryId',
    editorsOnly,
    validate({ params: entryParams, body: curriculumEntryUpdate }),
    async (req, res) => {
      const changes = definedOnly(req.valid.body);
      if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
      const version = await loadEditableVersion(req);
      const updated = unwrap(
        await req.db
          .from('curriculum_subjects')
          .update({ ...changes, updated_by: req.staff.id })
          .eq('id', req.valid.params.entryId)
          .eq('curriculum_version_id', version.id)
          .select(ENTRY_COLUMNS)
          .maybeSingle(),
      );
      if (!updated) throw notFound('Subject in this curriculum');
      send(res, updated);
    },
  );

  router.delete('/:id/entries/:entryId', editorsOnly, validate({ params: entryParams }), async (req, res) => {
    const version = await loadEditableVersion(req);
    const removed = unwrap(
      await req.db
        .from('curriculum_subjects')
        .delete()
        .eq('id', req.valid.params.entryId)
        .eq('curriculum_version_id', version.id)
        .select('id'),
    );
    if (removed.length === 0) throw notFound('Subject in this curriculum');
    res.status(204).end();
  });

  // ---------------------------------------------------- prerequisites and co-requisites
  router.post(
    '/:id/entries/:entryId/requisites',
    editorsOnly,
    validate({ params: entryParams, body: requisiteCreate }),
    async (req, res) => {
      const version = await loadEditableVersion(req);
      const entry = unwrap(
        await req.db
          .from('curriculum_subjects')
          .select('id, subject_id')
          .eq('id', req.valid.params.entryId)
          .eq('curriculum_version_id', version.id)
          .maybeSingle(),
      );
      if (!entry) throw notFound('Subject in this curriculum');
      if (entry.subject_id === req.valid.body.prerequisite_subject_id) {
        throw badRequest('A subject cannot be its own prerequisite.');
      }
      // The database checks that the requisite is in the same curriculum and
      // comes earlier (prerequisite) or in the same term (co-requisite).
      const created = unwrap(
        await req.db
          .from('subject_prerequisites')
          .insert({
            curriculum_subject_id: entry.id,
            prerequisite_subject_id: req.valid.body.prerequisite_subject_id,
            requisite_type: req.valid.body.requisite_type,
            created_by: req.staff.id,
          })
          .select(REQUISITE_COLUMNS)
          .single(),
      );
      send(res, created, undefined, 201);
    },
  );

  router.delete('/:id/requisites/:requisiteId', editorsOnly, validate({ params: requisiteParams }), async (req, res) => {
    const version = await loadEditableVersion(req);
    const requisite = unwrap(
      await req.db
        .from('subject_prerequisites')
        .select('id, entry:curriculum_subjects!curriculum_subject_id(curriculum_version_id)')
        .eq('id', req.valid.params.requisiteId)
        .maybeSingle(),
    );
    if (!requisite || requisite.entry?.curriculum_version_id !== version.id) throw notFound('Requisite');
    unwrap(await req.db.from('subject_prerequisites').delete().eq('id', requisite.id));
    res.status(204).end();
  });

  // ------------------------------------------------------------------ workflow
  router.post('/:id/submit', editorsOnly, validate({ params: idParams, body: submitBody }), async (req, res) => {
    const version = await loadVersion(req);
    assertDepartmentAccess(req.staff, config.departmentId(version));
    const request = await rpc(req.db, 'wf_submit', {
      p_entity_type: config.entityType,
      p_entity_id: version.id,
      p_actor: req.staff.id,
      p_summary: req.valid.body.summary ?? null,
    });
    send(res, request, { message: 'Submitted for review.' });
  });

  for (const action of ['archive', 'restore']) {
    router.post(`/:id/${action}`, contentAdminOnly, validate({ params: idParams }), async (req, res) => {
      const version = await loadVersion(req);
      await rpc(req.db, `wf_${action}`, { p_entity_type: config.entityType, p_entity_id: version.id, p_actor: req.staff.id });
      send(res, await loadVersion(req), { message: action === 'archive' ? 'Archived.' : 'Restored.' });
    });
  }

  return router;
}
