import { msg } from './i18n.js';
import { serverText } from './serverText.js';
import { watchRequest } from './wakeUp.js';

const BASE_URL = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '');

const FALLBACK_MESSAGES = {
  0: msg('OMSU-GUIDE could not be reached. Check your internet connection, then try again.'),
  401: msg('Your session has ended. Sign in again to continue.'),
  403: msg('Your account does not have access to this.'),
  404: msg('That page or record could not be found.'),
  413: msg('The file is too large.'),
  429: msg('Too many requests in a short time. Wait a few minutes, then try again.'),
  503: msg('This part of OMSU-GUIDE is unavailable right now. Try again later.'),
};

export class ApiError extends Error {
  constructor({ status, code, message, details }) {
    super(serverText(message || FALLBACK_MESSAGES[status] || msg('Something went wrong. Try again in a moment.')));
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = Array.isArray(details) ? details.map((detail) => ({ ...detail, message: serverText(detail.message) })) : [];
  }
}

export function buildUrl(path, params) {
  const url = new URL(`${BASE_URL}${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  return url.toString();
}

/**
 * Calls the OMSU-GUIDE API and returns its `{ data, meta }` body. When the answer
 * is the copy saved on this device for offline use, `savedAt` says when it was saved.
 * Failures become an ApiError carrying the API's own message and field details.
 */
export async function apiRequest(path, { method = 'GET', params, body, token, signal } = {}) {
  const headers = { Accept: 'application/json' };
  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await watchRequest(fetch(buildUrl(path, params), { method, headers, body: payload, signal }));
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR' });
  }

  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const error = json?.error ?? {};
    throw new ApiError({
      status: response.status,
      code: error.code ?? `HTTP_${response.status}`,
      message: error.message,
      details: error.details,
    });
  }
  const savedAt = response.headers.get('X-Saved-At');
  return savedAt ? { ...json, savedAt } : (json ?? {});
}

/** Maps an ApiError's details to `{ field: message }`, first message per field. */
export function fieldErrors(error) {
  const errors = {};
  for (const detail of error?.details ?? []) {
    if (detail?.field && !errors[detail.field]) errors[detail.field] = detail.message;
  }
  return errors;
}
