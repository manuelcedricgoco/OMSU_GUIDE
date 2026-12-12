import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { useSearchParams } from 'react-router';
import { toResult } from '../lib/hooks.js';
import { staffRequest } from './request.js';

/** undefined while the stored session is being read, null when signed out. */
export const SessionContext = createContext(undefined);

export const useSession = () => useContext(SessionContext);

/**
 * Reads a staff API endpoint (without the /admin prefix). `refetchInterval`
 * asks again every so many milliseconds, for something that is still busy.
 */
export function useStaff(path, params, { enabled = true, keepPrevious = false, refetchInterval } = {}) {
  const session = useSession();
  return toResult(
    useQuery({
      queryKey: ['staff', path, params ?? null],
      queryFn: ({ signal }) => staffRequest(path, { params, signal }),
      enabled: enabled && Boolean(session) && Boolean(path),
      placeholderData: keepPrevious ? keepPreviousData : undefined,
      staleTime: 20_000,
      refetchInterval,
    }),
  );
}

/** The signed-in staff member, with what they may do. */
export function useMe() {
  return useStaff('/me');
}

/**
 * Changes something through the staff API: mutate({ path, method, body }).
 * Everything on screen reloads afterwards, so lists, counts and the public
 * pages never show what was true before the change.
 */
export function useStaffAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method = 'POST', body }) => staffRequest(path, { method, body }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/**
 * Several API calls that belong together: run receives what mutate() was
 * given. Everything reloads afterwards, even when one of the calls failed
 * partway, so the page shows what was really saved.
 */
export function useStaffTask(run) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: run, onSettled: () => queryClient.invalidateQueries() });
}

/** List filters kept in the address, so a filtered list can be bookmarked or shared. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (changes) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('page');
        for (const [name, value] of Object.entries(changes)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  return [(name) => params.get(name) ?? '', set];
}
