import { Router } from 'express';
import { z } from 'zod';
import { AppError, badRequest, forbidden, fromAuthError, fromDbError } from '../../lib/errors.js';
import { pageMeta, pageRange, send, unwrap, unwrapOne } from '../../lib/http.js';
import { orIlike, staffNames } from '../../lib/query.js';
import { ROLES, isRep } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { booleanQuery, dateTime, idParams, pagination, searchTerm, text, uuid } from '../../validators/common.js';
import {
  STAFF_ROLES,
  feedbackUpdate,
  passwordChange,
  passwordReset,
  sampleVerifyBody,
  settingsUpdate,
  userCreate,
  userUpdate,
} from '../../validators/site.js';
import { contentAdminOnly, definedOnly, loadOne, rpc, systemAdminOnly } from './helpers.js';

const PROFILE_SELECT =
  'id, full_name, email, role, department_id, is_active, must_change_password, created_at, updated_at, ' +
  'department:departments!department_id(id, code, name)';

/** What the signed-in staff member may do; the admin portal shapes its menus with this. */
export function permissionsFor(staff) {
  const rep = staff.role === ROLES.DEPARTMENT_REP;
  const content = staff.role === ROLES.CONTENT_ADMIN;
  const system = staff.role === ROLES.SYSTEM_ADMIN;
  return {
    edit_academic_content: rep || content,
    review_submissions: content,
    manage_site_content: content,
    manage_departments: content || system,
    verify_documents: content,
    triage_feedback: content || system,
    view_audit_log: content || system,
    manage_users: system,
    manage_settings: system,
  };
}

/** Recorded in the profile so that the audit trail shows it. */
const passwordChanged = (mustChange) => ({ must_change_password: mustChange, password_changed_at: new Date().toISOString() });

// ------------------------------------------------------------------ the signed-in staff member
export function meRoutes({ ai }) {
  const router = Router();
  // `ai`: whether this server has a key for Gemini, for the pages that use it.
  const describe = (staff) => ({ ...staff, permissions: permissionsFor(staff), features: { ai: ai.ready } });

  router.get('/me', (req, res) => {
    send(res, describe(req.staff));
  });

  router.patch('/me', validate({ body: z.object({ full_name: text('Full name', 2, 120) }) }), async (req, res) => {
    const updated = unwrap(
      await req.db.from('profiles').update({ full_name: req.valid.body.full_name }).eq('id', req.staff.id).select(PROFILE_SELECT).single(),
    );
    send(res, describe(updated));
  });

  router.post('/me/password', validate({ body: passwordChange }), async (req, res) => {
    const { error } = await req.db.auth.admin.updateUserById(req.staff.id, { password: req.valid.body.password });
    if (error) throw fromAuthError(error, 'Your password could not be changed. Please try again.');
    unwrap(await req.db.from('profiles').update(passwordChanged(false)).eq('id', req.staff.id));
    send(res, { changed: true }, { message: 'Password changed.' });
  });

  return router;
}

export function dashboardRoutes() {
  const router = Router();
  router.get('/dashboard', async (req, res) => {
    const departmentId = isRep(req.staff) ? req.staff.department_id : null;
    let recent = req.db
      .from('review_requests')
      .select('id, entity_type, entity_id, change_type, entity_label, status, submitted_by, submitted_at, updated_at, is_sample')
      .order('updated_at', { ascending: false })
      .limit(8);
    if (departmentId) recent = recent.eq('department_id', departmentId);
    const [counts, rows] = await Promise.all([
      rpc(req.db, 'admin_dashboard_counts', { p_department_id: departmentId }),
      recent.then(unwrap),
    ]);
    const names = await staffNames(req.db, rows.map((row) => row.submitted_by));
    send(res, {
      counts,
      recent_reviews: rows.map((row) => ({ ...row, submitted_by_name: names.get(row.submitted_by) ?? null })),
      permissions: permissionsFor(req.staff),
    });
  });
  return router;
}

// ------------------------------------------------------------------ feedback triage (MOD-011)
export function feedbackRoutes() {
  const router = Router();
  const statuses = ['pending', 'reviewed', 'resolved', 'rejected'];

  router.get(
    '/',
    validate({
      query: pagination.extend({
        status: z.enum(statuses).optional(),
        target_type: z.enum(['program', 'subject', 'curriculum', 'department', 'career', 'page', 'other']).optional(),
      }),
    }),
    async (req, res) => {
      const filters = req.valid.query;
      let query = req.db.from('feedback').select('*', { count: 'exact' }).order('created_at', { ascending: false });
      if (filters.status) query = query.eq('status', filters.status);
      if (filters.target_type) query = query.eq('target_type', filters.target_type);
      const [from, to] = pageRange(filters);
      const result = await query.range(from, to);
      const rows = unwrap(result);
      const names = await staffNames(req.db, rows.map((row) => row.reviewed_by));
      send(
        res,
        rows.map((row) => ({ ...row, reviewed_by_name: names.get(row.reviewed_by) ?? null })),
        pageMeta(filters, result.count),
      );
    },
  );

  router.patch('/:id', validate({ params: idParams, body: feedbackUpdate }), async (req, res) => {
    const changes = definedOnly(req.valid.body);
    if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
    const existing = await loadOne(req.db, 'feedback', 'id, status', req.valid.params.id, 'Feedback');
    const values = { ...changes, updated_by: req.staff.id };
    if (changes.status && changes.status !== existing.status) {
      values.reviewed_by = changes.status === 'pending' ? null : req.staff.id;
      values.reviewed_at = changes.status === 'pending' ? null : new Date().toISOString();
    }
    send(res, unwrap(await req.db.from('feedback').update(values).eq('id', existing.id).select('*').single()));
  });

  return router;
}

// ------------------------------------------------------------------ staff accounts (system administrator)
export function userRoutes() {
  const router = Router();
  router.use(systemAdminOnly);

  router.get(
    '/',
    validate({
      query: z.object({
        q: searchTerm.optional(),
        role: z.enum([...STAFF_ROLES, 'none']).optional(),
        is_active: booleanQuery.optional(),
      }),
    }),
    async (req, res) => {
      const filters = req.valid.query;
      let query = req.db.from('profiles').select(PROFILE_SELECT).order('full_name', { nullsFirst: false }).order('email');
      if (filters.role === 'none') query = query.is('role', null);
      else if (filters.role) query = query.eq('role', filters.role);
      if (filters.is_active !== undefined) query = query.eq('is_active', filters.is_active);
      if (filters.q) query = query.or(orIlike(['full_name', 'email'], filters.q));
      send(res, unwrap(await query));
    },
  );

  router.post('/', validate({ body: userCreate }), async (req, res) => {
    const { email, full_name: fullName, role, department_id: departmentId, temporary_password: password } = req.valid.body;
    const { data, error } = await req.db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error || !data?.user) throw fromAuthError(error, 'The account could not be created. Please try again.');

    const result = await req.db
      .from('profiles')
      .update({ full_name: fullName, role, department_id: departmentId, is_active: true, must_change_password: true })
      .eq('id', data.user.id)
      .select(PROFILE_SELECT)
      .single();
    if (result.error) {
      // Do not leave a sign-in without a usable staff profile behind.
      await req.db.auth.admin.deleteUser(data.user.id);
      throw fromDbError(result.error);
    }
    send(res, result.data, { message: 'Account created. Share the temporary password privately; it must be changed at first sign-in.' }, 201);
  });

  router.patch('/:id', validate({ params: idParams, body: userUpdate }), async (req, res) => {
    const changes = definedOnly(req.valid.body);
    if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
    const account = await loadOne(req.db, 'profiles', 'id, role, department_id, is_active', req.valid.params.id, 'Account');
    if (account.id === req.staff.id && ((changes.role && changes.role !== account.role) || changes.is_active === false)) {
      throw forbidden('You cannot change your own role or deactivate your own account.');
    }
    // The database also checks that representatives keep a department and
    // that the last active system administrator is never removed.
    const updated = unwrap(await req.db.from('profiles').update(changes).eq('id', account.id).select(PROFILE_SELECT).single());
    send(res, updated);
  });

  router.post('/:id/reset-password', validate({ params: idParams, body: passwordReset }), async (req, res) => {
    const account = await loadOne(req.db, 'profiles', 'id', req.valid.params.id, 'Account');
    const { error } = await req.db.auth.admin.updateUserById(account.id, { password: req.valid.body.temporary_password });
    if (error) throw fromAuthError(error, 'The password could not be reset. Please try again.');
    unwrap(await req.db.from('profiles').update(passwordChanged(true)).eq('id', account.id));
    send(res, { reset: true }, { message: 'Temporary password set. It must be changed at the next sign-in.' });
  });

  return router;
}

// ------------------------------------------------------------------ audit trail
/**
 * How each audited table names a record for people: the column, and where to
 * look it up when the entry itself does not include it.
 */
const RECORD_NAMES = {
  programs: 'program_code',
  subjects: 'subject_code',
  curriculum_versions: 'version_name',
  career_pathways: 'career_title',
  review_requests: 'entity_label',
  departments: 'name',
  announcements: 'title',
  faqs: 'question',
  glossary_terms: 'term',
  external_links: 'label',
  campus_offices: 'name',
  academic_documents: 'title',
  profiles: 'email',
  feedback: 'target_label',
  interest_categories: 'name',
  assessment_questions: 'prompt',
  assessment_options: 'label',
};

/**
 * Names of the records in a page of audit entries, by entry id. An update
 * only stores the fields that changed, so its record's name is looked up.
 */
async function recordNames(db, entries) {
  const names = new Map();
  const missing = new Map(); // table → Map(record id → entry ids)
  for (const entry of entries) {
    const column = RECORD_NAMES[entry.entity_type];
    if (!column) continue;
    const stored = entry.new_values?.[column] ?? entry.old_values?.[column];
    if (stored) {
      names.set(entry.id, stored);
    } else if (entry.entity_id) {
      const records = missing.get(entry.entity_type) ?? new Map();
      records.set(entry.entity_id, [...(records.get(entry.entity_id) ?? []), entry.id]);
      missing.set(entry.entity_type, records);
    }
  }
  await Promise.all(
    [...missing].map(async ([table, records]) => {
      const column = RECORD_NAMES[table];
      const { data } = await db.from(table).select(`id, ${column}`).in('id', [...records.keys()]);
      for (const record of data ?? []) {
        for (const entryId of records.get(record.id) ?? []) names.set(entryId, record[column]);
      }
    }),
  );
  return names;
}

export function auditRoutes() {
  const router = Router();
  const IGNORED = new Set(['updated_at', 'updated_by']);

  router.get(
    '/',
    validate({
      query: pagination.extend({
        entity_type: z.string().regex(/^[a-z_]{2,40}$/).optional(),
        entity_id: uuid.optional(),
        user_id: uuid.optional(),
        action: z.string().trim().max(40).optional(),
        from: dateTime.optional(),
        to: dateTime.optional(),
        page_size: z.coerce.number().int().min(1).max(100).default(50),
      }),
    }),
    async (req, res) => {
      const filters = req.valid.query;
      let query = req.db
        .from('audit_logs')
        .select('id, user_id, action, entity_type, entity_id, old_values, new_values, created_at', { count: 'exact' })
        .order('created_at', { ascending: false });
      if (filters.entity_type) query = query.eq('entity_type', filters.entity_type);
      if (filters.entity_id) query = query.eq('entity_id', filters.entity_id);
      if (filters.user_id) query = query.eq('user_id', filters.user_id);
      if (filters.action) query = query.eq('action', filters.action);
      if (filters.from) query = query.gte('created_at', filters.from);
      if (filters.to) query = query.lte('created_at', filters.to);
      const [from, to] = pageRange(filters);
      const result = await query.range(from, to);
      const rows = unwrap(result);
      const [people, records] = await Promise.all([staffNames(req.db, rows.map((row) => row.user_id)), recordNames(req.db, rows)]);
      send(
        res,
        rows.map(({ old_values: before, new_values: after, ...row }) => ({
          ...row,
          user_name: row.user_id ? (people.get(row.user_id) ?? 'Staff member') : 'System',
          label: records.get(row.id) ?? null,
          changed_fields:
            before && after
              ? Object.keys(after).filter((key) => !IGNORED.has(key) && JSON.stringify(after[key]) !== JSON.stringify(before[key]))
              : [],
        })),
        pageMeta(filters, result.count),
      );
    },
  );

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const entry = unwrapOne(await req.db.from('audit_logs').select('*').eq('id', req.valid.params.id).maybeSingle(), 'Audit entry');
    const names = await staffNames(req.db, [entry.user_id]);
    send(res, { ...entry, user_name: entry.user_id ? (names.get(entry.user_id) ?? 'Staff member') : 'System' });
  });

  return router;
}

// ------------------------------------------------------------------ site settings
export function settingsRoutes() {
  const router = Router();
  router.get('/', async (req, res) => {
    send(res, unwrapOne(await req.db.from('site_settings').select('*').eq('id', 1).maybeSingle(), 'Site settings'));
  });
  router.patch('/', systemAdminOnly, validate({ body: settingsUpdate }), async (req, res) => {
    const changes = definedOnly(req.valid.body);
    if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
    send(res, unwrap(await req.db.from('site_settings').update({ ...changes, updated_by: req.staff.id }).eq('id', 1).select('*').single()));
  });
  return router;
}

// ------------------------------------------------------------------ sample data
const SAMPLE_TABLES = {
  departments: { label: 'Departments', columns: 'id, code, name', describe: (row) => `${row.code} · ${row.name}` },
  programs: { label: 'Programs', columns: 'id, program_code, program_name, status', describe: (row) => `${row.program_code} · ${row.program_name}` },
  subjects: { label: 'Subjects', columns: 'id, subject_code, subject_name, status', describe: (row) => `${row.subject_code} · ${row.subject_name}` },
  curriculum_versions: {
    label: 'Curriculum versions',
    columns: 'id, version_name, status, program:programs!program_id(program_code)',
    describe: (row) => `${row.program?.program_code ?? ''} · ${row.version_name}`,
  },
  career_pathways: { label: 'Career pathways', columns: 'id, career_title, status', describe: (row) => row.career_title },
  announcements: { label: 'Announcements', columns: 'id, title, status', describe: (row) => row.title },
  campus_offices: { label: 'Offices and facilities', columns: 'id, name, is_published', describe: (row) => row.name },
  faqs: { label: 'Frequently asked questions', columns: 'id, question, is_published', describe: (row) => row.question },
  glossary_terms: { label: 'Glossary terms', columns: 'id, term, is_published', describe: (row) => row.term },
  external_links: { label: 'Links', columns: 'id, label, is_published', describe: (row) => row.label },
};

export function sampleDataRoutes() {
  const router = Router();

  router.get('/', async (req, res) => {
    const tables = await Promise.all(
      Object.entries(SAMPLE_TABLES).map(async ([table, info]) => {
        const result = await req.db.from(table).select(info.columns, { count: 'exact' }).eq('is_sample', true).limit(300);
        return {
          table,
          label: info.label,
          count: result.count ?? 0,
          items: unwrap(result).map((row) => ({
            id: row.id,
            label: info.describe(row),
            status: row.status ?? (row.is_published === undefined ? null : row.is_published ? 'published' : 'hidden'),
          })),
        };
      }),
    );
    const sample = await rpc(req.db, 'site_has_sample_data', {});
    send(res, { has_sample_data: Boolean(sample), tables });
  });

  // Marks one record as checked against official sources (no longer sample).
  router.post('/verify', contentAdminOnly, validate({ body: sampleVerifyBody }), async (req, res) => {
    const { table, id } = req.valid.body;
    const updated = unwrap(
      await req.db.from(table).update({ is_sample: false, updated_by: req.staff.id }).eq('id', id).eq('is_sample', true).select('id'),
    );
    if (updated.length === 0) throw new AppError(404, 'NOT_FOUND', 'No sample record with this id.');
    send(res, { id, table, is_sample: false }, { message: 'Marked as verified official information.' });
  });

  return router;
}

