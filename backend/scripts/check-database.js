/**
 * Runs every read the API makes against the real database.
 *
 *   npm run check:database     (uses backend/.env)
 *
 * The tests use a stand-in database, which cannot notice a misspelled column
 * or a join the real one refuses. Run this after changing a query or adding a
 * migration.
 *
 * It changes nothing: a request to Supabase that could write is refused before
 * it leaves. Staff pages are read as a made-up member of each role, so no
 * staff account is needed.
 */
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { createSupabaseServices } from '../src/config/supabase.js';

// Database functions that only read. (Supabase calls every function with POST.)
const READING_FUNCTIONS = /\/rpc\/(admin_dashboard_counts|site_has_sample_data|search_public)$/;
const REFUSAL = 'Refused: this check only reads';

const ROLES = ['department_rep', 'content_admin', 'system_admin'];
const STAFF_PAGES = ['/me', '/dashboard', '/assessment', '/settings', '/sample-data'];
// Each staff list, with the filters its page offers.
const STAFF_LISTS = {
  '/departments': ['q=a', 'is_active=true'],
  '/programs': ['q=a', 'status=active', 'department_id={department}'],
  '/subjects': ['q=a', 'status=published', 'category=major', 'department_id={department}', 'shared=true', 'page=2'],
  '/careers': ['q=a', 'status=published', 'program_id={program}'],
  '/curricula': ['status=published', 'program_id={program}'],
  '/documents': ['q=a', 'status=verified', 'document_type=curriculum', 'program_id={program}', 'department_id={department}'],
  '/reviews': ['status=submitted,under_review,approved', 'entity_type=program'],
  '/announcements': ['q=a', 'status=published', 'category=general'],
  '/faqs': ['q=a', 'category=general', 'is_published=true'],
  '/glossary': ['q=a', 'is_published=true'],
  '/links': ['q=a', 'is_published=true'],
  '/directory': ['q=a', 'office_type=office', 'department_id={department}', 'is_published=true'],
  '/feedback': ['status=pending'],
  '/users': ['q=a', 'role=content_admin'],
  '/audit-logs': ['entity_type=programs', 'action=create', 'from=2026-01-01T00:00:00.000Z&to=2026-12-31T00:00:00.000Z', 'page=2'],
};
const LIMITED_TO = {
  '/feedback': ['content_admin', 'system_admin'],
  '/audit-logs': ['content_admin', 'system_admin'],
  '/users': ['system_admin'],
};
const LIST_ONLY = ['/feedback', '/users'];

function stop(message) {
  console.error(message);
  process.exit(1);
}

// ------------------------------------------------------------- nothing may write
const sendRequest = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const { pathname } = new URL(input?.url ?? input);
  const method = (init.method ?? input?.method ?? 'GET').toUpperCase();
  const reads = ['GET', 'HEAD'].includes(method) || (method === 'POST' && READING_FUNCTIONS.test(pathname));
  if (!reads) throw new Error(`${REFUSAL} (${method} ${pathname})`);
  return sendRequest(input, init);
};

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch {
  // No .env file: rely on the environment.
}
const config = loadConfig();
if (!config.supabase.secretKey) stop('Add SUPABASE_SECRET_KEY to backend/.env first.');
const real = createSupabaseServices(config);

// Try the guard before relying on it. (The database would refuse an empty row anyway.)
const attempt = await real.serviceAs().from('feedback').insert({});
if (!attempt.error?.message.includes(REFUSAL)) stop('The read-only guard is not working, so nothing was checked.');
if ((await real.verifyAccessToken('not-a-real-token')) !== null) stop('A made-up access token was accepted.');

// ----------------------------------------------------- made-up staff, real queries
const { data: programs, error } = await real.publicDb
  .from('programs')
  .select('id, department:departments!department_id(id, code, name)')
  .order('program_code')
  .limit(1);
if (error) stop(`The database could not be read: ${error.message}`);
const [example] = programs;

const people = new Map(
  ROLES.map((role) => {
    const department = role === 'department_rep' ? (example?.department ?? null) : null;
    return [
      role,
      {
        id: randomUUID(),
        full_name: 'Database check',
        email: 'check@example.com',
        role,
        department,
        department_id: department?.id ?? null,
        is_active: true,
        must_change_password: false,
      },
    ];
  }),
);

/** The real client. Only the made-up person's own profile, which is not there, is filled in after the real lookup. */
function clientFor(person) {
  const client = real.serviceAs(person.id);
  const from = client.from.bind(client);
  client.from = (table) => {
    const query = from(table);
    if (table !== 'profiles') return query;
    const select = query.select.bind(query);
    query.select = (...args) => {
      const request = select(...args);
      const lookUp = request.maybeSingle.bind(request);
      request.maybeSingle = async () => {
        const result = await lookUp();
        return result.error || result.data ? result : { ...result, data: person };
      };
      return request;
    };
    return query;
  };
  return client;
}
const clients = new Map([...people.values()].map((person) => [person.id, clientFor(person)]));

// Why a request failed, by address: the API only tells visitors that it did.
const causes = new Map();
const app = createApp({
  config,
  services: {
    ...real,
    verifyAccessToken: async (token) => people.get(token) ?? null,
    serviceAs: (id) => clients.get(id) ?? real.serviceAs(id),
  },
  logger: pino(
    { level: 'error' },
    {
      write(line) {
        const { req, err } = JSON.parse(line);
        if (req?.url && err?.message && !causes.has(req.url)) causes.set(req.url, err.cause?.message ?? err.message);
      },
    },
  ),
  rateLimits: { api: 100_000, admin: 100_000, search: 100_000, assessment: 100_000 },
});
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/api/v1`;

// ------------------------------------------------------------------- the checks
const problems = [];
let count = 0;

async function read(path, { as, expect = [200], body } = {}) {
  count += 1;
  const response = await sendRequest(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(as && { Authorization: `Bearer ${as}` }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const answer = await response.json().catch(() => ({}));
  if (!expect.includes(response.status)) {
    const reason = causes.get(`/api/v1${path}`) ?? answer.error?.message ?? '';
    problems.push(`${path}${as ? ` as ${as}` : ''}: ${response.status} ${reason}`);
  }
  return answer.data;
}

async function checkPublicPages() {
  const list = (await read('/programs')) ?? [];
  for (const { program_code: code } of list) {
    const path = `/programs/${encodeURIComponent(code)}`;
    const program = await read(path);
    for (const version of program?.curriculum_versions ?? []) await read(`${path}/curriculum?version=${version.id}`);
    // A program may not have a published curriculum yet.
    await read(`${path}/curriculum`, { expect: [200, 404] });
    await read(`/careers?program=${encodeURIComponent(code)}`);
  }
  if (list.length > 1) {
    await read(`/compare?programs=${list.slice(0, 3).map((program) => encodeURIComponent(program.program_code)).join(',')}`);
  }
  for (const { code } of (await read('/departments')) ?? []) {
    await read(`/departments/${code}`);
    await read(`/programs?department=${code}`);
    await read(`/subjects?department=${code}`);
  }
  for (const { id } of ((await read('/subjects')) ?? []).slice(0, 5)) await read(`/subjects/${id}`);

  const others = [
    '/site', '/home', '/programs?q=a', '/subjects?q=a&category=major&page=1', '/careers', '/careers?q=a', '/curricula',
    '/search?q=program', '/announcements', '/announcements?category=general', '/faqs', '/faqs?category=general',
    '/glossary', '/links', '/directory',
  ];
  for (const path of others) await read(path);

  const { questions = [] } = (await read('/assessment')) ?? {};
  if (questions.length) {
    const answers = questions.map((question) => ({ question_id: question.id, option_ids: [question.options[0].id] }));
    await read('/assessment/results', { body: { answers } });
  }
}

async function checkStaffPages(role) {
  const fill = (filter) => filter.replace('{program}', example?.id ?? randomUUID()).replace('{department}', example?.department?.id ?? randomUUID());
  for (const path of STAFF_PAGES) await read(`/admin${path}`, { as: role });
  for (const [path, filters] of Object.entries(STAFF_LISTS)) {
    const allowed = !LIMITED_TO[path] || LIMITED_TO[path].includes(role);
    const options = { as: role, expect: [allowed ? 200 : 403] };
    const rows = (await read(`/admin${path}`, options)) ?? [];
    for (const filter of filters) await read(`/admin${path}?${fill(filter)}`, options);
    if (LIST_ONLY.includes(path)) continue;
    for (const { id } of rows.slice(0, 3)) {
      // Representatives may be refused a record that another department owns.
      await read(`/admin${path}/${id}`, { as: role, expect: role === 'department_rep' ? [200, 403] : [200] });
    }
  }
}

await Promise.all([checkPublicPages(), ...ROLES.map(checkStaffPages)]);
server.close();

if (problems.length) stop(`${problems.length} of ${count} reads failed:\n  ${problems.join('\n  ')}`);
console.log(`All ${count} reads worked.`);
process.exit(0);
