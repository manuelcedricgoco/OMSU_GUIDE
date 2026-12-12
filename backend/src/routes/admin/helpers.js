import { unwrap, unwrapOne } from '../../lib/http.js';
import { OPEN_REVIEW_STATUSES, staffNames } from '../../lib/query.js';
import { ROLES, allow } from '../../middleware/auth.js';

export const editorsOnly = allow(ROLES.DEPARTMENT_REP, ROLES.CONTENT_ADMIN);
export const contentAdminOnly = allow(ROLES.CONTENT_ADMIN);
export const systemAdminOnly = allow(ROLES.SYSTEM_ADMIN);

/** Calls a database workflow function and returns its result. */
export async function rpc(db, name, params) {
  return unwrap(await db.rpc(name, params));
}

export async function loadOne(db, table, select, id, what) {
  return unwrapOne(await db.from(table).select(select).eq('id', id).maybeSingle(), what);
}

/** Adds the open review request (draft, submitted, under review, approved) of each row. */
export async function attachOpenReviews(db, entityType, rows) {
  if (rows.length === 0) return rows;
  const requests = unwrap(
    await db
      .from('review_requests')
      .select('id, entity_id, status, change_type, updated_at')
      .eq('entity_type', entityType)
      .in('status', OPEN_REVIEW_STATUSES)
      .in('entity_id', rows.map((row) => row.id)),
  );
  const byEntity = new Map(requests.map((request) => [request.entity_id, request]));
  return rows.map((row) => ({ ...row, open_review: byEntity.get(row.id) ?? null }));
}

/**
 * A record's open submission, and the reviewer's reason when its latest one
 * was returned. Editors see both next to the form they fix.
 */
export async function reviewState(db, entityType, entityId) {
  const requests = unwrap(
    await db
      .from('review_requests')
      .select('id, status, change_type, summary, proposed_changes, submitted_by, submitted_at, decided_by, decided_at, review_notes, updated_at')
      .eq('entity_type', entityType)
      .eq('entity_id', entityId)
      .order('updated_at', { ascending: false })
      .limit(10),
  );
  const open = requests.find((request) => OPEN_REVIEW_STATUSES.includes(request.status));
  const returned = !open && requests[0]?.status === 'rejected' ? requests[0] : null;
  const names = await staffNames(db, [open?.submitted_by, returned?.decided_by]);
  return {
    open_review: open
      ? {
          id: open.id,
          status: open.status,
          change_type: open.change_type,
          summary: open.summary,
          proposed_changes: open.proposed_changes,
          submitted_by: open.submitted_by,
          submitted_by_name: names.get(open.submitted_by) ?? null,
          submitted_at: open.submitted_at,
        }
      : null,
    returned_review: returned
      ? {
          id: returned.id,
          change_type: returned.change_type,
          review_notes: returned.review_notes,
          decided_at: returned.decided_at,
          decided_by_name: names.get(returned.decided_by) ?? null,
        }
      : null,
  };
}

/** Removes keys whose value is undefined so partial updates leave other columns alone. */
export function definedOnly(values) {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

/** Combines several PostgREST `or` groups so that all of them must match. */
export function allOf(query, groups) {
  const present = groups.filter(Boolean);
  if (present.length === 0) return query;
  if (present.length === 1) return query.or(present[0]);
  return query.or(`and(${present.map((group) => `or(${group})`).join(',')})`);
}

// An id that matches nothing, for "no rows" filters.
export const NO_ROWS = '00000000-0000-0000-0000-000000000000';
