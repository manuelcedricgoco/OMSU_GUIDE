// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fillWorker, precacheList } from '../sw/plugin.js';

const TEMPLATE = readFileSync(new URL('../sw/service-worker.js', import.meta.url), 'utf8');
const SITE = 'https://guide.test';
const API = 'https://api.test/api/v1';

const headersOf = (request) => (typeof request === 'string' ? new Headers() : new Headers(request.headers ?? {}));

/** Enough of the browser's Cache API: entries in the order they were saved, matched as the browser does. */
class FakeCache {
  constructor(fetch) {
    this.entries = new Map();
    this.fetch = fetch;
  }
  key(request) {
    return new URL(typeof request === 'string' ? request : request.url, SITE).href;
  }
  async match(request, options = {}) {
    const entry = this.entries.get(this.key(request));
    if (!entry) return undefined;
    // Like a browser: with "Vary", the named headers of the request must be what they were when it was saved.
    const vary = entry.response.headers.get('Vary');
    if (vary && !options.ignoreVary) {
      const asked = headersOf(request);
      for (const name of vary.split(',').map((part) => part.trim())) {
        if (name === '*' || asked.get(name) !== entry.headers.get(name)) return undefined;
      }
    }
    return entry.response.clone();
  }
  async put(request, response) {
    const key = this.key(request);
    this.entries.delete(key);
    this.entries.set(key, { headers: headersOf(request), response: response.clone() });
  }
  async delete(request) {
    return this.entries.delete(this.key(request));
  }
  async keys() {
    return [...this.entries.keys()].map((url) => new Request(url));
  }
  async addAll(requests) {
    for (const request of requests) {
      const response = await this.fetch(request);
      if (!response.ok) throw new TypeError(`${request.url} could not be saved`);
      await this.put(request, response);
    }
  }
}

class FakeCaches {
  constructor(fetch) {
    this.stores = new Map();
    this.fetch = fetch;
  }
  async open(name) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache(this.fetch));
    return this.stores.get(name);
  }
  async has(name) {
    return this.stores.has(name);
  }
  async delete(name) {
    return this.stores.delete(name);
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async match(request, options) {
    for (const cache of this.stores.values()) {
      const found = await cache.match(request, options);
      if (found) return found;
    }
    return undefined;
  }
}

// A request of the site can name a file by its path, as a real worker's can.
class SiteRequest extends Request {
  constructor(input, init) {
    super(typeof input === 'string' ? new URL(input, SITE) : input, init);
  }
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

/** Loads the worker as the build writes it, with `network` answering its requests. */
function startWorker(network, build = {}) {
  const listeners = {};
  const fetch = vi.fn((request) => network(typeof request === 'string' ? request : request.url, request));
  const caches = new FakeCaches(fetch);
  const self = {
    location: new URL(`${SITE}/sw.js`),
    addEventListener: (type, listener) => {
      listeners[type] = listener;
    },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
  };
  const source = fillWorker(TEMPLATE, {
    version: 'v2',
    api: API,
    precache: ['/', '/assets/index-a.js'],
    assets: ['/assets/index-a.js', '/assets/page-b.js'],
    wait: 40,
    ...build,
  });
  runInNewContext(source, { self, caches, fetch, Request: SiteRequest, Response, Headers, URL, setTimeout, clearTimeout });

  /** A lifecycle event, finished. */
  async function lifecycle(type) {
    let done;
    listeners[type]({ waitUntil: (promise) => (done = promise) });
    await done;
  }

  /** A request from a page: what the worker answered (null if it let the browser go ahead), once it is done saving. */
  async function request(url, { method = 'GET', mode = 'cors', headers = {} } = {}) {
    const waits = [];
    let answer = null;
    listeners.fetch({
      request: { url, method, mode, headers: new Headers(headers) },
      respondWith: (promise) => (answer = promise),
      waitUntil: (promise) => waits.push(promise),
    });
    const response = answer === null ? null : await answer;
    await Promise.all(waits);
    return response;
  }

  return { self, caches, fetch, lifecycle, request };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the service worker', () => {
  it('saves the site when it is installed, then clears out older versions', async () => {
    const worker = startWorker((url) => Promise.resolve(new Response(`file ${url}`)));
    const older = await worker.caches.open('omsu-guide-shell-v1');
    await older.put(`${SITE}/`, new Response('old page'));
    const assets = await worker.caches.open('omsu-guide-assets');
    await assets.put(`${SITE}/assets/page-b.js`, new Response('still used'));
    await assets.put(`${SITE}/assets/gone-c.js`, new Response('from an older build'));

    await worker.lifecycle('install');
    const shell = await worker.caches.open('omsu-guide-shell-v2');
    expect(await (await shell.match('/')).text()).toBe(`file ${SITE}/`);
    expect(await shell.match('/assets/index-a.js')).toBeTruthy();
    // Fresh copies, not what the browser kept.
    expect(worker.fetch.mock.calls.every(([request]) => request.cache === 'reload')).toBe(true);
    expect(worker.self.skipWaiting).toHaveBeenCalled();

    await worker.lifecycle('activate');
    expect(await worker.caches.keys()).toEqual(['omsu-guide-assets', 'omsu-guide-shell-v2']);
    expect((await assets.keys()).map((request) => request.url)).toEqual([`${SITE}/assets/page-b.js`]);
    expect(worker.self.clients.claim).toHaveBeenCalled();
  });

  it('answers from the network and saves the answer, marked with when it was saved', async () => {
    const worker = startWorker(() => Promise.resolve(json({ data: { program_code: 'BSIT' } })));
    const response = await worker.request(`${API}/programs/BSIT`);
    expect(response.headers.get('X-Saved-At')).toBeNull();
    expect(await response.json()).toEqual({ data: { program_code: 'BSIT' } });

    const saved = await (await worker.caches.open('omsu-guide-data')).match(`${API}/programs/BSIT`);
    expect(new Date(saved.headers.get('X-Saved-At')).getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(saved.headers.get('Access-Control-Expose-Headers')).toBe('X-Saved-At');
    expect(await saved.json()).toEqual({ data: { program_code: 'BSIT' } });
  });

  it('uses the saved copy when the network fails', async () => {
    let network = () => Promise.resolve(json({ data: { units: 146 } }));
    const worker = startWorker((...args) => network(...args));
    await worker.request(`${API}/programs/BSIT/curriculum`);

    network = offline;
    const response = await worker.request(`${API}/programs/BSIT/curriculum`);
    expect(await response.json()).toEqual({ data: { units: 146 } });
    expect(response.headers.get('X-Saved-At')).toBeTruthy();
  });

  it('fails as before when nothing was saved', async () => {
    const worker = startWorker(offline);
    await expect(worker.request(`${API}/programs/BSIT`)).rejects.toThrow('Failed to fetch');
  });

  it('uses the saved copy when the network is slow, and saves the late answer for next time', async () => {
    let network = () => Promise.resolve(json({ data: 'first' }));
    const worker = startWorker((...args) => network(...args));
    await worker.request(`${API}/programs`);

    network = () => new Promise((resolve) => setTimeout(() => resolve(json({ data: 'second' })), 120));
    const response = await worker.request(`${API}/programs`);
    expect(await response.json()).toEqual({ data: 'first' });
    const saved = await (await worker.caches.open('omsu-guide-data')).match(`${API}/programs`);
    expect(await saved.json()).toEqual({ data: 'second' });
  });

  it('uses the saved copy when the API fails, and forgets what was taken off the site', async () => {
    let network = () => Promise.resolve(json({ data: 'kept' }));
    const worker = startWorker((...args) => network(...args));
    await worker.request(`${API}/programs/BSIT`);

    network = () => Promise.resolve(json({ error: { code: 'SERVER_ERROR' } }, 503));
    expect(await (await worker.request(`${API}/programs/BSIT`)).json()).toEqual({ data: 'kept' });

    network = () => Promise.resolve(json({ error: { code: 'NOT_FOUND' } }, 404));
    expect((await worker.request(`${API}/programs/BSIT`)).status).toBe(404);
    expect(await (await worker.caches.open('omsu-guide-data')).match(`${API}/programs/BSIT`)).toBeUndefined();
  });

  it('never saves staff data, documents, searches, the assistant, forms or other sites', async () => {
    const worker = startWorker(() => Promise.resolve(json({ data: 'secret' })));
    for (const url of [
      `${API}/admin/programs`,
      `${API}/admin/me`,
      `${API}/documents/d1/download`,
      `${API}/search?q=it`,
      `${API}/health`,
      'https://storage.test/object/sign/file.pdf',
      `${SITE}/api/v1/programs`,
    ]) {
      expect(await worker.request(url)).toBeNull();
    }
    expect(await worker.request(`${API}/feedback`, { method: 'POST' })).toBeNull();
    expect(await worker.request(`${API}/assistant/ask`, { method: 'POST' })).toBeNull();
    expect(await worker.caches.has('omsu-guide-data')).toBe(false);
  });

  it('keeps no more than 300 saved answers, dropping the oldest', async () => {
    const worker = startWorker((url) => Promise.resolve(json({ data: url })));
    for (let number = 1; number <= 302; number += 1) await worker.request(`${API}/subjects/s${number}`);
    const saved = (await (await worker.caches.open('omsu-guide-data')).keys()).map((request) => request.url);
    expect(saved).toHaveLength(300);
    expect(saved[0]).toBe(`${API}/subjects/s3`);
    expect(saved.at(-1)).toBe(`${API}/subjects/s302`);
  });

  it('opens the saved site for public pages when offline, and leaves staff pages to the browser', async () => {
    let network = (url) => Promise.resolve(new Response(`page from ${url}`));
    const worker = startWorker((...args) => network(...args));
    await worker.lifecycle('install');

    const online = await worker.request(`${SITE}/programs/BSIT`, { mode: 'navigate' });
    expect(await online.text()).toBe(`page from ${SITE}/programs/BSIT`);

    network = offline;
    const page = await worker.request(`${SITE}/programs/BSIT/curriculum`, { mode: 'navigate' });
    expect(await page.text()).toBe(`page from ${SITE}/`);
    expect(await worker.request(`${SITE}/staff/documents`, { mode: 'navigate' })).toBeNull();
  });

  it('opens saved files and answers that the server marked "Vary: Origin" when a page asks with an Origin', async () => {
    let network = (url) => Promise.resolve(new Response(`code of ${url}`, { headers: { Vary: 'Origin' } }));
    const worker = startWorker((...args) => network(...args));
    await worker.lifecycle('install');
    await worker.request(`${SITE}/assets/page-b.js`);
    network = () => Promise.resolve(json({ data: 'kept' }));
    await worker.request(`${API}/programs/BSIT`);

    network = offline;
    const asModule = { headers: { Origin: SITE } };
    expect(await (await worker.request(`${SITE}/assets/index-a.js`, asModule)).text()).toBe(`code of ${SITE}/assets/index-a.js`);
    expect(await (await worker.request(`${SITE}/assets/page-b.js`, asModule)).text()).toBe(`code of ${SITE}/assets/page-b.js`);
    expect(await (await worker.request(`${API}/programs/BSIT`, asModule)).json()).toEqual({ data: 'kept' });
    expect(await (await worker.request(`${SITE}/programs/BSIT`, { mode: 'navigate', ...asModule })).text()).toBe(`code of ${SITE}/`);
  });

  it('keeps the files of the site once they are fetched', async () => {
    let network = (url) => Promise.resolve(new Response(`code of ${url}`));
    const worker = startWorker((...args) => network(...args));
    await worker.request(`${SITE}/assets/page-b.js`);

    network = offline;
    expect(await (await worker.request(`${SITE}/assets/page-b.js`)).text()).toBe(`code of ${SITE}/assets/page-b.js`);
    // Not a file of this version of the site.
    expect(await worker.request(`${SITE}/assets/other-c.js`)).toBeNull();
  });
});

describe('the files saved ahead', () => {
  const chunk = (fileName, values = {}) => ({ type: 'chunk', fileName, isEntry: false, imports: [], dynamicImports: [], ...values });
  const asset = (fileName, source = '') => ({ type: 'asset', fileName, source });

  it('are the public pages with what they need, but not the staff pages', () => {
    const bundle = {
      'index.html': asset('index.html', '<script type="module" src="/assets/index-a.js"></script><link rel="stylesheet" href="/assets/index-a.css">'),
      'assets/index-a.js': chunk('assets/index-a.js', {
        isEntry: true,
        facadeModuleId: '/site/src/main.jsx',
        imports: ['assets/shared-s.js'],
        dynamicImports: ['assets/Program-b.js', 'assets/StaffRoot-c.js', 'assets/tagalog-e.js', 'assets/tagalog-staff-d.js'],
        viteMetadata: { importedCss: new Set(['assets/index-a.css']) },
      }),
      'assets/shared-s.js': chunk('assets/shared-s.js'),
      'assets/Program-b.js': chunk('assets/Program-b.js', { facadeModuleId: 'C:\\site\\src\\pages\\Program.jsx', imports: ['assets/shared-s.js'] }),
      'assets/StaffRoot-c.js': chunk('assets/StaffRoot-c.js', { facadeModuleId: 'C:\\site\\src\\staff\\StaffRoot.jsx', imports: ['assets/session-f.js'] }),
      'assets/session-f.js': chunk('assets/session-f.js'),
      'assets/tagalog-e.js': chunk('assets/tagalog-e.js', { facadeModuleId: '/site/src/i18n/tagalog.js' }),
      'assets/tagalog-staff-d.js': chunk('assets/tagalog-staff-d.js', { facadeModuleId: '/site/src/i18n/tagalog-staff.js' }),
      'assets/index-a.css': asset('assets/index-a.css'),
      'assets/literata-latin-wght-normal-x.woff2': asset('assets/literata-latin-wght-normal-x.woff2'),
      'assets/literata-cyrillic-wght-normal-y.woff2': asset('assets/literata-cyrillic-wght-normal-y.woff2'),
      'assets/omsu-seal-z.webp': asset('assets/omsu-seal-z.webp'),
    };
    expect(precacheList(bundle)).toEqual([
      '/',
      '/assets/Program-b.js',
      '/assets/index-a.css',
      '/assets/index-a.js',
      '/assets/literata-latin-wght-normal-x.woff2',
      '/assets/omsu-seal-z.webp',
      '/assets/shared-s.js',
      '/assets/tagalog-e.js',
    ]);
  });
});
