import { createClient } from '@supabase/supabase-js';
import { unavailable } from '../lib/errors.js';

const CLIENT_OPTIONS = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};
const MAX_ACTOR_CLIENTS = 200;

/**
 * Supabase access for the API.
 *  - publicDb uses the publishable key, so Row Level Security limits it to
 *    published information. Every public endpoint reads through it.
 *  - serviceAs(actorId) uses the secret key and is only handed out after a
 *    staff member is authenticated and their role checked. It sends the staff
 *    member's id in the x-actor-id header, which the audit trigger records.
 */
export function createSupabaseServices(config) {
  const { url, publishableKey, secretKey } = config.supabase;
  const publicDb = createClient(url, publishableKey, CLIENT_OPTIONS);
  const actorClients = new Map();

  function serviceAs(actorId = null) {
    if (!secretKey) {
      throw unavailable(
        'Staff features are not set up on this server yet. Add SUPABASE_SECRET_KEY to the API configuration.',
      );
    }
    const cacheKey = actorId ?? 'system';
    const cached = actorClients.get(cacheKey);
    if (cached) {
      // Keep recently used clients at the end so the oldest is evicted first.
      actorClients.delete(cacheKey);
      actorClients.set(cacheKey, cached);
      return cached;
    }
    const client = createClient(url, secretKey, {
      ...CLIENT_OPTIONS,
      global: { headers: actorId ? { 'x-actor-id': actorId } : {} },
    });
    actorClients.set(cacheKey, client);
    if (actorClients.size > MAX_ACTOR_CLIENTS) {
      actorClients.delete(actorClients.keys().next().value);
    }
    return client;
  }

  /**
   * Validates a staff access token with Supabase Auth. Returns the user, or
   * null when the token is invalid or expired. When Supabase itself cannot be
   * reached the request fails (503) instead, so a short outage does not look
   * like an expired session and sign people out.
   */
  async function verifyAccessToken(token) {
    const { data, error } = await publicDb.auth.getUser(token);
    if (error) {
      const rejected = error.status >= 400 && error.status < 500;
      if (!rejected) throw unavailable('Sign-in could not be checked right now. Please try again in a moment.');
      return null;
    }
    return data?.user ?? null;
  }

  /**
   * Uses up the one-time token of a "forgot password" link. Returns the id of
   * the account it was made for, or null when it expired or was used before.
   */
  async function verifyRecoveryToken(token) {
    // Verifying signs the client in, so it gets one of its own.
    const client = createClient(url, publishableKey, CLIENT_OPTIONS);
    const { data, error } = await client.auth.verifyOtp({ token_hash: token, type: 'recovery' });
    if (error) {
      const rejected = error.status >= 400 && error.status < 500 && error.status !== 429;
      if (!rejected) throw unavailable('The link could not be checked right now. Please try again in a moment.');
      return null;
    }
    return data?.user?.id ?? null;
  }

  return {
    publicDb,
    serviceAs,
    hasServiceKey: () => Boolean(secretKey),
    verifyAccessToken,
    verifyRecoveryToken,
  };
}
