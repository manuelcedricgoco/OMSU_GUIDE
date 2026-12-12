import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { routes } from '../../src/router.jsx';

// ---------------------------------------------------------------------------
// Sign-in: stands in for the Supabase client (see vi.mock in each test file)
// ---------------------------------------------------------------------------
export const auth = {
  session: null,
  listeners: new Set(),
  accounts: {},
  signIns: [],
  signOuts: 0,
};

function tell(event, session) {
  auth.session = session;
  for (const listener of auth.listeners) listener(event, session);
}

const sessionFor = (token) => ({ access_token: token });

export const fakeSupabase = {
  auth: {
    onAuthStateChange(listener) {
      auth.listeners.add(listener);
      queueMicrotask(() => listener('INITIAL_SESSION', auth.session));
      return { data: { subscription: { unsubscribe: () => auth.listeners.delete(listener) } } };
    },
    async getSession() {
      return { data: { session: auth.session } };
    },
    async signInWithPassword({ email, password }) {
      auth.signIns.push({ email, password });
      const account = auth.accounts[email];
      if (!account || account.password !== password) return { error: { code: 'invalid_credentials', status: 400 } };
      act(() => tell('SIGNED_IN', sessionFor(account.token)));
      return { error: null };
    },
    async signOut() {
      auth.signOuts += 1;
      act(() => tell('SIGNED_OUT', null));
      return { error: null };
    },
  },
};

// ---------------------------------------------------------------------------
// The API: answers requests from a table of routes
// ---------------------------------------------------------------------------
/** One recorded request: { method, path (without /api/v1), query, body, token }. */
export const requests = [];

const reply = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export const apiError = (status, code, message, details) => ({ status, error: { code, message, details } });

/**
 * Stubs fetch. `answers` maps "METHOD /path" to the response's data, or to a
 * function of the request; apiError() makes it fail, and { data, meta, status }
 * gives the whole response.
 */
export function stubApi(answers) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init = {}) => {
      const { pathname, searchParams } = new URL(url);
      const request = {
        method: init.method ?? 'GET',
        path: pathname.replace(/^.*\/api\/v1/, ''),
        query: Object.fromEntries(searchParams),
        body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
        token: /^Bearer (.+)$/.exec(init.headers?.Authorization ?? '')?.[1],
      };
      requests.push(request);
      const answer = answers[`${request.method} ${request.path}`];
      if (answer === undefined) return reply(404, { error: { code: 'NOT_FOUND', message: `No test answer for ${request.method} ${request.path}` } });
      const result = typeof answer === 'function' ? answer(request) : answer;
      if (result?.error) return reply(result.status, { error: result.error });
      if (result && Object.hasOwn(result, 'data')) return reply(result.status ?? 200, { data: result.data, meta: result.meta });
      return reply(200, { data: result });
    }),
  );
}

/** Recorded requests to a path, such as sent('PATCH', '/admin/programs/p1'). */
export const sent = (method, path) => requests.filter((request) => request.method === method && request.path === path);

// ---------------------------------------------------------------------------
// People and pages
// ---------------------------------------------------------------------------
const NOTHING_ALLOWED = {
  edit_academic_content: false,
  review_submissions: false,
  manage_site_content: false,
  manage_departments: false,
  verify_documents: false,
  triage_feedback: false,
  view_audit_log: false,
  manage_users: false,
  manage_settings: false,
};
const DEPARTMENT = { id: 'dep-a', code: 'CSD', name: 'Computer Studies Department' };

const person = (values, allowed) => ({
  is_active: true,
  must_change_password: false,
  department: null,
  department_id: null,
  permissions: { ...NOTHING_ALLOWED, ...Object.fromEntries(allowed.map((name) => [name, true])) },
  ...values,
});

export const rep = person(
  { id: 'rep-1', full_name: 'Rosa Rep', email: 'rosa@example.edu', role: 'department_rep', department_id: DEPARTMENT.id, department: DEPARTMENT },
  ['edit_academic_content'],
);
export const contentAdmin = person({ id: 'admin-1', full_name: 'Carla Admin', email: 'carla@example.edu', role: 'content_admin' }, [
  'edit_academic_content',
  'review_submissions',
  'manage_site_content',
  'manage_departments',
  'verify_documents',
  'triage_feedback',
  'view_audit_log',
]);
export const systemAdmin = person({ id: 'sys-1', full_name: 'Sam System', email: 'sam@example.edu', role: 'system_admin' }, [
  'manage_departments',
  'triage_feedback',
  'view_audit_log',
  'manage_users',
  'manage_settings',
]);

const COUNTS = {
  programs: 1,
  active_programs: 1,
  subjects: 1,
  published_curricula: 0,
  draft_curricula: 0,
  pending_submissions: 0,
  rejected_submissions: 0,
  pending_feedback: 0,
  pending_documents: 0,
  staff_accounts: 3,
};

/** Answers every staff page needs, for a signed-in person. */
export const basics = (me, counts = {}) => ({
  'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: false },
  'GET /admin/me': me,
  'GET /admin/dashboard': { counts: { ...COUNTS, ...counts }, recent_reviews: [], permissions: me.permissions },
  'GET /admin/departments': [{ ...DEPARTMENT, is_active: true }],
  'GET /admin/programs': [{ id: 'prog-1', program_code: 'BSIT', program_name: 'Information Technology', status: 'active' }],
});

/** Opens a page of the app at an address. */
export function open(path) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient };
}

/** Opens a staff page as someone who is signed in already. */
export function openAs(me, path, answers = {}, counts = {}) {
  auth.session = sessionFor(`token-${me.id}`);
  stubApi({ ...basics(me, counts), ...answers });
  return open(path);
}

/** Answers the question in front of the page with one of its buttons. */
export async function answer(name) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name }));
}

/** Back to nobody signed in and nothing recorded; call between tests. */
export function resetStaff() {
  auth.session = null;
  auth.listeners.clear();
  auth.accounts = {};
  auth.signIns = [];
  auth.signOuts = 0;
  requests.length = 0;
  vi.unstubAllGlobals();
}
