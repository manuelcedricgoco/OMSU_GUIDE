/** Escapes LIKE wildcards so user text is matched literally. */
export function escapeLike(text) {
  return String(text).replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Builds a PostgREST `or` filter that matches the term in any of the columns.
 * The pattern is double-quoted so commas, dots and parentheses in the search
 * text cannot change the filter.
 */
export function orIlike(columns, term) {
  const pattern = `%${escapeLike(term)}%`.replace(/["\\]/g, (char) => `\\${char}`);
  return columns.map((column) => `${column}.ilike."${pattern}"`).join(',');
}

/** Case-insensitive exact match pattern for codes (BSIT, bsit, BsIt). */
export function exactIlike(text) {
  return escapeLike(text);
}

export const OPEN_REVIEW_STATUSES = ['draft', 'submitted', 'under_review', 'approved'];
export const IN_REVIEW_STATUSES = ['submitted', 'under_review', 'approved'];

/** Looks up display names for staff ids (audit, review history). */
export async function staffNames(db, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data, error } = await db.from('profiles').select('id, full_name, email').in('id', unique);
  if (error) return new Map();
  return new Map(data.map((p) => [p.id, p.full_name || p.email || 'Staff member']));
}
