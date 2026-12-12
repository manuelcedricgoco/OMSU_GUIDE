import { ApiError, apiRequest } from '../lib/api.js';
import { t } from '../lib/i18n.js';
import { supabase } from './supabase.js';

/**
 * Calls the staff API as the person who is signed in. Supabase renews the
 * access token shortly before it expires. When the API no longer accepts it,
 * this browser's session ends and the portal shows the sign-in page again.
 */
export async function staffRequest(path, options = {}) {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError({ status: 401, code: 'UNAUTHENTICATED' });
  try {
    return await apiRequest(`/admin${path}`, { ...options, token });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await supabase().auth.signOut({ scope: 'local' });
    }
    throw error;
  }
}

/** Plain words for a failed sign-in. */
export function signInProblem(error) {
  if (!error) return null;
  if (error.code === 'invalid_credentials') return t('That email and password do not match a staff account.');
  if (error.code === 'email_not_confirmed') return t('This account has not been confirmed yet. Ask the system administrator.');
  if (error.status === 429 || error.code === 'over_request_rate_limit') {
    return t('Too many sign-in attempts. Wait a few minutes, then try again.');
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) {
    return t('The sign-in service could not be reached. Check your internet connection, then try again.');
  }
  return t('Sign-in did not work. Try again in a moment.');
}
