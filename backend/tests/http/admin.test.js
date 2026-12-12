import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { DEPARTMENT_A, DEPARTMENT_B, buildTestApp, filterValue, staffProfile, upTo1000 } from '../helpers/fakeSupabase.js';

const rep = staffProfile({ role: 'department_rep', department_id: DEPARTMENT_A, full_name: 'Rep A' });
const contentAdmin = staffProfile({ role: 'content_admin', full_name: 'Content Admin' });
const systemAdmin = staffProfile({ role: 'system_admin', full_name: 'System Admin' });
const newcomer = staffProfile({ role: 'department_rep', department_id: DEPARTMENT_A, must_change_password: true });
const inactive = staffProfile({ role: 'content_admin', is_active: false });
const staff = { rep, admin: contentAdmin, sys: systemAdmin, newcomer, inactive };

const PROGRAM_ID = '33333333-3333-4333-8333-333333333333';
const REQUEST_ID = '77777777-7777-4777-8777-777777777777';
const VERSION_ID = '44444444-4444-4444-8444-444444444444';
const DOCUMENT_ID = '66666666-6666-4666-8666-666666666666';

const as = (token) => ({ Authorization: `Bearer ${token}` });

const publishedProgram = {
  id: PROGRAM_ID,
  department_id: DEPARTMENT_A,
  program_code: 'BSIT',
  program_name: 'Bachelor of Science in Information Technology',
  overview: 'Old overview',
  skills: ['Programming'],
  duration_years: 4,
  status: 'active',
};

describe('staff sign-in', () => {
  it('needs an access token', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app).get('/api/v1/admin/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('refuses unknown or expired tokens', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app).get('/api/v1/admin/me').set(as('expired'));
    expect(res.status).toBe(401);
  });

  it('refuses inactive accounts', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app).get('/api/v1/admin/me').set(as('inactive'));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('returns the profile with permissions and records the actor for the audit trail', async () => {
    const { app, actors } = buildTestApp({ staff });
    const res = await request(app).get('/api/v1/admin/me').set(as('rep'));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: rep.id, role: 'department_rep' });
    expect(res.body.data.permissions).toMatchObject({ edit_academic_content: true, review_submissions: false, manage_users: false });
    expect(actors).toContain(rep.id);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('allows only the password change while a temporary password is in use', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    const blocked = await request(app).get('/api/v1/admin/programs').set(as('newcomer'));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const changed = await request(app).post('/api/v1/admin/me/password').set(as('newcomer')).send({ password: 'NewPassword2026' });
    expect(changed.status).toBe(200);
    expect(serviceDb.authCalls[0]).toEqual({ op: 'updateUserById', id: newcomer.id, attributes: { password: 'NewPassword2026' } });
    const update = serviceDb.queries('profiles', 'update')[0];
    expect(update.values).toEqual({ must_change_password: false, password_changed_at: expect.any(String) });
  });

  it('explains that staff features need the secret key', async () => {
    const { app } = buildTestApp({ staff, env: { SUPABASE_SECRET_KEY: '' } });
    const res = await request(app).get('/api/v1/admin/me').set(as('rep'));
    expect(res.status).toBe(503);
  });
});

describe('role checks', () => {
  it('keeps system administrators out of academic content', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app)
      .post('/api/v1/admin/programs')
      .set(as('sys'))
      .send({ department_id: DEPARTMENT_A, program_name: 'New Program', program_code: 'BSNEW' });
    expect(res.status).toBe(403);
  });

  it('keeps representatives inside their department', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    const res = await request(app)
      .post('/api/v1/admin/programs')
      .set(as('rep'))
      .send({ department_id: DEPARTMENT_B, program_name: 'New Program', program_code: 'BSNEW' });
    expect(res.status).toBe(403);
    expect(serviceDb.queries('programs', 'insert')).toHaveLength(0);
  });

  it('creates new programs as drafts', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.on('programs', (query) => ({ data: query.op === 'insert' ? { id: PROGRAM_ID, ...query.values } : [] }));
    const res = await request(app)
      .post('/api/v1/admin/programs')
      .set(as('rep'))
      .send({ department_id: DEPARTMENT_A, program_name: 'New Program', program_code: 'BSNEW', status: 'active' });
    expect(res.status).toBe(201);
    const [insert] = serviceDb.queries('programs', 'insert');
    expect(insert.values).toMatchObject({ status: 'draft', created_by: rep.id, updated_by: rep.id, program_code: 'BSNEW' });
  });

  it('lets only content administrators decide on submissions', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.on('review_requests', () => ({ data: { id: REQUEST_ID, department_id: DEPARTMENT_A, status: 'under_review' } }));
    const byRep = await request(app).post(`/api/v1/admin/reviews/${REQUEST_ID}/approve`).set(as('rep')).send({});
    expect(byRep.status).toBe(403);
    expect(serviceDb.rpcCalls).toHaveLength(0);

    serviceDb.onRpc('wf_approve', () => ({ data: { id: REQUEST_ID, status: 'approved' } }));
    const byAdmin = await request(app).post(`/api/v1/admin/reviews/${REQUEST_ID}/approve`).set(as('admin')).send({ notes: 'Checked.' });
    expect(byAdmin.status).toBe(200);
    expect(serviceDb.rpcCalls).toEqual([{ name: 'wf_approve', params: { p_request_id: REQUEST_ID, p_actor: contentAdmin.id, p_notes: 'Checked.' } }]);
  });

  it('requires correction notes when returning a submission', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app).post(`/api/v1/admin/reviews/${REQUEST_ID}/reject`).set(as('admin')).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('notes');
  });

  it('passes on the workflow rules enforced by the database', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('review_requests', () => ({ data: { id: REQUEST_ID, department_id: DEPARTMENT_A, status: 'submitted' } }))
      .onRpc('wf_start_review', () => ({
        error: { code: 'P0001', hint: 'FORBIDDEN', message: 'You cannot review your own submission.' },
      }));
    const res = await request(app).post(`/api/v1/admin/reviews/${REQUEST_ID}/start`).set(as('admin'));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You cannot review your own submission.');
  });
});

describe('editing published records', () => {
  it('saves edits to a published program as a change request with only the changed fields', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('programs', () => ({ data: publishedProgram }))
      .on('review_requests', (query) =>
        query.op === 'insert' ? { data: { id: REQUEST_ID, ...query.values } } : { data: null },
      );
    const res = await request(app)
      .patch(`/api/v1/admin/programs/${PROGRAM_ID}`)
      .set(as('rep'))
      .send({ overview: 'A clearer overview.', skills: ['Programming'], change_summary: 'Clarified the overview' });

    expect(res.status).toBe(200);
    expect(res.body.meta.mode).toBe('change_request');
    expect(serviceDb.queries('programs', 'update')).toHaveLength(0);
    const [insert] = serviceDb.queries('review_requests', 'insert');
    expect(insert.values).toMatchObject({
      entity_type: 'program',
      entity_id: PROGRAM_ID,
      change_type: 'update',
      status: 'draft',
      proposed_changes: { overview: 'A clearer overview.' },
      base_values: { overview: 'Old overview' },
      summary: 'Clarified the overview',
      department_id: DEPARTMENT_A,
      entity_label: 'BSIT · Bachelor of Science in Information Technology',
      created_by: rep.id,
    });
  });

  it('adds to an existing draft change request instead of opening another', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.on('programs', () => ({ data: publishedProgram })).on('review_requests', (query) => {
      if (query.op === 'select') return { data: { id: REQUEST_ID, status: 'draft', proposed_changes: { duration_years: 5 }, summary: 'Earlier' } };
      return { data: { id: REQUEST_ID, ...query.values } };
    });
    const res = await request(app).patch(`/api/v1/admin/programs/${PROGRAM_ID}`).set(as('rep')).send({ overview: 'Newer overview' });
    expect(res.status).toBe(200);
    const [update] = serviceDb.queries('review_requests', 'update');
    expect(update.values.proposed_changes).toEqual({ duration_years: 5, overview: 'Newer overview' });
    expect(update.values.summary).toBe('Earlier');
    expect(filterValue(update, 'eq', 'status')).toBe('draft');
  });

  it('shows pending changes and who submitted them', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.on('programs', () => ({ data: publishedProgram })).on('review_requests', () => ({
      data: [
        { id: REQUEST_ID, status: 'submitted', change_type: 'update', proposed_changes: { overview: 'New' }, submitted_by: rep.id },
        { id: VERSION_ID, status: 'rejected', review_notes: 'Old reason', decided_by: contentAdmin.id },
      ],
    }));
    const res = await request(app).get(`/api/v1/admin/programs/${PROGRAM_ID}`).set(as('rep'));
    expect(res.status).toBe(200);
    expect(res.body.data.open_review).toMatchObject({
      id: REQUEST_ID,
      status: 'submitted',
      proposed_changes: { overview: 'New' },
      submitted_by_name: 'Rep A',
    });
    expect(res.body.data.returned_review).toBeNull();
  });

  it('shows why the latest submission was returned', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.on('programs', () => ({ data: { ...publishedProgram, status: 'draft' } })).on('review_requests', () => ({
      data: [{ id: REQUEST_ID, status: 'rejected', change_type: 'create', review_notes: 'Fix the units.', decided_by: contentAdmin.id }],
    }));
    const res = await request(app).get(`/api/v1/admin/programs/${PROGRAM_ID}`).set(as('rep'));
    expect(res.status).toBe(200);
    expect(res.body.data.open_review).toBeNull();
    expect(res.body.data.returned_review).toMatchObject({ id: REQUEST_ID, review_notes: 'Fix the units.', decided_by_name: 'Content Admin' });
  });

  it('refuses edits while a submission is in review', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('programs', () => ({ data: publishedProgram }))
      .on('review_requests', () => ({ data: { id: REQUEST_ID, status: 'under_review', proposed_changes: {} } }));
    const res = await request(app).patch(`/api/v1/admin/programs/${PROGRAM_ID}`).set(as('rep')).send({ overview: 'Another' });
    expect(res.status).toBe(423);
  });

  it('updates drafts directly', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.on('programs', (query) => ({ data: { ...publishedProgram, status: 'draft', ...(query.values ?? {}) } }));
    const res = await request(app).patch(`/api/v1/admin/programs/${PROGRAM_ID}`).set(as('rep')).send({ overview: 'Draft text' });
    expect(res.status).toBe(200);
    expect(res.body.meta.mode).toBe('saved');
    const [update] = serviceDb.queries('programs', 'update');
    expect(update.values).toEqual({ overview: 'Draft text', updated_by: rep.id });
    expect(serviceDb.queries('review_requests', 'insert')).toHaveLength(0);
  });
});

describe('curriculum builder', () => {
  it('refuses changes to a curriculum that left draft', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.on('curriculum_versions', () => ({
      data: { id: VERSION_ID, status: 'published', program: { id: PROGRAM_ID, department_id: DEPARTMENT_A } },
    }));
    const res = await request(app)
      .post(`/api/v1/admin/curricula/${VERSION_ID}/entries`)
      .set(as('rep'))
      .send({ subject_id: '88888888-8888-4888-8888-888888888888', year_level: 1, semester: 'first' });
    expect(res.status).toBe(423);
    expect(serviceDb.queries('curriculum_subjects', 'insert')).toHaveLength(0);
  });

  it('adds a subject at the end of its term with the subject category', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('curriculum_versions', () => ({
        data: { id: VERSION_ID, status: 'draft', program: { id: PROGRAM_ID, department_id: DEPARTMENT_A } },
      }))
      .on('subjects', () => ({ data: { id: 's1', category: 'general_education', status: 'published', department_id: null } }))
      .on('curriculum_subjects', (query) =>
        query.op === 'insert' ? { data: { id: 'e9', ...query.values } } : { data: [{ display_order: 4 }] },
      );
    const res = await request(app)
      .post(`/api/v1/admin/curricula/${VERSION_ID}/entries`)
      .set(as('rep'))
      .send({ subject_id: '88888888-8888-4888-8888-888888888888', year_level: 2, semester: 'second' });
    expect(res.status).toBe(201);
    const [insert] = serviceDb.queries('curriculum_subjects', 'insert');
    expect(insert.values).toMatchObject({ display_order: 5, subject_category: 'general_education', year_level: 2, semester: 'second' });
  });

  it('adds up every subject when there are more than one request can return', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    const rows = Array.from({ length: 1500 }, (_, index) => ({ id: `e${index}`, curriculum_version_id: VERSION_ID, subject: { units: 2 } }));
    serviceDb
      .on('curriculum_versions', () => ({ data: [{ id: VERSION_ID, status: 'published', program: { id: PROGRAM_ID, department_id: DEPARTMENT_A } }] }))
      .on('curriculum_subjects', (query) => ({ data: upTo1000(rows, query) }));
    const res = await request(app).get('/api/v1/admin/curricula').set(as('admin'));
    expect(res.body.data[0]).toMatchObject({ subject_count: 1500, total_units: 3000 });
  });

  describe('official document', () => {
    const link = (app, token, documentId = DOCUMENT_ID) =>
      request(app).patch(`/api/v1/admin/curricula/${VERSION_ID}`).set(as(token)).send({ document_id: documentId });
    const withVersion = (status, document) => {
      const test = buildTestApp({ staff });
      test.serviceDb
        .on('curriculum_versions', (query) => ({
          data: { id: VERSION_ID, status, program_id: PROGRAM_ID, program: { id: PROGRAM_ID, department_id: DEPARTMENT_A }, ...query.values },
        }))
        .on('academic_documents', () => ({ data: document }));
      return test;
    };
    const verified = { id: DOCUMENT_ID, program_id: PROGRAM_ID, verification_status: 'verified' };

    it('can be linked to a draft by the department', async () => {
      const { app, serviceDb } = withVersion('draft', verified);
      const res = await link(app, 'rep');
      expect(res.status).toBe(200);
      expect(serviceDb.queries('curriculum_versions', 'update')[0].values).toMatchObject({ document_id: DOCUMENT_ID });
    });

    it('is changed on a published curriculum only by a content administrator', async () => {
      const locked = withVersion('published', verified);
      expect((await link(locked.app, 'rep')).status).toBe(423);
      expect((await link(locked.app, 'rep', null)).status).toBe(423);
      expect(locked.serviceDb.queries('curriculum_versions', 'update')).toHaveLength(0);

      const open = withVersion('published', verified);
      expect((await link(open.app, 'admin')).status).toBe(200);
    });

    it('must be a verified document of the same program', async () => {
      for (const document of [{ ...verified, verification_status: 'pending' }, { ...verified, program_id: crypto.randomUUID() }]) {
        const { app, serviceDb } = withVersion('draft', document);
        const res = await link(app, 'admin');
        expect(res.status).toBe(400);
        expect(res.body.error.message).toMatch(/verified document of this program/);
        expect(serviceDb.queries('curriculum_versions', 'update')).toHaveLength(0);
      }
    });

    it('can be removed', async () => {
      const { app, serviceDb } = withVersion('draft', null);
      expect((await link(app, 'rep', null)).status).toBe(200);
      expect(serviceDb.queries('curriculum_versions', 'update')[0].values).toMatchObject({ document_id: null });
    });
  });
});

describe('staff accounts', () => {
  it('are managed by system administrators only', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app).get('/api/v1/admin/users').set(as('admin'));
    expect(res.status).toBe(403);
  });

  it('are created with a temporary password that must be changed', async () => {
    const { app, serviceDb } = buildTestApp({
      staff,
      profilesHandler: (query) => (query.op === 'update' ? { data: { id: 'new-account', ...query.values } } : null),
    });
    const res = await request(app).post('/api/v1/admin/users').set(as('sys')).send({
      email: 'New.Rep@Example.edu',
      full_name: 'New Rep',
      role: 'department_rep',
      department_id: DEPARTMENT_A,
      temporary_password: 'Welcome2026omsu',
    });
    expect(res.status).toBe(201);
    expect(serviceDb.authCalls[0]).toMatchObject({
      op: 'createUser',
      attributes: { email: 'new.rep@example.edu', email_confirm: true, user_metadata: { full_name: 'New Rep' } },
    });
    const [update] = serviceDb.queries('profiles', 'update');
    expect(update.values).toEqual({
      full_name: 'New Rep',
      role: 'department_rep',
      department_id: DEPARTMENT_A,
      is_active: true,
      must_change_password: true,
    });
  });

  it('reports an email that is already registered', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb.onAuth('createUser', () => ({
      data: { user: null },
      error: { status: 422, message: 'A user with this email address has already been registered' },
    }));
    const res = await request(app).post('/api/v1/admin/users').set(as('sys')).send({
      email: 'rep@example.edu',
      full_name: 'Rep',
      role: 'content_admin',
      temporary_password: 'Welcome2026omsu',
    });
    expect(res.status).toBe(409);
  });

  it('cannot lock their own administrator out', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app).patch(`/api/v1/admin/users/${systemAdmin.id}`).set(as('sys')).send({ is_active: false });
    expect(res.status).toBe(403);
  });
});

describe('documents', () => {
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n');

  it('stores uploads under the department folder with the detected type', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('departments', () => ({ data: { id: DEPARTMENT_A, code: 'CSD' } }))
      .on('academic_documents', (query) => ({ data: { id: 'doc1', ...query.values } }));
    const res = await request(app)
      .post('/api/v1/admin/documents')
      .set(as('rep'))
      .field('title', 'BSIT Curriculum 2023')
      .field('document_type', 'curriculum')
      .attach('file', pdf, { filename: 'curriculum.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(201);
    const [upload] = serviceDb.storageCalls;
    expect(upload.path).toMatch(/^csd\/[0-9a-f-]{36}\.pdf$/);
    expect(upload.options.contentType).toBe('application/pdf');
    const [insert] = serviceDb.queries('academic_documents', 'insert');
    expect(insert.values).toMatchObject({
      verification_status: 'pending',
      is_public: false,
      department_id: DEPARTMENT_A,
      mime_type: 'application/pdf',
      original_filename: 'curriculum.pdf',
      uploaded_by: rep.id,
    });
  });

  it('rejects files that are not really PDF, PNG or JPEG', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    const res = await request(app)
      .post('/api/v1/admin/documents')
      .set(as('rep'))
      .field('title', 'Disguised file')
      .attach('file', Buffer.from('<script>alert(1)</script>'), { filename: 'fake.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(415);
    expect(serviceDb.storageCalls).toHaveLength(0);
  });

  it('removes the stored file when the record cannot be saved', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('departments', () => ({ data: { id: DEPARTMENT_A, code: 'CSD' } }))
      .on('academic_documents', () => ({ error: { code: '23514', message: 'violates check constraint "academic_documents_title_length"' } }));
    const res = await request(app)
      .post('/api/v1/admin/documents')
      .set(as('rep'))
      .field('title', 'Valid title')
      .attach('file', pdf, { filename: 'curriculum.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(422);
    expect(serviceDb.storageCalls.map((call) => call.op)).toEqual(['upload', 'remove']);
  });

  it('move to the department of the program they are filed under', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('programs', () => ({ data: { id: PROGRAM_ID, department_id: DEPARTMENT_B } }))
      .on('academic_documents', (query) => ({ data: { id: DOCUMENT_ID, department_id: DEPARTMENT_A, program_id: null, verification_status: 'pending', ...query.values } }));
    const file = (token) => request(app).patch(`/api/v1/admin/documents/${DOCUMENT_ID}`).set(as(token)).send({ program_id: PROGRAM_ID });

    // The program belongs to department B, so a representative of A may not use it.
    expect((await file('rep')).status).toBe(403);
    expect(serviceDb.queries('academic_documents', 'update')).toHaveLength(0);

    expect((await file('admin')).status).toBe(200);
    expect(serviceDb.queries('academic_documents', 'update')[0].values).toMatchObject({ program_id: PROGRAM_ID, department_id: DEPARTMENT_B });
  });

  it('cannot be filed under a program of one department and the name of another', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    serviceDb
      .on('programs', () => ({ data: { id: PROGRAM_ID, department_id: DEPARTMENT_B } }))
      .on('academic_documents', () => ({ data: { id: DOCUMENT_ID, department_id: DEPARTMENT_B, program_id: PROGRAM_ID, verification_status: 'pending' } }));
    const res = await request(app).patch(`/api/v1/admin/documents/${DOCUMENT_ID}`).set(as('admin')).send({ department_id: DEPARTMENT_A });
    expect(res.status).toBe(400);
    expect(serviceDb.queries('academic_documents', 'update')).toHaveLength(0);
  });
});

describe('audit log', () => {
  it('names the record behind each entry, looking it up when an update did not store it', async () => {
    const { app, serviceDb } = buildTestApp({ staff });
    const entry = (id, values) => ({ id, user_id: contentAdmin.id, entity_type: 'programs', entity_id: PROGRAM_ID, created_at: '2026-12-11T00:00:00Z', ...values });
    serviceDb
      .on('audit_logs', () => ({
        data: [
          entry('a1', { action: 'update', old_values: { overview: 'Old', updated_by: null }, new_values: { overview: 'New', updated_by: 'x' } }),
          entry('a2', { action: 'delete', old_values: { program_code: 'BSGONE' }, new_values: null }),
          entry('a3', { action: 'update', entity_type: 'site_settings', entity_id: null, old_values: { tagline: 'A' }, new_values: { tagline: 'B' } }),
        ],
        count: 3,
      }))
      .on('programs', () => ({ data: [{ id: PROGRAM_ID, program_code: 'BSIT' }] }));
    const res = await request(app).get('/api/v1/admin/audit-logs').set(as('admin'));
    expect(res.status).toBe(200);
    expect(res.body.data.map((row) => [row.label, row.changed_fields])).toEqual([
      ['BSIT', ['overview']],
      ['BSGONE', []],
      [null, ['tagline']],
    ]);
    // Only the update needed a lookup, and full values stay out of the list.
    expect(serviceDb.queries('programs')).toHaveLength(1);
    expect(res.body.data[0]).not.toHaveProperty('new_values');
  });

  it('is closed to department representatives', async () => {
    const { app } = buildTestApp({ staff });
    const res = await request(app).get('/api/v1/admin/audit-logs').set(as('rep'));
    expect(res.status).toBe(403);
  });
});
