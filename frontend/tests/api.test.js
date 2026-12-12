import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiRequest, buildUrl, fieldErrors } from '../src/lib/api.js';

function respond(status, body, headers = {}) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: () => (body === undefined ? Promise.reject(new Error('no body')) : Promise.resolve(body)),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('buildUrl', () => {
  it('adds only the parameters that have a value', () => {
    const url = new URL(buildUrl('/subjects', { q: 'it 101', page: 2, category: '', department: undefined, x: null }));
    expect(url.pathname).toBe('/api/v1/subjects');
    expect(url.searchParams.get('q')).toBe('it 101');
    expect(url.searchParams.get('page')).toBe('2');
    expect([...url.searchParams.keys()]).toEqual(['q', 'page']);
  });
});

describe('apiRequest', () => {
  it('returns the data and meta of a successful response', async () => {
    const fetch = respond(200, { data: [{ id: 1 }], meta: { total: 1 } });
    vi.stubGlobal('fetch', fetch);
    await expect(apiRequest('/programs', { params: { q: 'it' } })).resolves.toEqual({ data: [{ id: 1 }], meta: { total: 1 } });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toContain('/api/v1/programs?q=it');
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
  });

  it('says when the answer is the copy saved on this device', async () => {
    vi.stubGlobal('fetch', respond(200, { data: { id: 1 } }, { 'X-Saved-At': '2026-12-01T08:00:00.000Z' }));
    await expect(apiRequest('/programs/BSIT')).resolves.toEqual({ data: { id: 1 }, savedAt: '2026-12-01T08:00:00.000Z' });
  });

  it('sends JSON bodies and bearer tokens', async () => {
    const fetch = respond(201, { data: { received: true } });
    vi.stubGlobal('fetch', fetch);
    await apiRequest('/feedback', { method: 'POST', body: { message: 'Units are wrong.' }, token: 'abc' });
    const [, init] = fetch.mock.calls[0];
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(init.headers.Authorization).toBe('Bearer abc');
    expect(JSON.parse(init.body)).toEqual({ message: 'Units are wrong.' });
  });

  it('turns the API error envelope into an ApiError with field details', async () => {
    vi.stubGlobal(
      'fetch',
      respond(400, {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Check the highlighted fields.',
          details: [
            { field: 'message', message: 'Message must be at least 10 characters.' },
            { field: 'message', message: 'Second message for the same field.' },
            { field: 'email', message: 'Enter a valid email address.' },
          ],
        },
      }),
    );
    const error = await apiRequest('/feedback', { method: 'POST', body: {} }).catch((caught) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('Check the highlighted fields.');
    expect(fieldErrors(error)).toEqual({
      message: 'Message must be at least 10 characters.',
      email: 'Enter a valid email address.',
    });
  });

  it('falls back to a plain message when the response has no body', async () => {
    vi.stubGlobal('fetch', respond(429));
    const error = await apiRequest('/assessment/results', { method: 'POST', body: {} }).catch((caught) => caught);
    expect(error.status).toBe(429);
    expect(error.code).toBe('HTTP_429');
    expect(error.message).toMatch(/Wait a few minutes/);
  });

  it('reports a network failure as offline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await apiRequest('/home').catch((caught) => caught);
    expect(error.status).toBe(0);
    expect(error.code).toBe('NETWORK_ERROR');
    expect(error.message).toMatch(/internet connection/);
  });

  it('lets cancelled requests stay cancelled', async () => {
    const abort = new DOMException('The operation was aborted.', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort));
    await expect(apiRequest('/home')).rejects.toBe(abort);
  });
});
