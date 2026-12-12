import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AiError } from '../../src/services/gemini.js';
import { DEPARTMENT_A, DEPARTMENT_B, buildTestApp, staffProfile } from '../helpers/fakeSupabase.js';

const rep = staffProfile({ role: 'department_rep', department_id: DEPARTMENT_A, full_name: 'Rep A' });
const admin = staffProfile({ role: 'content_admin', full_name: 'Content Admin' });
const sys = staffProfile({ role: 'system_admin', full_name: 'System Admin' });
const staff = { rep, admin, sys };
const as = (token) => ({ Authorization: `Bearer ${token}` });

const DOCUMENT_ID = '66666666-6666-4666-8666-666666666666';
const PROGRAM_ID = '33333333-3333-4333-8333-333333333333';
const READING_ID = '88888888-8888-4888-8888-888888888888';
const READINGS = '/api/v1/admin/readings';

const DOCUMENT = {
  id: DOCUMENT_ID,
  title: 'BSIT prospectus',
  file_path: 'cite/prospectus.pdf',
  mime_type: 'application/pdf',
  department_id: DEPARTMENT_A,
  program_id: PROGRAM_ID,
  uploaded_by: null,
};

const FOUND = {
  subjects: [
    {
      code: 'IT  101',
      title: 'Introduction to Computing',
      units: 3,
      lecture_units: 2,
      laboratory_units: 1,
      year_level: 1,
      semester: 'first',
      category: 'major',
      prerequisites: ['None'],
    },
    { code: 'IT 102', title: 'Computer Programming 1', units: 3, year_level: 1, semester: 'second', category: 'major', prerequisites: ['IT 101'] },
  ],
  problems: ['The units of IT 102 were hard to read.'],
};

/** AI that answers with `answer`, or fails with it when it is an error. */
function fakeAi(answer = FOUND) {
  return {
    ready: true,
    generate: vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return answer;
    }),
    embed: vi.fn(async () => []),
  };
}

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

const row = (overrides) => ({
  subject_code: 'IT 101',
  subject_name: 'Introduction to Computing',
  units: 3,
  lecture_units: 2,
  laboratory_units: 1,
  year_level: 1,
  semester: 'first',
  category: 'major',
  prerequisites: [],
  corequisites: [],
  note: '',
  checked: true,
  ...overrides,
});

const waiting = {
  id: READING_ID,
  document_id: DOCUMENT_ID,
  program_id: PROGRAM_ID,
  status: 'ready',
  rows: [row()],
  created_by: admin.id,
  created_at: minutesAgo(3),
  program: { id: PROGRAM_ID, program_code: 'BSIT', department_id: DEPARTMENT_A },
};

function build({ ai = fakeAi(), document = DOCUMENT, reading = waiting, readings = [], subjects = [] } = {}) {
  const test = buildTestApp({ staff, ai });
  test.serviceDb.on('academic_documents', () => ({ data: document }));
  test.serviceDb.on('programs', () => ({ data: { id: PROGRAM_ID, department_id: DEPARTMENT_A } }));
  test.serviceDb.on('subjects', () => ({ data: subjects }));
  test.serviceDb.on('curriculum_extractions', (query) => {
    if (query.op === 'insert') return { data: { id: READING_ID, ...query.values, created_at: new Date().toISOString() } };
    if (query.op === 'update') return { data: query.returning ? { ...reading, ...query.values } : null };
    if (query.op === 'delete') return { data: null };
    return { data: query.maybeSingle ? reading : readings };
  });
  test.serviceDb.onAuth('storage.download', () => ({ data: new Blob([Buffer.from('%PDF-1.4 prospectus')]), error: null }));
  const start = (token = 'admin') => request(test.app).post(READINGS).set(as(token)).send({ document_id: DOCUMENT_ID });
  const updates = () => test.serviceDb.queries('curriculum_extractions', 'update');
  const applyCalls = () => test.serviceDb.rpcCalls.filter((call) => call.name === 'apply_curriculum_extraction');
  return { ...test, start, updates, applyCalls };
}

describe('starting an AI reading of a curriculum file', () => {
  it('answers at once, then keeps what AI found for staff to check', async () => {
    const ai = fakeAi();
    const { start, serviceDb, updates, config } = build({ ai });
    const res = await start();
    expect(res.status).toBe(202);
    expect(res.body.data).toMatchObject({ id: READING_ID, status: 'reading' });
    expect(serviceDb.queries('curriculum_extractions', 'insert')[0].values).toMatchObject({
      document_id: DOCUMENT_ID,
      program_id: PROGRAM_ID,
      status: 'reading',
      created_by: admin.id,
    });

    await vi.waitFor(() => expect(updates()).toHaveLength(1));
    const [saved] = updates();
    expect(saved.values.status).toBe('ready');
    expect(saved.values.updated_by).toBe(admin.id);
    expect(saved.values.notes).toBe('The units of IT 102 were hard to read.');
    expect(saved.values.rows).toEqual([
      expect.objectContaining({ subject_code: 'IT 101', lecture_units: 2, prerequisites: [], checked: false }),
      expect.objectContaining({ subject_code: 'IT 102', semester: 'second', lecture_units: null, prerequisites: ['IT 101'], checked: false }),
    ]);

    expect(serviceDb.storageCalls).toContainEqual(expect.objectContaining({ op: 'download', path: DOCUMENT.file_path }));
    const [question] = ai.generate.mock.calls[0];
    expect(question.models).toEqual(config.ai.documentModels);
    expect(question.parts[0].inlineData.mimeType).toBe('application/pdf');
  });

  it('says so when Gemini was busy', async () => {
    const { start, updates } = build({ ai: fakeAi(new AiError('Over the limit', { busy: true, status: 429 })) });
    expect((await start()).status).toBe(202);
    await vi.waitFor(() => expect(updates()).toHaveLength(1));
    expect(updates()[0].values).toMatchObject({ status: 'failed', error: 'busy' });
  });

  it('says so when AI found no subjects', async () => {
    const { start, updates } = build({ ai: fakeAi({ subjects: [{ code: '', title: 'Total units' }] }) });
    expect((await start()).status).toBe(202);
    await vi.waitFor(() => expect(updates()).toHaveLength(1));
    expect(updates()[0].values).toMatchObject({ status: 'failed', error: 'no_subjects' });
  });

  it('needs a Gemini key on the server', async () => {
    const { start, serviceDb } = build({ ai: { ready: false } });
    const res = await start();
    expect(res.status).toBe(503);
    expect(serviceDb.queries('curriculum_extractions', 'insert')).toHaveLength(0);
  });

  it('needs the file to be filed under a program', async () => {
    const res = await build({ document: { ...DOCUMENT, program_id: null } }).start();
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('File this document under a program first.');
  });

  it('reads one file once at a time, unless the earlier reading stopped with the server', async () => {
    const busy = build({ readings: [{ id: 'r1', status: 'reading', created_at: minutesAgo(1) }] });
    expect((await busy.start()).status).toBe(409);
    const stopped = build({ readings: [{ id: 'r1', status: 'reading', created_at: minutesAgo(11) }] });
    expect((await stopped.start()).status).toBe(202);
  });

  it('keeps department representatives to their own department', async () => {
    const other = build({ document: { ...DOCUMENT, department_id: DEPARTMENT_B } });
    expect((await other.start('rep')).status).toBe(403);
    const theirs = build({ reading: { ...waiting, program: { ...waiting.program, department_id: DEPARTMENT_B } } });
    expect((await request(theirs.app).get(`${READINGS}/${READING_ID}`).set(as('rep'))).status).toBe(403);
  });

  it('is not for system administrators', async () => {
    const { app } = build();
    const res = await request(app).get(READINGS).query({ document_id: DOCUMENT_ID }).set(as('sys'));
    expect(res.status).toBe(403);
  });
});

describe('checking an AI reading', () => {
  it('shows the readings of a file with who started them', async () => {
    const { app } = build({ readings: [{ id: READING_ID, status: 'ready', created_by: admin.id, created_at: minutesAgo(3) }] });
    const res = await request(app).get(READINGS).query({ document_id: DOCUMENT_ID }).set(as('rep'));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([expect.objectContaining({ id: READING_ID, status: 'ready', created_by_name: 'Content Admin' })]);
  });

  it('shows which subjects are already in the subject list', async () => {
    const subjects = [
      { id: 's1', subject_code: 'IT 101', subject_name: 'Introduction to Computing', status: 'published' },
      { id: 's2', subject_code: 'GE 1', subject_name: 'Understanding the Self', status: 'published' },
    ];
    const reading = { ...waiting, rows: [row({ subject_code: 'it  101' }), row({ subject_code: 'IT 999', subject_name: 'Something new' })] };
    const { app } = build({ reading, subjects });
    const res = await request(app).get(`${READINGS}/${READING_ID}`).set(as('rep'));
    expect(res.status).toBe(200);
    expect(res.body.data.known_subjects.map((subject) => subject.id)).toEqual(['s1']);
    expect(res.body.data.created_by_name).toBe('Content Admin');
  });

  it('counts a reading that stopped with the server as failed', async () => {
    const { app } = build({ reading: { ...waiting, status: 'reading', rows: [], created_at: minutesAgo(11) } });
    const res = await request(app).get(`${READINGS}/${READING_ID}`).set(as('admin'));
    expect(res.body.data).toMatchObject({ status: 'failed', error: 'stopped', known_subjects: [] });
  });

  it('saves the checking for later, even with mistakes still in it', async () => {
    const { app, updates } = build();
    const res = await request(app)
      .patch(`${READINGS}/${READING_ID}`)
      .set(as('rep'))
      .send({ rows: [row({ subject_code: 'IT 1O1 (typo', checked: false })] });
    expect(res.status).toBe(200);
    expect(updates()[0].values).toMatchObject({ rows: [expect.objectContaining({ subject_code: 'IT 1O1 (typo' })], updated_by: rep.id });
  });

  it('changes nothing once a draft curriculum was made from it', async () => {
    const { app, updates } = build({ reading: { ...waiting, status: 'applied' } });
    const res = await request(app).patch(`${READINGS}/${READING_ID}`).set(as('rep')).send({ rows: [row()] });
    expect(res.status).toBe(409);
    expect(updates()).toHaveLength(0);
  });
});

describe('making a draft curriculum from the checked rows', () => {
  const apply = (app, body) => request(app).post(`${READINGS}/${READING_ID}/apply`).set(as('rep')).send(body);
  const names = { version_name: '2026 revised curriculum', effective_school_year: '2026-2027' };

  it('hands the tidied rows to the database in one go', async () => {
    const test = build();
    test.serviceDb.onRpc('apply_curriculum_extraction', () => ({ data: { id: 'v1', status: 'draft' } }));
    const res = await apply(test.app, {
      ...names,
      rows: [
        row({ subject_code: 'IT   101' }),
        row({ subject_code: 'IT 102', subject_name: 'Computer Programming 1', semester: 'second', prerequisites: ['IT 101', ' IT  101 '] }),
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ id: 'v1', status: 'draft' });
    const [call] = test.applyCalls();
    expect(call.params).toMatchObject({
      p_extraction_id: READING_ID,
      p_version_name: names.version_name,
      p_effective_school_year: names.effective_school_year,
      p_actor: rep.id,
    });
    expect(call.params.p_rows.map((sent) => sent.subject_code)).toEqual(['IT 101', 'IT 102']);
    expect(call.params.p_rows[1].prerequisites).toEqual(['IT 101']);
  });

  it('asks for every row to be ticked first', async () => {
    const test = build();
    const res = await apply(test.app, { ...names, rows: [row({ checked: false })] });
    expect(res.status).toBe(400);
    expect(test.applyCalls()).toHaveLength(0);
  });

  it('refuses rows that do not fit the subject list', async () => {
    const test = build();
    const res = await apply(test.app, { ...names, rows: [row({ subject_code: 'IT 101 – Intro' })] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(test.applyCalls()).toHaveLength(0);
  });

  it('passes on what the database refuses', async () => {
    const test = build();
    test.serviceDb.onRpc('apply_curriculum_extraction', () => ({
      error: { message: 'The requisite IT 100 is not in the list.', hint: 'INVALID' },
    }));
    const res = await apply(test.app, { ...names, rows: [row({ prerequisites: ['IT 100'] })] });
    expect(res.status).toBe(422);
    expect(res.body.error.message).toBe('The requisite IT 100 is not in the list.');
  });
});

describe('discarding an AI reading', () => {
  it('deletes a reading nobody used, and keeps one that made a curriculum', async () => {
    const used = build({ reading: { ...waiting, status: 'applied' } });
    expect((await request(used.app).delete(`${READINGS}/${READING_ID}`).set(as('rep'))).status).toBe(409);
    const failed = build({ reading: { ...waiting, status: 'failed' } });
    expect((await request(failed.app).delete(`${READINGS}/${READING_ID}`).set(as('rep'))).status).toBe(204);
    expect(failed.serviceDb.queries('curriculum_extractions', 'delete')).toHaveLength(1);
  });
});
