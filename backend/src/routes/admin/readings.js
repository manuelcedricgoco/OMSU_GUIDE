import { Router } from 'express';
import { z } from 'zod';
import { AppError, badRequest, conflict, forbidden, unavailable } from '../../lib/errors.js';
import { allRows, send, unwrap } from '../../lib/http.js';
import { staffNames } from '../../lib/query.js';
import { assertDepartmentAccess, isRep } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { readCurriculum } from '../../services/curriculumReader.js';
import { AiError } from '../../services/gemini.js';
import { readingApply, readingSave, readingStart } from '../../validators/academic.js';
import { idParams, uuid } from '../../validators/common.js';
import { editorsOnly, loadOne, rpc } from './helpers.js';

/** A reading that has not finished after this long stopped with the server. */
export const READING_STOPS_AFTER_MS = 10 * 60 * 1000;
// Gemini's free plan allows only a few requests a minute.
const READINGS_AT_ONCE = 2;

const LIST_SELECT = 'id, status, error, curriculum_version_id, created_by, applied_at, created_at, updated_at';
const READING_SELECT =
  'id, document_id, program_id, status, rows, notes, error, curriculum_version_id, created_by, applied_by, applied_at, created_at, updated_at, ' +
  'document:academic_documents!document_id(id, title, mime_type, verification_status), ' +
  'program:programs!program_id(id, program_code, program_name, department_id), ' +
  'version:curriculum_versions!curriculum_version_id(id, version_name, status)';

const codeKey = (code) => String(code ?? '').toLowerCase().replace(/\s+/g, ' ').trim();

/** A reading as staff see it: one whose server stopped before it finished counts as failed. */
export function present(reading, now = Date.now()) {
  if (reading.status === 'reading' && now - Date.parse(reading.created_at) > READING_STOPS_AFTER_MS) {
    return { ...reading, status: 'failed', error: 'stopped' };
  }
  return reading;
}

/**
 * Curriculum files read by AI (SRS Part XV, item 3). AI lists the subjects of
 * an uploaded file; staff compare every row with the file, fix and tick it,
 * and only then is a draft curriculum made from the rows.
 */
export function readingRoutes({ ai, config }) {
  const router = Router();
  let inProgress = 0;

  router.use(editorsOnly);

  async function loadDocument(req, id) {
    const document = await loadOne(
      req.db,
      'academic_documents',
      'id, title, file_path, mime_type, department_id, program_id, uploaded_by',
      id,
      'Document',
    );
    if (isRep(req.staff) && document.department_id !== req.staff.department_id && document.uploaded_by !== req.staff.id) {
      throw forbidden('You can only open documents of your department.');
    }
    return document;
  }

  async function loadReading(req) {
    const reading = await loadOne(req.db, 'curriculum_extractions', READING_SELECT, req.valid.params.id, 'AI reading');
    assertDepartmentAccess(req.staff, reading.program?.department_id);
    return present(reading);
  }

  /** Subjects already in the subject list that share a code with a row. */
  async function knownSubjects(db, rows) {
    const codes = new Set(rows.map((row) => codeKey(row.subject_code)).filter(Boolean));
    if (codes.size === 0) return [];
    const subjects = await allRows(() =>
      db.from('subjects').select('id, subject_code, subject_name, status, units, category, department_id').order('id'),
    );
    return subjects.filter((subject) => codes.has(codeKey(subject.subject_code)));
  }

  /** Reads the file and saves what AI found. Never throws: a failure is saved as one. */
  async function read(db, started, document, log) {
    let changes;
    try {
      const { data: file, error } = await db.storage.from(config.storageBucket).download(document.file_path);
      if (error || !file) throw error ?? new Error('The stored file is missing');
      const buffer = Buffer.from(await file.arrayBuffer());
      const { rows, notes } = await readCurriculum({ ai, models: config.ai.documentModels, buffer, mimeType: document.mime_type });
      changes = rows.length > 0 ? { status: 'ready', rows, notes } : { status: 'failed', error: 'no_subjects', notes };
    } catch (error) {
      log?.warn({ err: error, reading: started.id }, 'AI could not read a curriculum file');
      changes = { status: 'failed', error: error instanceof AiError && error.busy ? 'busy' : 'failed' };
    }
    const { error } = await db
      .from('curriculum_extractions')
      .update({ ...changes, updated_by: started.created_by })
      .eq('id', started.id);
    if (error) log?.error({ err: error, reading: started.id }, 'An AI reading could not be saved');
  }

  router.get('/', validate({ query: z.object({ document_id: uuid }) }), async (req, res) => {
    const document = await loadDocument(req, req.valid.query.document_id);
    const readings = unwrap(
      await req.db
        .from('curriculum_extractions')
        .select(LIST_SELECT)
        .eq('document_id', document.id)
        .order('created_at', { ascending: false })
        .limit(10),
    );
    const names = await staffNames(req.db, readings.map((reading) => reading.created_by));
    send(
      res,
      readings.map((reading) => ({ ...present(reading), created_by_name: names.get(reading.created_by) ?? null })),
    );
  });

  router.post('/', validate({ body: readingStart }), async (req, res) => {
    if (!ai.ready) {
      throw unavailable('AI reading is not set up on this server. Add GEMINI_API_KEY to the API configuration.');
    }
    const document = await loadDocument(req, req.valid.body.document_id);
    if (!document.program_id) throw badRequest('File this document under a program first.');
    const program = await loadOne(req.db, 'programs', 'id, department_id', document.program_id, 'Program');
    assertDepartmentAccess(req.staff, program.department_id);

    const unfinished = unwrap(
      await req.db
        .from('curriculum_extractions')
        .select('id, status, created_at')
        .eq('document_id', document.id)
        .eq('status', 'reading'),
    );
    if (unfinished.some((reading) => present(reading).status === 'reading')) {
      throw conflict('AI is already reading this file. Wait until it finishes.');
    }
    if (inProgress >= READINGS_AT_ONCE) {
      throw new AppError(429, 'BUSY', 'AI is reading other files right now. Try again in a few minutes.');
    }

    const started = unwrap(
      await req.db
        .from('curriculum_extractions')
        .insert({
          document_id: document.id,
          program_id: program.id,
          status: 'reading',
          created_by: req.staff.id,
          updated_by: req.staff.id,
        })
        .select(LIST_SELECT)
        .single(),
    );
    // Reading takes a minute or two, so the answer comes first and the page
    // asks for the result.
    inProgress += 1;
    read(req.db, started, document, req.log).finally(() => {
      inProgress -= 1;
    });
    send(res, started, { message: 'AI is reading the file.' }, 202);
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const reading = await loadReading(req);
    const names = await staffNames(req.db, [reading.created_by, reading.applied_by]);
    send(res, {
      ...reading,
      created_by_name: names.get(reading.created_by) ?? null,
      applied_by_name: names.get(reading.applied_by) ?? null,
      known_subjects: reading.status === 'ready' ? await knownSubjects(req.db, reading.rows) : [],
    });
  });

  router.patch('/:id', validate({ params: idParams, body: readingSave }), async (req, res) => {
    const reading = await loadReading(req);
    if (reading.status !== 'ready') throw conflict('This AI reading is not waiting to be checked.');
    const saved = unwrap(
      await req.db
        .from('curriculum_extractions')
        .update({ rows: req.valid.body.rows, updated_by: req.staff.id })
        .eq('id', reading.id)
        .eq('status', 'ready')
        .select('id, status, rows, updated_at')
        .maybeSingle(),
    );
    if (!saved) throw conflict('This AI reading is not waiting to be checked.');
    send(res, saved, { message: 'Saved.' });
  });

  router.post('/:id/apply', validate({ params: idParams, body: readingApply }), async (req, res) => {
    const reading = await loadReading(req);
    if (reading.status !== 'ready') throw conflict('This AI reading is not waiting to be checked.');
    const { rows, version_name: versionName, effective_school_year: schoolYear } = req.valid.body;
    if (rows.some((row) => !row.checked)) throw badRequest('Tick every subject after comparing it with the file.');
    const version = await rpc(req.db, 'apply_curriculum_extraction', {
      p_extraction_id: reading.id,
      p_rows: rows,
      p_version_name: versionName,
      p_effective_school_year: schoolYear,
      p_actor: req.staff.id,
    });
    send(res, version, { message: 'Draft curriculum made. Check it, then submit it for review.' }, 201);
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    const reading = await loadReading(req);
    if (reading.status === 'reading') throw conflict('AI is already reading this file. Wait until it finishes.');
    if (reading.status === 'applied') throw conflict('A draft curriculum was made from this reading, so it is kept.');
    unwrap(await req.db.from('curriculum_extractions').delete().eq('id', reading.id));
    res.status(204).end();
  });

  return router;
}
