import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

let client = null;

export const isSupabaseConfigured = Boolean(url && key);

/**
 * The browser's Supabase client. It is only used to sign staff in; all data
 * comes from the OMSU-GUIDE API. It loads with the staff pages, so visitors
 * to the public site never download it.
 */
export function supabase() {
  client ??= createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}
