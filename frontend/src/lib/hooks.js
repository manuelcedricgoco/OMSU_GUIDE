import { keepPreviousData, useQueries, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { apiRequest } from './api.js';
import { t } from './i18n.js';

/**
 * Reads a public API endpoint. Returns the response's `data` and `meta`
 * alongside the query state.
 */
export function useApi(path, params, { enabled = true, keepPrevious = false, staleTime } = {}) {
  const result = useQuery({
    queryKey: ['api', path, params ?? null],
    queryFn: ({ signal }) => apiRequest(path, { params, signal }),
    enabled: enabled && Boolean(path),
    placeholderData: keepPrevious ? keepPreviousData : undefined,
    ...(staleTime === undefined ? {} : { staleTime }),
  });
  return toResult(result);
}

/** Reads several public API endpoints at once, sharing what useApi() has loaded already. */
export function useApis(paths) {
  const results = useQueries({
    queries: paths.map((path) => ({
      queryKey: ['api', path, null],
      queryFn: ({ signal }) => apiRequest(path, { signal }),
    })),
  });
  return results.map(toResult);
}

/** A query's state with the API body's `data` and `meta` at the top level. */
export function toResult(result) {
  return {
    data: result.data?.data,
    meta: result.data?.meta,
    // Set when this is the copy saved on the device, because the API could not be reached.
    savedAt: result.data?.savedAt,
    error: result.error,
    isPending: result.isPending,
    isError: result.isError,
    isFetching: result.isFetching,
    isPlaceholderData: result.isPlaceholderData,
    refetch: result.refetch,
  };
}

export function useSite() {
  return useApi('/site', undefined, { staleTime: 30 * 60 * 1000 });
}

export function useTitle(title) {
  const fullTitle = title ? `${title} | OMSU-GUIDE` : `OMSU-GUIDE: ${t('Know Your Course. Understand Your Future.')}`;
  useEffect(() => {
    document.title = fullTitle;
  }, [fullTitle]);
}

/** The menu on phones. It closes by itself when the page changes, with the Back button too. */
export function useMenu() {
  const { key } = useLocation();
  const [openOn, setOpenOn] = useState(null);
  const open = openOn === key;
  const close = useCallback(() => setOpenOn(null), []);
  return { open, toggle: () => setOpenOn(open ? null : key), close };
}

/** Whether a CSS media query matches now; `fallback` where the browser cannot tell (tests). */
export function useMediaQuery(query, fallback = true) {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener?.('change', onChange);
      return () => list?.removeEventListener?.('change', onChange);
    },
    () => window.matchMedia?.(query).matches ?? fallback,
    () => fallback,
  );
}

/**
 * Keeps --header-height on the page equal to the height of the header that stays at the top,
 * so other things that stay in view, and links to a part of a page, sit below it.
 */
export function useHeaderHeight(ref) {
  useEffect(() => {
    const header = ref.current;
    if (!header) return undefined;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--header-height', `${header.offsetHeight}px`);
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(header);
    return () => {
      observer?.disconnect();
      root.style.removeProperty('--header-height');
    };
  }, [ref]);
}

/** Scrolls to the element named in the URL hash once the page's data has loaded. */
export function useScrollToHash(ready) {
  const { hash } = useLocation();
  useEffect(() => {
    if (!ready || !hash) return;
    const element = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!element) return;
    if (element.tagName === 'DETAILS') element.open = true;
    element.scrollIntoView({ block: 'start' });
  }, [ready, hash]);
}

/** A value that follows changes after a short pause, so typing does not send a request per key. */
export function useDebounced(value, delay = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
