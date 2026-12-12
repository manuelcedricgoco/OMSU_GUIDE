import { Router } from 'express';
import { z } from 'zod';
import { conflict } from '../../lib/errors.js';
import { pageMeta, pageRange, send, unwrap, unwrapOne } from '../../lib/http.js';
import { staffNames } from '../../lib/query.js';
import { assertDepartmentAccess, isRep } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { describeChanges, saveEdits } from '../../services/changeRequests.js';
import { buildCurriculumStructure, compareVersions, curriculumWarnings } from '../../services/curriculum.js';
import { REVIEWABLE } from '../../services/reviewable.js';
import { approveBody, publishBody, rejectBody } from '../../validators/academic.js';
import { REVIEW_ENTITY_TYPES, REVIEW_STATUSES, booleanQuery, idParams, pagination } from '../../validators/common.js';
import { loadCurriculumRows } from '../public/catalog.js';
import { contentAdminOnly, editorsOnly, loadOne, rpc } from './helpers.js';

const LIST_COLUMNS =
  'id, entity_type, entity_id, change_type, entity_label, summary, status, department_id, submitted_by, submitted_at, ' +
  'reviewer_id, review_started_at, decided_by, decided_at, review_notes, published_at, created_by, updated_at, is_sample, ' +
  'department:departments!department_id(id, code, name)';

const STATUS_WORDS = {
  draft: 'Saved as a draft',
  submitted: 'Submitted for review',
  under_review: 'Review started',
  approved: 'Approved',
  rejected: 'Returned for correction',
  published: 'Published',
  withdrawn: 'Withdrawn',
};

const listQuery = pagination.extend({
  status: z
    .string()
    .optional()
    .transform((value) => (value ? value.split(',').map((item) => item.trim()).filter(Boolean) : undefined))
    .pipe(z.array(z.enum(REVIEW_STATUSES)).optional()),
  entity_type: z.enum(REVIEW_ENTITY_TYPES).optional(),
  mine: booleanQuery.optional(),
});

function withNames(row, names) {
  return {
    ...row,
    created_by_name: names.get(row.created_by) ?? null,
    submitted_by_name: names.get(row.submitted_by) ?? null,
    reviewer_name: names.get(row.reviewer_id) ?? null,
    decided_by_name: names.get(row.decided_by) ?? null,
  };
}

const actorIds = (row) => [row.created_by, row.submitted_by, row.reviewer_id, row.decided_by, row.published_by];

async function loadRequest(req) {
  const request = unwrapOne(
    await req.db
      .from('review_requests')
      .select('*, department:departments!department_id(id, code, name)')
      .eq('id', req.valid.params.id)
      .maybeSingle(),
    'Review request',
  );
  if (isRep(req.staff)) assertDepartmentAccess(req.staff, request.department_id);
  return request;
}

async function curriculumDetails(db, version) {
  const { entries, requisites } = await loadCurriculumRows(db, [version.id]);
  const structure = buildCurriculumStructure(entries, requisites);
  const [published] = unwrap(
    await db
      .from('curriculum_versions')
      .select('id, version_name, effective_school_year')
      .eq('program_id', version.program_id)
      .eq('status', 'published')
      .neq('id', version.id)
      .order('effective_school_year', { ascending: false })
      .limit(1),
  );
  let comparison = null;
  if (published) {
    const previous = await loadCurriculumRows(db, [published.id], { withRequisites: false });
    const previousUnits = previous.entries.reduce((sum, entry) => sum + (Number(entry.subject?.units) || 0), 0);
    comparison = {
      against: published,
      previous_total_units: Math.round(previousUnits * 100) / 100,
      ...compareVersions(previous.entries, entries),
    };
  }
  return { ...structure, warnings: curriculumWarnings(structure), comparison };
}

export function reviewRoutes() {
  const router = Router();

  router.get('/', validate({ query: listQuery }), async (req, res) => {
    const filters = req.valid.query;
    let query = req.db.from('review_requests').select(LIST_COLUMNS, { count: 'exact' }).order('updated_at', { ascending: false });
    if (isRep(req.staff)) query = query.eq('department_id', req.staff.department_id);
    if (filters.status?.length) query = query.in('status', filters.status);
    if (filters.entity_type) query = query.eq('entity_type', filters.entity_type);
    if (filters.mine) query = query.or(`created_by.eq.${req.staff.id},submitted_by.eq.${req.staff.id}`);
    const [from, to] = pageRange(filters);
    const result = await query.range(from, to);
    const rows = unwrap(result);
    const names = await staffNames(req.db, rows.flatMap(actorIds));
    send(res, rows.map((row) => withNames(row, names)), pageMeta(filters, result.count));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const request = await loadRequest(req);
    const config = REVIEWABLE[request.entity_type];
    const entity = unwrap(await req.db.from(config.table).select(config.select).eq('id', request.entity_id).maybeSingle());

    const history = unwrap(
      await req.db
        .from('audit_logs')
        .select('id, action, user_id, created_at, new_values')
        .eq('entity_type', 'review_requests')
        .eq('entity_id', request.id)
        .order('created_at'),
    );
    const names = await staffNames(req.db, [...actorIds(request), ...history.map((item) => item.user_id)]);

    send(res, {
      ...withNames(request, names),
      published_by_name: names.get(request.published_by) ?? null,
      entity,
      entity_missing: !entity,
      changes: request.change_type === 'update' ? describeChanges(request, entity) : null,
      curriculum: request.entity_type === 'curriculum_version' && entity ? await curriculumDetails(req.db, entity) : null,
      history: history
        .map((item) => {
          const status = item.action.startsWith('status:') ? item.action.slice('status:'.length) : item.action === 'create' ? item.new_values?.status : null;
          if (!status) return null;
          return {
            id: item.id,
            status,
            label: STATUS_WORDS[status] ?? status,
            at: item.created_at,
            by: names.get(item.user_id) ?? null,
            notes: ['approved', 'rejected'].includes(status) ? (item.new_values?.review_notes ?? null) : null,
          };
        })
        .filter(Boolean),
    });
  });

  router.post('/:id/start', contentAdminOnly, validate({ params: idParams }), async (req, res) => {
    await loadRequest(req);
    send(res, await rpc(req.db, 'wf_start_review', { p_request_id: req.valid.params.id, p_actor: req.staff.id }), {
      message: 'Review started.',
    });
  });

  router.post('/:id/approve', contentAdminOnly, validate({ params: idParams, body: approveBody }), async (req, res) => {
    await loadRequest(req);
    const result = await rpc(req.db, 'wf_approve', {
      p_request_id: req.valid.params.id,
      p_actor: req.staff.id,
      p_notes: req.valid.body.notes ?? null,
    });
    send(res, result, { message: 'Approved. Publish it when it should appear on the public site.' });
  });

  router.post('/:id/reject', contentAdminOnly, validate({ params: idParams, body: rejectBody }), async (req, res) => {
    await loadRequest(req);
    const result = await rpc(req.db, 'wf_reject', {
      p_request_id: req.valid.params.id,
      p_actor: req.staff.id,
      p_notes: req.valid.body.notes,
    });
    send(res, result, { message: 'Returned to the submitter for correction.' });
  });

  router.post('/:id/publish', contentAdminOnly, validate({ params: idParams, body: publishBody }), async (req, res) => {
    await loadRequest(req);
    const result = await rpc(req.db, 'wf_publish', {
      p_request_id: req.valid.params.id,
      p_actor: req.staff.id,
      p_archive_previous: req.valid.body.archive_previous,
    });
    send(res, result, { message: 'Published. It is now visible on the public site.' });
  });

  router.post('/:id/withdraw', editorsOnly, validate({ params: idParams }), async (req, res) => {
    await loadRequest(req);
    send(res, await rpc(req.db, 'wf_withdraw', { p_request_id: req.valid.params.id, p_actor: req.staff.id }), {
      message: 'Withdrawn.',
    });
  });

  // A rejected change request is closed; this starts a new draft from its
  // proposal so the editor can correct it and submit again.
  router.post('/:id/revise', editorsOnly, validate({ params: idParams }), async (req, res) => {
    const request = await loadRequest(req);
    if (request.status !== 'rejected' || request.change_type !== 'update') {
      throw conflict('Only change requests that were returned for correction can be revised this way.');
    }
    const config = REVIEWABLE[request.entity_type];
    const record = await loadOne(req.db, config.table, config.select, request.entity_id, config.what);
    assertDepartmentAccess(req.staff, config.departmentId(record));
    const result = await saveEdits({
      db: req.db,
      staff: req.staff,
      config,
      record,
      changes: request.proposed_changes ?? {},
      summary: request.summary,
    });
    send(res, result.request, {
      mode: result.mode,
      message: 'A new draft was created from the returned change request. Correct it and submit it again.',
    });
  });

  return router;
}
