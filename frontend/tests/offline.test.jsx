import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildUrl } from '../src/lib/api.js';
import { startSavingPages } from '../src/lib/offline.js';
import { answer, open, resetStaff, stubApi } from './helpers/staff.jsx';
import { programAnswers } from './helpers/programs.js';

/** Enough of the browser's saved answers (the Cache API) for the saved-pages list. */
function fakeCaches(entries = {}) {
  const stores = new Map();
  if (Object.keys(entries).length > 0) stores.set('omsu-guide-data', new Map(Object.entries(entries)));
  return {
    stores,
    has: vi.fn(async (name) => stores.has(name)),
    open: vi.fn(async (name) => {
      const store = stores.get(name) ?? new Map();
      stores.set(name, store);
      return {
        keys: async () => [...store.keys()].map((url) => ({ url })),
        match: async (request) => store.get(request.url ?? request)?.clone(),
      };
    }),
    delete: vi.fn(async (name) => stores.delete(name)),
  };
}

const saved = (data, at) => new Response(JSON.stringify({ data }), { headers: { 'Content-Type': 'application/json', 'X-Saved-At': at } });

/** Pretends that this browser keeps pages to read offline. */
function canSave(caches) {
  vi.stubGlobal('caches', caches);
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { controller: null } });
}

let online = true;
Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
function goOffline(offline = true) {
  online = !offline;
  act(() => window.dispatchEvent(new Event(offline ? 'offline' : 'online')));
}

afterEach(() => {
  cleanup();
  resetStaff();
  vi.unstubAllEnvs();
  online = true;
  delete navigator.serviceWorker;
});

describe('the pages saved on this device', () => {
  it('are listed by kind, newest first, with when each was saved', async () => {
    canSave(
      fakeCaches({
        [buildUrl('/programs/BSIT')]: saved({ program_name: 'Information Technology' }, '2026-12-01T08:00:00.000Z'),
        [buildUrl('/programs/BSBA-OM')]: saved({ program_name: 'Business Administration major in Operations Management' }, '2026-12-03T08:00:00.000Z'),
        [buildUrl('/programs/BSIT/curriculum', { version: 'v2' })]: saved(
          { program: { program_code: 'BSIT' }, version: { version_name: '2024 curriculum' } },
          '2026-12-02T08:00:00.000Z',
        ),
        [buildUrl('/subjects/s1')]: saved({ subject_code: 'IT 101', subject_name: 'Introduction to Computing' }, '2026-12-02T09:00:00.000Z'),
        [buildUrl('/programs')]: saved([], '2026-12-02T09:00:00.000Z'),
        [buildUrl('/home')]: saved({}, '2026-12-02T09:00:00.000Z'),
      }),
    );
    stubApi({ 'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: false } });
    open('/saved');

    const programs = (await screen.findByRole('heading', { name: 'Programs' })).closest('section');
    expect(within(programs).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Business Administration major in Operations Management', '/programs/BSBA-OM'],
      ['Information Technology', '/programs/BSIT'],
    ]);
    const curricula = screen.getByRole('heading', { name: 'Curricula' }).closest('section');
    expect(within(curricula).getByRole('link', { name: 'BSIT curriculum: 2024 curriculum' }).getAttribute('href')).toBe(
      '/programs/BSIT/curriculum?version=v2',
    );
    expect(within(curricula).getByText(/^Saved /)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'IT 101 Introduction to Computing' }).getAttribute('href')).toBe('/subjects/s1');
    expect(screen.queryByRole('heading', { name: 'Departments' })).toBeNull();
    expect(screen.getByText('Also saved: 2 other parts of the site.')).toBeTruthy();
    expect(screen.getByText(/^Space used: about /)).toBeTruthy();
    expect(screen.queryByText('This browser does not keep pages to read offline, so pages open only while you are online.')).toBeNull();
  });

  it('are removed only after the visitor agrees', async () => {
    const caches = fakeCaches({ [buildUrl('/programs/BSIT')]: saved({ program_name: 'Information Technology' }, '2026-12-01T08:00:00.000Z') });
    canSave(caches);
    stubApi({ 'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: false } });
    open('/saved');

    fireEvent.click(await screen.findByRole('button', { name: 'Remove saved pages' }));
    await answer('Cancel');
    expect(caches.delete).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Information Technology' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remove saved pages' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Remove the saved pages?')).toBeTruthy();
    expect(within(dialog).getByText('They are removed from this device only. Pages you open again while online are saved again.')).toBeTruthy();
    await answer('Remove them');
    expect(await screen.findByText('Saved pages removed.')).toBeTruthy();
    expect(caches.delete).toHaveBeenCalledWith('omsu-guide-data');
    expect(screen.getByText('Nothing saved yet')).toBeTruthy();
  });

  it('say when nothing is saved yet', async () => {
    canSave(fakeCaches());
    stubApi({ 'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: false } });
    open('/saved');
    expect(await screen.findByText('Nothing saved yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove saved pages' })).toBeNull();
  });

  it('say when this browser cannot keep any', async () => {
    stubApi({ 'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: false } });
    open('/saved');
    expect(await screen.findByText('This browser does not keep pages to read offline, so pages open only while you are online.')).toBeTruthy();
    expect(await screen.findByText('Nothing saved yet')).toBeTruthy();
  });
});

describe('reading offline', () => {
  it('says so at the top of every public page while the device is offline', async () => {
    stubApi(programAnswers());
    open('/programs/BSIT');
    await screen.findByRole('heading', { level: 1, name: 'Information Technology' });
    expect(screen.queryByText('You are offline.')).toBeNull();

    goOffline();
    const banner = screen.getByText('You are offline.').closest('[role="status"]');
    expect(within(banner).getByRole('link', { name: 'See saved pages' }).getAttribute('href')).toBe('/saved');

    goOffline(false);
    expect(screen.queryByText('You are offline.')).toBeNull();
  });

  it('marks a page that is the copy saved on this device', async () => {
    stubApi(programAnswers());
    const answerFromApi = globalThis.fetch;
    vi.stubGlobal('fetch', async (url, init) => {
      const response = await answerFromApi(url, init);
      if (!String(url).includes('/programs/BSIT/curriculum')) return response;
      return new Response(await response.text(), {
        status: response.status,
        headers: { 'Content-Type': 'application/json', 'X-Saved-At': '2026-12-01T08:00:00.000Z' },
      });
    });
    open('/programs/BSIT/curriculum');

    const notice = await screen.findByText((_, element) => element?.tagName === 'P' && element.textContent.startsWith('OMSU-GUIDE could not be reached just now'));
    expect(notice.textContent).toContain('this is the copy saved on this device on');
    expect(notice.textContent).toContain('It may be out of date.');
    expect(within(notice).getByRole('link', { name: 'See saved pages' }).getAttribute('href')).toBe('/saved');
    // When printed, the curriculum carries the university's name and the disclaimer.
    expect(document.querySelector('.print-header')?.className).toContain('print:block');
    expect(document.querySelector('.print-disclaimer')?.textContent).toContain('Please confirm official requirements');
  });

  it('points to the saved pages when a page cannot be loaded without internet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    open('/programs/BSIT');
    expect(await screen.findByText('You seem to be offline')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('link', { name: 'See saved pages' }).getAttribute('href')).toBe('/saved'));
    expect(screen.queryByRole('link', { name: 'Go to the home page' })).toBeNull();
  });
});

describe('the service worker, on the first visit', () => {
  it('is started in the built site, and asks again for all that was loaded before it took over', async () => {
    vi.stubEnv('PROD', true);
    const listeners = {};
    const worker = {
      controller: null,
      register: vi.fn(async () => ({})),
      addEventListener: (type, listener) => {
        listeners[type] = listener;
      },
    };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: worker });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const asked = { site: 0, home: 0 };

    // One answer has arrived; the other is still on its way, past the service worker.
    await client.fetchQuery({
      queryKey: ['api', '/site', null],
      queryFn: async () => {
        asked.site += 1;
        return 'site';
      },
    });
    const home = new QueryObserver(client, {
      queryKey: ['api', '/home', null],
      queryFn: ({ signal }) => {
        asked.home += 1;
        if (asked.home > 1) return Promise.resolve('home');
        return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError'))));
      },
    });
    const stop = home.subscribe(() => {});
    await waitFor(() => expect(asked.home).toBe(1));

    startSavingPages(client);
    await waitFor(() => expect(worker.register).toHaveBeenCalledWith('/sw.js'));
    await listeners.controllerchange();
    expect(asked).toEqual({ site: 2, home: 2 });
    expect(client.getQueryData(['api', '/home', null])).toBe('home');
    stop();
  });

  it('is not started by the development server', () => {
    const worker = { controller: null, register: vi.fn(), addEventListener: vi.fn() };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: worker });
    startSavingPages(new QueryClient());
    expect(worker.register).not.toHaveBeenCalled();
    expect(worker.addEventListener).not.toHaveBeenCalled();
  });
});
