import { fromDbError, notFound } from './errors.js';

/** Sends the standard success envelope: { data, meta? }. */
export function send(res, data, meta, status = 200) {
  res.status(status).json(meta === undefined ? { data } : { data, meta });
}

/** Returns the data of a Supabase result or throws the mapped error. */
export function unwrap(result) {
  if (result.error) throw fromDbError(result.error);
  return result.data;
}

/** Like unwrap, but a missing row becomes a 404 for the named record. */
export function unwrapOne(result, what = 'Record') {
  const data = unwrap(result);
  if (data === null || data === undefined) throw notFound(what);
  return data;
}

// Supabase returns at most 1,000 rows per request and cuts off the rest
// without an error (Project Settings, Data API, "Max rows").
const MAX_ROWS = 1000;

/**
 * Every row a query matches, in as many requests as that takes. For totals,
 * where a cut-off list would silently give a wrong number.
 * @param build () → a new query, in an order that does not change between requests
 */
export async function allRows(build) {
  const rows = [];
  for (;;) {
    const part = unwrap(await build().range(rows.length, rows.length + MAX_ROWS - 1));
    rows.push(...part);
    if (part.length < MAX_ROWS) return rows;
  }
}

/** Page metadata for list responses. */
export function pageMeta({ page, page_size: pageSize }, total) {
  return {
    page,
    page_size: pageSize,
    total: total ?? 0,
    total_pages: Math.max(1, Math.ceil((total ?? 0) / pageSize)),
  };
}

export function pageRange({ page, page_size: pageSize }) {
  const from = (page - 1) * pageSize;
  return [from, from + pageSize - 1];
}
