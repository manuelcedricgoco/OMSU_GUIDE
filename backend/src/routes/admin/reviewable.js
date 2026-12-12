import { Router } from 'express';
import { badRequest, forbidden } from '../../lib/errors.js';
import { pageMeta, pageRange, send, unwrap } from '../../lib/http.js';
import { assertDepartmentAccess, isRep } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { saveEdits } from '../../services/changeRequests.js';
import { submitBody } from '../../validators/academic.js';
import { idParams } from '../../validators/common.js';
import { attachOpenReviews, contentAdminOnly, definedOnly, editorsOnly, loadOne, reviewState, rpc } from './helpers.js';

/**
 * CRUD and workflow routes shared by programs, subjects and career pathways.
 *
 * @param options.config REVIEWABLE entry (table, select, labels, departments)
 * @param options.listQuery zod schema for list filters
 * @param options.listScope async (req) → value passed to applyListFilters
 * @param options.applyListFilters (query, filters, staff, scope) → query
 * @param options.paginate list in pages (subjects) instead of all at once
 * @param options.order [column, { ascending }][] for lists
 * @param options.createDepartment async (req, body) → department id of a new record
 * @param options.checkChanges async (req, record, changes) → throws when not allowed
 * @param options.detail async (req, record) → extra fields for the detail view
 * @param options.canRepRead (staff, record) → extra read access for representatives
 * @param options.archivable archive/restore routes (programs, careers)
 */
export function reviewableRouter(options) {
  const { config } = options;
  const router = Router();

  const load = (req) => loadOne(req.db, config.table, config.select, req.valid.params.id, config.what);

  function assertCanRead(staff, record) {
    if (!isRep(staff)) return;
    if (config.departmentId(record) === staff.department_id) return;
    if (options.canRepRead?.(staff, record)) return;
    throw forbidden('You can only view records that belong to your department.');
  }

  router.get('/', validate({ query: options.listQuery }), async (req, res) => {
    const filters = req.valid.query;
    // Look-ups needed by the filters (for example a department's programs)
    // happen first: a query builder must not be awaited until it is complete.
    const scope = options.listScope ? await options.listScope(req) : null;
    let query = req.db.from(config.table).select(config.select, options.paginate ? { count: 'exact' } : undefined);
    query = options.applyListFilters(query, filters, req.staff, scope);
    for (const [column, order] of options.order) query = query.order(column, order);
    if (options.paginate) {
      const [from, to] = pageRange(filters);
      const result = await query.range(from, to);
      const rows = await attachOpenReviews(req.db, config.entityType, unwrap(result));
      return send(res, rows, pageMeta(filters, result.count));
    }
    send(res, await attachOpenReviews(req.db, config.entityType, unwrap(await query)));
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const record = await load(req);
    assertCanRead(req.staff, record);
    const review = await reviewState(req.db, config.entityType, record.id);
    const extra = options.detail ? await options.detail(req, record) : {};
    send(res, { ...record, ...review, ...extra });
  });

  router.post('/', editorsOnly, validate({ body: options.createSchema }), async (req, res) => {
    const body = req.valid.body;
    assertDepartmentAccess(req.staff, await options.createDepartment(req, body));
    const created = unwrap(
      await req.db
        .from(config.table)
        .insert({ ...body, status: 'draft', created_by: req.staff.id, updated_by: req.staff.id })
        .select(config.select)
        .single(),
    );
    send(res, created, undefined, 201);
  });

  router.patch('/:id', editorsOnly, validate({ params: idParams, body: options.updateSchema }), async (req, res) => {
    const { change_summary: summary, ...fields } = req.valid.body;
    const changes = definedOnly(fields);
    if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
    const record = await load(req);
    assertDepartmentAccess(req.staff, config.departmentId(record));
    if (Object.hasOwn(changes, 'department_id')) assertDepartmentAccess(req.staff, changes.department_id);
    await options.checkChanges?.(req, record, changes);

    const result = await saveEdits({ db: req.db, staff: req.staff, config, record, changes, summary });
    const message = {
      saved: 'Draft saved.',
      change_request: 'Your changes were saved as a change request. Submit it for review to publish them.',
      discarded: 'The values match the published record, so the pending change request was discarded.',
    }[result.mode];
    send(res, result.mode === 'saved' ? result.record : { ...result.record, pending_changes: result.request }, {
      mode: result.mode,
      message,
    });
  });

  router.delete('/:id', editorsOnly, validate({ params: idParams }), async (req, res) => {
    const record = await load(req);
    assertDepartmentAccess(req.staff, config.departmentId(record));
    unwrap(await req.db.from(config.table).delete().eq('id', record.id));
    res.status(204).end();
  });

  router.post('/:id/submit', editorsOnly, validate({ params: idParams, body: submitBody }), async (req, res) => {
    const record = await load(req);
    assertDepartmentAccess(req.staff, config.departmentId(record));
    const request = await rpc(req.db, 'wf_submit', {
      p_entity_type: config.entityType,
      p_entity_id: record.id,
      p_actor: req.staff.id,
      p_summary: req.valid.body.summary ?? null,
    });
    send(res, request, { message: 'Submitted for review.' });
  });

  if (options.archivable) {
    for (const action of ['archive', 'restore']) {
      router.post(`/:id/${action}`, contentAdminOnly, validate({ params: idParams }), async (req, res) => {
        const record = await load(req);
        await rpc(req.db, `wf_${action}`, { p_entity_type: config.entityType, p_entity_id: record.id, p_actor: req.staff.id });
        send(res, await load(req), { message: action === 'archive' ? 'Archived.' : 'Restored.' });
      });
    }
  }

  return router;
}
