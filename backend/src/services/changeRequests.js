import { badRequest, conflict, locked } from '../lib/errors.js';
import { unwrap } from '../lib/http.js';
import { OPEN_REVIEW_STATUSES } from '../lib/query.js';
import { fieldLabel } from './reviewable.js';

const sameValue = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The fields in `changes` whose values differ from the record. */
export function diffChanges(record, changes, fields) {
  const diff = {};
  for (const field of fields) {
    if (!Object.hasOwn(changes, field)) continue;
    if (!sameValue(changes[field], record[field])) diff[field] = changes[field];
  }
  return diff;
}

/**
 * Rows for the review screen: what the record looked like when the change was
 * proposed, what it looks like now, and what is proposed.
 */
export function describeChanges(request, current) {
  const proposed = request.proposed_changes ?? {};
  const base = request.base_values ?? {};
  return Object.keys(proposed).map((field) => ({
    field,
    label: fieldLabel(field),
    before: base[field] ?? null,
    current: current ? (current[field] ?? null) : null,
    proposed: proposed[field] ?? null,
    changed_since_proposal: current ? !sameValue(base[field], current[field]) : false,
  }));
}

/**
 * Saves edits to a program, subject or career pathway (FR: published content
 * is never edited in place).
 *  - Drafts are updated directly; the database still refuses edits while a
 *    draft is in review.
 *  - Published records collect the edits in a draft change request that the
 *    editor submits for review. Saving again updates the same request.
 */
export async function saveEdits({ db, staff, config, record, changes, summary }) {
  if (record.status === 'draft') {
    const result = await db
      .from(config.table)
      .update({ ...changes, updated_by: staff.id })
      .eq('id', record.id)
      .select(config.select)
      .single();
    return { mode: 'saved', record: unwrap(result), request: null };
  }

  if (!config.liveStatuses.includes(record.status)) {
    throw conflict('This record is archived. Restore it before making changes.');
  }

  const open = unwrap(
    await db
      .from('review_requests')
      .select('*')
      .eq('entity_type', config.entityType)
      .eq('entity_id', record.id)
      .in('status', OPEN_REVIEW_STATUSES)
      .maybeSingle(),
  );
  if (open && open.status !== 'draft') {
    throw locked(
      'This record has changes waiting for review. Wait for the review to finish, or withdraw the submission to make more changes.',
    );
  }

  const proposal = diffChanges(record, { ...(open?.proposed_changes ?? {}), ...changes }, config.changeFields);
  if (Object.keys(proposal).length === 0) {
    if (open) {
      unwrap(await db.rpc('wf_withdraw', { p_request_id: open.id, p_actor: staff.id }));
      return { mode: 'discarded', record, request: null };
    }
    throw badRequest('Nothing changed: the values match the published record.');
  }

  const values = {
    proposed_changes: proposal,
    base_values: Object.fromEntries(Object.keys(proposal).map((field) => [field, record[field] ?? null])),
    entity_label: config.label(record),
    department_id: config.departmentId(record),
    summary: summary ?? open?.summary ?? null,
    updated_by: staff.id,
  };

  const result = open
    ? await db.from('review_requests').update(values).eq('id', open.id).eq('status', 'draft').select('*').single()
    : await db
        .from('review_requests')
        .insert({
          ...values,
          entity_type: config.entityType,
          entity_id: record.id,
          change_type: 'update',
          status: 'draft',
          created_by: staff.id,
        })
        .select('*')
        .single();

  return { mode: 'change_request', record, request: unwrap(result) };
}
