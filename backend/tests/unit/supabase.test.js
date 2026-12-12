import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSupabaseServices } from '../../src/config/supabase.js';

const services = () =>
  createSupabaseServices({ supabase: { url: 'https://example.supabase.co', publishableKey: 'sb_publishable_test', secretKey: '' } });

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'x-sb-error-code': body.error_code ?? '' } });

describe('verifyAccessToken', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns the signed-in user', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { id: 'user-1', email: 'staff@example.edu' })));
    await expect(services().verifyAccessToken('token')).resolves.toMatchObject({ id: 'user-1' });
  });

  it('returns null for an invalid or expired token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(403, { error_code: 'bad_jwt', msg: 'invalid JWT' })));
    await expect(services().verifyAccessToken('token')).resolves.toBeNull();
  });

  it('reports an outage instead of treating it as an expired session', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(services().verifyAccessToken('token')).rejects.toMatchObject({ status: 503 });
    vi.stubGlobal('fetch', vi.fn(async () => json(500, { msg: 'Internal error' })));
    await expect(services().verifyAccessToken('token')).rejects.toMatchObject({ status: 503 });
  });
});
