import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, filterValue, upTo1000 } from '../helpers/fakeSupabase.js';

const PROGRAM_ID = '33333333-3333-4333-8333-333333333333';
const VERSION_ID = '44444444-4444-4444-8444-444444444444';

describe('public API basics', () => {
  it('reports health without touching the database', async () => {
    const { app, publicDb } = buildTestApp();
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'ok', staff_features: true });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(publicDb.calls).toHaveLength(0);
  });

  it('says whether it can tell visitors apart', async () => {
    const { app } = buildTestApp({ env: { CLIENT_IP_HEADER: 'CF-Connecting-IP' } });
    const visitorAddress = async (headers) => (await request(app).get('/api/v1/health').set(headers)).body.data.visitor_address;
    expect(await visitorAddress({ 'CF-Connecting-IP': '203.0.113.1' })).toBe('cf-connecting-ip');
    expect(await visitorAddress({})).toBe('connection');
  });

  it('keeps visitors out of the server log', async () => {
    const lines = [];
    const { app } = buildTestApp({ logger: pino({ level: 'info' }, { write: (line) => lines.push(line) }) });
    await request(app).get('/api/v1/no-such-page').set('CF-Connecting-IP', '203.0.113.1').set('User-Agent', 'Juan-Phone');
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({ req: { method: 'GET', url: '/api/v1/no-such-page' }, res: { statusCode: 404 } });
    expect(lines[0]).not.toMatch(/203\.0\.113\.1|Juan-Phone|127\.0\.0\.1/);
  });

  it('answers unknown routes with a JSON 404', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects malformed JSON bodies', async () => {
    const { app } = buildTestApp();
    const res = await request(app).post('/api/v1/feedback').set('Content-Type', 'application/json').send('{"message":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });

  it('does not leak database details on unexpected errors', async () => {
    const { app, publicDb } = buildTestApp();
    publicDb.on('glossary_terms', () => ({ error: { code: 'XX000', message: 'relation "internal_table" is broken' } }));
    const res = await request(app).get('/api/v1/glossary');
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/internal_table/);
  });

  it('sets security headers and hides the framework', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toMatch(/default-src 'none'/);
  });
});

describe('CORS', () => {
  it('allows the configured site and preview deployments', async () => {
    const { app } = buildTestApp();
    const local = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5173');
    expect(local.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const preview = await request(app).get('/api/v1/health').set('Origin', 'https://omsu-guide-git-main.vercel.app');
    expect(preview.headers['access-control-allow-origin']).toBe('https://omsu-guide-git-main.vercel.app');
  });

  it('does not allow other sites', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    const sneaky = await request(app).get('/api/v1/health').set('Origin', 'https://omsu-guide-x.vercel.app.evil.example');
    expect(sneaky.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('programs and curricula', () => {
  it('searches programs with a quoted, escaped filter', async () => {
    const { app, publicDb } = buildTestApp();
    publicDb.on('programs', () => ({ data: [{ id: PROGRAM_ID, program_code: 'BSIT' }] }));
    const res = await request(app).get('/api/v1/programs').query({ q: 'info,tech' });
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    const [query] = publicDb.queries('programs');
    expect(query.filters.find(([kind]) => kind === 'or')[1]).toContain('program_name.ilike."%info,tech%"');
  });

  it('adds up every subject when there are more than one request can return', async () => {
    const { app, publicDb } = buildTestApp();
    const rows = Array.from({ length: 1500 }, () => ({ curriculum_version_id: VERSION_ID, year_level: 1, semester: 'first', subject: { units: 2 } }));
    publicDb
      .on('programs', () => ({ data: [{ id: 'p1', program_code: 'BSIT', program_name: 'BS Information Technology' }] }))
      .on('curriculum_versions', () => ({ data: [{ id: VERSION_ID, program_id: 'p1', version_name: 'Current' }] }))
      .on('curriculum_subjects', (query) => ({ data: upTo1000(rows, query) }));
    const res = await request(app).get('/api/v1/programs');
    expect(res.body.data[0].path).toMatchObject({ subject_count: 1500, total_units: 3000 });
  });

  it('builds the curriculum of the current published version', async () => {
    const { app, publicDb } = buildTestApp();
    publicDb
      .on('programs', () => ({ data: { id: PROGRAM_ID, program_code: 'BSIT', program_name: 'IT', department: null } }))
      .on('curriculum_versions', () => ({
        data: [
          { id: 'old', version_name: 'Old', status: 'archived', effective_school_year: '2018-2019' },
          { id: VERSION_ID, version_name: 'Current', status: 'published', effective_school_year: '2023-2024', document_id: null },
        ],
      }))
      .on('curriculum_subjects', () => ({
        data: [
          {
            id: 'e1',
            subject_id: 's1',
            year_level: 1,
            semester: 'first',
            subject_category: 'major',
            display_order: 1,
            subject: { id: 's1', subject_code: 'IT 101', subject_name: 'Intro', units: 3 },
          },
          {
            id: 'e2',
            subject_id: 's2',
            year_level: 1,
            semester: 'second',
            subject_category: 'major',
            display_order: 1,
            subject: { id: 's2', subject_code: 'IT 102', subject_name: 'Programming', units: 3 },
          },
        ],
      }))
      .on('subject_prerequisites', () => ({
        data: [{ id: 'r1', curriculum_subject_id: 'e2', prerequisite_subject_id: 's1', requisite_type: 'prerequisite' }],
      }));

    const res = await request(app).get('/api/v1/programs/bsit/curriculum');
    expect(res.status).toBe(200);
    expect(res.body.data.version.id).toBe(VERSION_ID);
    expect(res.body.data.total_units).toBe(6);
    expect(res.body.data.years[0].terms[1].subjects[0].prerequisites[0].subject_code).toBe('IT 101');
    expect(filterValue(publicDb.queries('programs')[0], 'ilike', 'program_code')).toBe('bsit');
    expect(filterValue(publicDb.queries('curriculum_subjects')[0], 'in', 'curriculum_version_id')).toEqual([VERSION_ID]);
  });

  it('returns 404 for a version that is not public', async () => {
    const { app, publicDb } = buildTestApp();
    publicDb
      .on('programs', () => ({ data: { id: PROGRAM_ID, program_code: 'BSIT' } }))
      .on('curriculum_versions', () => ({ data: [{ id: VERSION_ID, status: 'published' }] }));
    const res = await request(app).get('/api/v1/programs/BSIT/curriculum').query({ version: '55555555-5555-4555-8555-555555555555' });
    expect(res.status).toBe(404);
  });

  it('asks for at least two programs to compare', async () => {
    const { app } = buildTestApp();
    const res = await request(app).get('/api/v1/compare').query({ programs: 'BSIT' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].message).toBe('Choose at least two programs to compare.');
  });

  it('names the programs it cannot find', async () => {
    const { app, publicDb } = buildTestApp();
    publicDb.on('programs', () => ({ data: [{ id: PROGRAM_ID, program_code: 'BSIT' }] }));
    const res = await request(app).get('/api/v1/compare').query({ programs: 'BSIT,NOPE' });
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Program NOPE not found.');
  });

  it('pages through subjects', async () => {
    const { app, publicDb } = buildTestApp();
    publicDb.on('subjects', () => ({ data: [{ id: 's1' }], count: 61 }));
    const res = await request(app).get('/api/v1/subjects').query({ page: 3, page_size: 20 });
    expect(res.body.meta).toEqual({ page: 3, page_size: 20, total: 61, total_pages: 4 });
    expect(publicDb.queries('subjects')[0].range).toEqual([40, 59]);
  });
});

describe('documents', () => {
  it('creates a short-lived link for public documents only', async () => {
    const { app, publicDb, serviceDb } = buildTestApp();
    publicDb.on('academic_documents', () => ({
      data: { id: 'd1', file_path: 'csd/abc.pdf', original_filename: 'BSIT Curriculum.pdf', mime_type: 'application/pdf' },
    }));
    const res = await request(app).get('/api/v1/documents/66666666-6666-4666-8666-666666666666/download').query({ download: 'true' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ url: 'https://storage.test/csd/abc.pdf?expires=300', filename: 'BSIT Curriculum.pdf' });
    expect(serviceDb.storageCalls[0]).toMatchObject({ op: 'createSignedUrl', bucket: 'academic-documents', options: { download: 'BSIT Curriculum.pdf' } });
  });

  it('returns 404 when the document is not public', async () => {
    const { app, serviceDb } = buildTestApp();
    const res = await request(app).get('/api/v1/documents/66666666-6666-4666-8666-666666666666/download');
    expect(res.status).toBe(404);
    expect(serviceDb.storageCalls).toHaveLength(0);
  });
});

describe('feedback', () => {
  const report = { message: 'The units of IT 101 look wrong.', target_type: 'subject', email: 'Student@Example.com' };

  it('stores a report', async () => {
    const { app, serviceDb, actors } = buildTestApp();
    const res = await request(app).post('/api/v1/feedback').send(report);
    expect(res.status).toBe(201);
    const [insert] = serviceDb.queries('feedback', 'insert');
    expect(insert.values).toMatchObject({ message: report.message, target_type: 'subject', email: 'student@example.com', target_id: null });
    expect(insert.values.website).toBeUndefined();
    expect(actors).toEqual([null]);
  });

  it('quietly ignores reports that fill the hidden field', async () => {
    const { app, serviceDb } = buildTestApp();
    const res = await request(app).post('/api/v1/feedback').send({ ...report, website: 'http://spam.example' });
    expect(res.status).toBe(201);
    expect(serviceDb.queries('feedback')).toHaveLength(0);
  });

  it('explains what is wrong with a report', async () => {
    const { app } = buildTestApp();
    const res = await request(app).post('/api/v1/feedback').send({ message: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual([{ field: 'message', message: 'Message must be at least 10 characters.' }]);
  });

  it('limits how many reports one visitor can send', async () => {
    const { app } = buildTestApp({ rateLimits: { feedback: 2 } });
    await request(app).post('/api/v1/feedback').send(report);
    await request(app).post('/api/v1/feedback').send(report);
    const res = await request(app).post('/api/v1/feedback').send(report);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('counts visitors by the address the host reports, when it is set to', async () => {
    const send = (app, address) => request(app).post('/api/v1/feedback').set('CF-Connecting-IP', address).send(report);

    const onRender = buildTestApp({ rateLimits: { feedback: 1 }, env: { CLIENT_IP_HEADER: 'CF-Connecting-IP' } }).app;
    expect((await send(onRender, '203.0.113.1')).status).toBe(201);
    expect((await send(onRender, '203.0.113.1')).status).toBe(429);
    expect((await send(onRender, '203.0.113.2')).status).toBe(201);

    // Anywhere else a visitor could make the header up, so it is ignored.
    const elsewhere = buildTestApp({ rateLimits: { feedback: 1 } }).app;
    expect((await send(elsewhere, '203.0.113.1')).status).toBe(201);
    expect((await send(elsewhere, '203.0.113.2')).status).toBe(429);
  });

  it('reports that feedback is unavailable without the secret key', async () => {
    const { app } = buildTestApp({ env: { SUPABASE_SECRET_KEY: '' } });
    const res = await request(app).post('/api/v1/feedback').send(report);
    expect(res.status).toBe(503);
  });
});
