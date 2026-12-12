import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { SessionContext } from './session.js';
import { isSupabaseConfigured, supabase } from './supabase.js';

export function SessionProvider({ children }) {
  // Without Supabase settings nobody can be signed in; the sign-in page explains why.
  const [session, setSession] = useState(isSupabaseConfigured ? undefined : null);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    // Reports the stored session first (INITIAL_SESSION), then every sign-in and sign-out.
    const { data } = supabase().auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'SIGNED_OUT') queryClient.removeQueries({ queryKey: ['staff'] });
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient]);

  return <SessionContext value={session}>{children}</SessionContext>;
}
