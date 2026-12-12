/*
 * OMSU-GUIDE service worker. It keeps the public pages a visitor opens, so they
 * can be read again without internet (SRS Part XV, item 8).
 *
 * - The site's own files are saved when it is installed, so every public page
 *   opens offline. Staff pages are left out: they need the internet anyway.
 * - Public answers of the API are saved each time they arrive. When the network
 *   fails, or is very slow, the saved copy is used, marked with X-Saved-At so
 *   the page can say how old it is.
 * - Staff data, documents, searches, the assistant and anything that is not a
 *   GET request are never saved.
 *
 * The build (sw/plugin.js) puts the list of files and the API address in
 * self.__OMSU_BUILD__ before this file.
 */
const BUILD = self.__OMSU_BUILD__;

const SHELL = `omsu-guide-shell-${BUILD.version}`;
const ASSETS = 'omsu-guide-assets';
// The site reads this one too, for its "Saved on this device" page (src/lib/offline.js).
const DATA = 'omsu-guide-data';
const MAX_SAVED = 300;
// How long to wait for the network before using a saved copy instead.
const WAIT_MS = BUILD.wait ?? 10000;

const API = new URL(BUILD.api, self.location.origin);
const API_PATH = API.pathname.replace(/\/+$/, '');
const NEVER_SAVED = /^\/(admin|assistant|documents|search|health|password|feedback|assessment\/results)(\/|$)/;
const ASSET_FILES = new Set(BUILD.assets);
// Servers often answer "Vary: Origin", and a page asks for modules with an Origin header the saved
// requests lack. The site's files and the saved answers are the same for any origin, so that is ignored.
const ANY_VARY = { ignoreVary: true };

/** The API path of a request whose answer may be saved, such as "/programs/BSIT"; otherwise null. */
function savedPath(url) {
  if (url.origin !== API.origin || !url.pathname.startsWith(`${API_PATH}/`)) return null;
  const path = url.pathname.slice(API_PATH.length);
  return NEVER_SAVED.test(path) ? null : path;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      // Fresh copies, not what the browser happens to have from before.
      await cache.addAll(BUILD.precache.map((path) => new Request(path, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('omsu-guide-shell-') && name !== SHELL) await caches.delete(name);
      }
      // Files of earlier versions of the site are not asked for any more.
      const assets = await caches.open(ASSETS);
      for (const request of await assets.keys()) {
        if (!ASSET_FILES.has(new URL(request.url).pathname)) await assets.delete(request);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const ownSite = url.origin === self.location.origin;

  if (request.mode === 'navigate') {
    if (ownSite && !/^\/staff(\/|$)/.test(url.pathname)) event.respondWith(openPage(event));
    return;
  }
  if (ownSite && ASSET_FILES.has(url.pathname)) {
    event.respondWith(siteFile(request));
    return;
  }
  if (savedPath(url) !== null) event.respondWith(apiAnswer(event));
});

/** Resolves with "slow" after a while, so a saved copy can be used instead of waiting on. */
function slow() {
  let timer;
  const promise = new Promise((resolve) => {
    timer = setTimeout(resolve, WAIT_MS, 'slow');
  });
  return { promise, stop: () => clearTimeout(timer) };
}

/** Pages: the network first, so visitors get the newest site; the saved site when offline. */
async function openPage(event) {
  const network = fetch(event.request);
  const fallback = async () => (await caches.open(SHELL)).match('/', ANY_VARY);
  const timer = slow();
  try {
    const first = await Promise.race([network, timer.promise]);
    if (first !== 'slow') return first;
    return (await fallback()) ?? (await network);
  } catch (error) {
    const saved = await fallback();
    if (saved) return saved;
    throw error;
  } finally {
    timer.stop();
  }
}

/** The site's own files never change under the same name, so a saved one is always right. */
async function siteFile(request) {
  const saved = await caches.match(request, ANY_VARY);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(ASSETS);
    await cache.put(request, response.clone());
  }
  return response;
}

async function savedAnswer(request) {
  const cache = await caches.open(DATA);
  return cache.match(request, ANY_VARY);
}

async function saveAnswer(request, response) {
  const headers = new Headers(response.headers);
  headers.set('X-Saved-At', new Date().toISOString());
  // The site may be on another address than the API; this lets it read when the copy was saved.
  headers.set('Access-Control-Expose-Headers', 'X-Saved-At');
  const copy = new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers });
  const cache = await caches.open(DATA);
  await cache.put(request, copy);
  // The oldest copies go first: a cache lists what it holds in the order it was saved.
  const saved = await cache.keys();
  for (const old of saved.slice(0, Math.max(0, saved.length - MAX_SAVED))) await cache.delete(old);
}

/** Public API answers: the network first, then the saved copy. */
async function apiAnswer(event) {
  const { request } = event;
  const network = fetch(request);
  // Saves every good answer, even one that arrives after a saved copy was shown.
  event.waitUntil(
    network
      .then(async (response) => {
        if (response.ok) await saveAnswer(request, response.clone());
        // Something taken off the site is not shown again from a saved copy.
        else if (response.status === 404) await (await caches.open(DATA)).delete(request);
      })
      .catch(() => {}),
  );
  const timer = slow();
  try {
    const first = await Promise.race([network, timer.promise]);
    if (first === 'slow') return (await savedAnswer(request)) ?? (await network);
    if (first.status >= 500) return (await savedAnswer(request)) ?? first;
    return first;
  } catch (error) {
    const saved = await savedAnswer(request);
    if (saved) return saved;
    throw error;
  } finally {
    timer.stop();
  }
}
