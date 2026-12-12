import { useSyncExternalStore } from 'react';
import { buildUrl } from './api.js';
import { t } from './i18n.js';

/** Where the service worker keeps public answers of the API (the same name is in sw/service-worker.js). */
export const SAVED_DATA = 'omsu-guide-data';

function subscribe(onChange) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** False while the device has no network connection. */
export const useOnline = () =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );

/** Whether this browser can keep pages to read offline. */
export const canSavePages = () => typeof window !== 'undefined' && 'caches' in window && 'serviceWorker' in navigator;

// The saved answers of the API that stand for a page of their own.
const PAGES = [
  {
    kind: 'curriculum',
    pattern: /^\/programs\/([^/]+)\/curriculum$/,
    to: ([, code], search) => `/programs/${code}/curriculum${search}`,
    title: (data) => `${t('{program} curriculum', { program: data.program.program_code })}: ${data.version.version_name}`,
  },
  {
    kind: 'program',
    pattern: /^\/programs\/([^/]+)$/,
    to: ([, code]) => `/programs/${code}`,
    title: (data) => data.program_name,
  },
  {
    kind: 'subject',
    pattern: /^\/subjects\/([^/]+)$/,
    to: ([, id]) => `/subjects/${id}`,
    title: (data) => `${data.subject_code} ${data.subject_name}`,
  },
  {
    kind: 'department',
    pattern: /^\/departments\/([^/]+)$/,
    to: ([, code]) => `/departments/${code}`,
    title: (data) => data.name,
  },
];

/** One saved answer of the API as a page to list, or null when it is only part of one. */
function describe(url, body, savedAt) {
  const base = new URL(buildUrl(''));
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
  const path = url.pathname.slice(base.pathname.length);
  for (const page of PAGES) {
    const match = page.pattern.exec(path);
    if (!match || !body?.data) continue;
    try {
      return { kind: page.kind, to: page.to(match, url.search), title: page.title(body.data), savedAt };
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * What the service worker has saved on this device:
 * { pages: [{ kind, to, title, savedAt }], others, bytes }, newest first.
 */
export async function savedPages() {
  const found = { pages: [], others: 0, bytes: 0 };
  if (!('caches' in window) || !(await caches.has(SAVED_DATA))) return found;
  const cache = await caches.open(SAVED_DATA);
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (!response) continue;
    const text = await response.text();
    found.bytes += text.length;
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      // Not something a page can use; it still takes up space.
    }
    const page = describe(new URL(request.url), body, response.headers.get('X-Saved-At'));
    if (page) found.pages.push(page);
    else found.others += 1;
  }
  found.pages.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
  return found;
}

/**
 * Starts the service worker that saves pages for offline use. Only the built
 * site has one; the development server does not.
 */
export function startSavingPages(queryClient) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if (!navigator.serviceWorker.controller) {
    // On the first visit, what was opened before the service worker started is asked for again, so it is saved too.
    // A first load still on its way went past the service worker, and a refetch would only wait for it: it is stopped first.
    navigator.serviceWorker.addEventListener(
      'controllerchange',
      async () => {
        await queryClient.cancelQueries({ queryKey: ['api'] });
        await queryClient.refetchQueries({ queryKey: ['api'] });
      },
      { once: true },
    );
  }
  const register = () =>
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Some browsers turn service workers off, in private windows for one. The site works as before.
    });
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

const RELOADED_AT = 'omsu-guide-reloaded-at';

/**
 * After the site is updated, a page opened before asks for files that are no
 * longer there. One reload brings the new ones; offline, the page says so instead.
 */
export function reloadAfterUpdates() {
  window.addEventListener('vite:preloadError', (event) => {
    if (!navigator.onLine) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT)) < 60_000) return;
      sessionStorage.setItem(RELOADED_AT, String(Date.now()));
    } catch {
      return;
    }
    event.preventDefault();
    window.location.reload();
  });
}

/** Removes every saved answer. The site's own files stay, so pages still open. */
export async function removeSavedPages() {
  if ('caches' in window) await caches.delete(SAVED_DATA);
}
