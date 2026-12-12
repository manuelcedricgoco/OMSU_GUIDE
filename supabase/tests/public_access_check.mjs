/**
 * OMSU-GUIDE · What can a stranger do with the public key?
 *
 * The publishable key ships inside the website, so anyone can call Supabase
 * with it. This checks, against the real project, that it only opens published
 * information. It reads backend/.env and needs no secret key:
 *
 *   node supabase/tests/public_access_check.mjs
 *
 * Nothing is changed: the writes name a record that does not exist, so even a
 * write that was wrongly allowed would affect no rows.
 */
import { readFileSync } from 'node:fs';

const env = Object.fromEntries(
  readFileSync(new URL('../../backend/.env', import.meta.url), 'utf8')
    .split(/\r?\n/)
    .map((line) => line.match(/^([A-Z_]+)=(.*)$/))
    .filter(Boolean)
    .map(([, name, value]) => [name, value.trim()]),
);
const base = env.SUPABASE_URL;
const key = env.SUPABASE_PUBLISHABLE_KEY;
const nobody = '00000000-0000-0000-0000-000000000000';

let failures = 0;
function check(name, ok, detail) {
  if (!ok) failures += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${ok ? '' : `  (${detail})`}`);
}

async function call(path, { method = 'GET', body, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { apikey: key, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Some answers have no JSON body.
  }
  return { status: response.status, data, code: data?.code, text: text.slice(0, 120) };
}

// PostgreSQL's "permission denied". Anything else means the request got further than it should.
const refused = (result) => result.code === '42501';

const open = [
  'departments', 'programs', 'curriculum_versions', 'subjects', 'curriculum_subjects', 'subject_prerequisites',
  'career_pathways', 'announcements', 'academic_documents', 'glossary_terms', 'faqs', 'external_links',
  'campus_offices', 'site_settings', 'interest_categories', 'assessment_questions', 'assessment_options',
  'assessment_option_weights', 'program_interest_categories',
];
const closed = [
  'profiles', 'feedback', 'audit_logs', 'review_requests', 'knowledge_chunks', 'document_texts', 'curriculum_extractions',
];
// The column that names a row, where it is not id.
const KEY_COLUMNS = {
  assessment_option_weights: 'option_id',
  program_interest_categories: 'program_id',
  knowledge_chunks: 'source_key',
  document_texts: 'document_id',
};

console.log('\nPublished information can be read');
for (const table of ['programs', 'subjects', 'curriculum_versions', 'site_settings']) {
  const result = await call(`/rest/v1/${table}?select=*&limit=1`);
  check(table, result.status === 200 && result.data.length === 1, `${result.status} ${result.text}`);
}

console.log('\nUnpublished information cannot');
for (const [name, query] of [
  ['draft and archived programs', 'programs?status=neq.active'],
  ['draft subjects', 'subjects?status=neq.published'],
  ['curricula that are not published or archived', 'curriculum_versions?status=not.in.(published,archived)'],
  ['draft careers', 'career_pathways?status=neq.published'],
  ['draft announcements', 'announcements?status=neq.published'],
  ['documents that are unverified or private', 'academic_documents?or=(verification_status.neq.verified,is_public.is.false)'],
  ['hidden questions', 'faqs?is_published=is.false'],
]) {
  const result = await call(`/rest/v1/${query}&select=id`);
  check(name, result.status === 200 && result.data.length === 0, `${result.status} ${result.text}`);
}

console.log('\nPrivate tables cannot be read');
for (const table of closed) {
  const result = await call(`/rest/v1/${table}?select=*&limit=1`);
  check(table, refused(result), `${result.status} ${result.text}`);
}

console.log('\nNo table can be written to');
for (const table of [...open, ...closed]) {
  const column = KEY_COLUMNS[table] ?? 'id';
  const where = table === 'site_settings' ? 'platform_name=eq.nobody' : `${column}=eq.${nobody}`;
  const results = {
    add: await call(`/rest/v1/${table}`, { method: 'POST', body: {} }),
    change: await call(`/rest/v1/${table}?${where}`, { method: 'PATCH', body: { [column]: nobody } }),
    delete: await call(`/rest/v1/${table}?${where}`, { method: 'DELETE' }),
  };
  const allowed = Object.entries(results).filter(([, result]) => !refused(result));
  check(table, allowed.length === 0, allowed.map(([name, result]) => `${name}: ${result.status} ${result.text}`).join('; '));
}

console.log('\nReview decisions and other staff actions cannot be made directly');
const workflow = [
  'wf_submit', 'wf_start_review', 'wf_approve', 'wf_reject', 'wf_publish', 'wf_withdraw', 'wf_archive', 'wf_restore',
  'clone_curriculum_version', 'apply_curriculum_extraction', 'match_knowledge',
];
for (const name of workflow) {
  const result = await call(`/rest/v1/rpc/${name}`, { method: 'POST', body: {} });
  // PGRST202: the function is not offered to this key at all.
  check(name, refused(result) || result.code === 'PGRST202', `${result.status} ${result.text}`);
}

console.log('\nStored documents are private');
{
  const list = await call('/storage/v1/object/list/academic-documents', { method: 'POST', body: { prefix: '', limit: 1 } });
  check('listing files', !Array.isArray(list.data) || list.data.length === 0, `${list.status} ${list.text}`);
  const bucket = await call('/storage/v1/bucket/academic-documents');
  check('reading the bucket', bucket.status >= 400, `${bucket.status} ${bucket.text}`);
  const direct = await call('/storage/v1/object/public/academic-documents/anything.pdf');
  check('opening a file by its address', direct.status >= 400, `${direct.status} ${direct.text}`);
  const signed = await call('/storage/v1/object/sign/academic-documents/anything.pdf', { method: 'POST', body: { expiresIn: 60 } });
  check('making a download link', signed.status >= 400, `${signed.status} ${signed.text}`);
}

console.log('\nAccounts');
{
  const users = await call('/auth/v1/admin/users');
  check('listing accounts', users.status === 401 || users.status === 403, `${users.status} ${users.text}`);
  const settings = await call('/auth/v1/settings');
  if (settings.data?.disable_signup) {
    check('strangers cannot sign up', true);
  } else {
    console.log('note  Anyone can sign up. They get no role and no access, but turn it off anyway:');
    console.log('      Supabase dashboard, Authentication, Sign In / Providers, "Allow new users to sign up".');
  }
}

console.log(failures === 0 ? '\nEverything is closed that should be.' : `\n${failures} check(s) failed.`);
process.exitCode = failures === 0 ? 0 : 1;
