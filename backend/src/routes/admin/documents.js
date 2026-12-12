import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import multer from 'multer';
import { z } from 'zod';
import { AppError, badRequest, forbidden, fromDbError } from '../../lib/errors.js';
import { send, unwrap } from '../../lib/http.js';
import { orIlike, staffNames } from '../../lib/query.js';
import { assertDepartmentAccess, isContentAdmin, isRep } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { idParams, searchTerm, uuid } from '../../validators/common.js';
import {
  DOCUMENT_TYPES,
  documentReject,
  documentUpdate,
  documentUpload,
  documentVerify,
  documentVisibility,
} from '../../validators/site.js';
import { allOf, contentAdminOnly, definedOnly, editorsOnly, loadOne } from './helpers.js';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg' };

const DOCUMENT_SELECT =
  'id, title, document_type, file_path, original_filename, mime_type, file_size, department_id, program_id, ' +
  'verification_status, is_public, review_notes, verified_by, verified_at, uploaded_by, created_at, updated_at, ' +
  'department:departments!department_id(id, code, name), program:programs!program_id(id, program_code, program_name)';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_DOCUMENT_BYTES, files: 1, fields: 10, fieldSize: 10_000 },
});

/**
 * Identifies the file from its content, not its name or the browser's claim
 * (NFR: file validation). Returns null for anything other than PDF, PNG, JPEG.
 */
export async function detectDocumentType(buffer) {
  const type = await fileTypeFromBuffer(buffer);
  if (!type || !Object.hasOwn(ALLOWED_TYPES, type.ext)) return null;
  return { ext: type.ext, mime: ALLOWED_TYPES[type.ext] };
}

/** A display name without folders or control characters. */
export function safeFilename(name) {
  let decoded = String(name ?? '');
  // Browsers send UTF-8 names that arrive decoded as Latin-1.
  const utf8 = Buffer.from(decoded, 'latin1').toString('utf8');
  if (!utf8.includes('�')) decoded = utf8;
  const base = decoded
    .split(/[\\/]/)
    .pop()
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  return (base || 'document').slice(0, 200);
}

function storageFailure(error) {
  const failure = new AppError(502, 'STORAGE_ERROR', 'The file storage did not respond as expected. Please try again.');
  failure.cause = error;
  return failure;
}

export function documentRoutes(config) {
  const router = Router();
  const bucket = (db) => db.storage.from(config.storageBucket);

  /** A document filed under a program belongs to that program's department. */
  async function programDepartment(req, programId, chosenDepartmentId) {
    const program = await loadOne(req.db, 'programs', 'id, department_id', programId, 'Program');
    if (chosenDepartmentId && chosenDepartmentId !== program.department_id) {
      throw badRequest('The program does not belong to the chosen department.');
    }
    return program.department_id;
  }

  async function loadDocument(req) {
    const document = await loadOne(req.db, 'academic_documents', DOCUMENT_SELECT, req.valid.params.id, 'Document');
    if (isRep(req.staff) && document.department_id !== req.staff.department_id && document.uploaded_by !== req.staff.id) {
      throw forbidden('You can only open documents of your department.');
    }
    return document;
  }

  async function withNames(db, rows) {
    const names = await staffNames(db, rows.flatMap((row) => [row.uploaded_by, row.verified_by]));
    return rows.map((row) => ({
      ...row,
      uploaded_by_name: names.get(row.uploaded_by) ?? null,
      verified_by_name: names.get(row.verified_by) ?? null,
    }));
  }

  router.get(
    '/',
    validate({
      query: z.object({
        q: searchTerm.optional(),
        status: z.enum(['pending', 'verified', 'rejected']).optional(),
        document_type: z.enum(DOCUMENT_TYPES).optional(),
        department_id: uuid.optional(),
        program_id: uuid.optional(),
      }),
    }),
    async (req, res) => {
      const filters = req.valid.query;
      let query = req.db.from('academic_documents').select(DOCUMENT_SELECT).order('created_at', { ascending: false });
      if (filters.status) query = query.eq('verification_status', filters.status);
      if (filters.document_type) query = query.eq('document_type', filters.document_type);
      if (filters.department_id) query = query.eq('department_id', filters.department_id);
      if (filters.program_id) query = query.eq('program_id', filters.program_id);
      query = allOf(query, [
        isRep(req.staff) ? `department_id.eq.${req.staff.department_id},uploaded_by.eq.${req.staff.id}` : null,
        filters.q ? orIlike(['title', 'original_filename'], filters.q) : null,
      ]);
      send(res, await withNames(req.db, unwrap(await query)));
    },
  );

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    const [document] = await withNames(req.db, [await loadDocument(req)]);
    send(res, document);
  });

  router.get('/:id/url', validate({ params: idParams }), async (req, res) => {
    const document = await loadDocument(req);
    const { data, error } = await bucket(req.db).createSignedUrl(document.file_path, config.documentUrlTtl);
    if (error || !data?.signedUrl) throw storageFailure(error);
    send(res, { url: data.signedUrl, expires_in: config.documentUrlTtl, filename: document.original_filename });
  });

  router.post('/', editorsOnly, upload.single('file'), validate({ body: documentUpload }), async (req, res) => {
    if (!req.file) throw badRequest('Choose a PDF, PNG or JPEG file to upload.');
    const type = await detectDocumentType(req.file.buffer);
    if (!type) throw new AppError(415, 'UNSUPPORTED_FILE', 'Only PDF, PNG and JPEG files can be uploaded.');

    const body = req.valid.body;
    let departmentId = body.department_id;
    if (body.program_id) departmentId = await programDepartment(req, body.program_id, departmentId);
    if (isRep(req.staff)) departmentId ??= req.staff.department_id;
    assertDepartmentAccess(req.staff, departmentId);

    let folder = 'general';
    if (departmentId) {
      const department = await loadOne(req.db, 'departments', 'id, code', departmentId, 'Department');
      folder = department.code.toLowerCase().replace(/[^a-z0-9_-]/g, '-');
    }
    const path = `${folder}/${randomUUID()}.${type.ext}`;
    const stored = await bucket(req.db).upload(path, req.file.buffer, { contentType: type.mime, upsert: false });
    if (stored.error) throw storageFailure(stored.error);

    const result = await req.db
      .from('academic_documents')
      .insert({
        title: body.title,
        document_type: body.document_type,
        file_path: path,
        original_filename: safeFilename(req.file.originalname),
        mime_type: type.mime,
        file_size: req.file.size,
        department_id: departmentId,
        program_id: body.program_id,
        verification_status: 'pending',
        is_public: false,
        uploaded_by: req.staff.id,
        updated_by: req.staff.id,
      })
      .select(DOCUMENT_SELECT)
      .single();
    if (result.error) {
      await bucket(req.db).remove([path]);
      throw fromDbError(result.error);
    }
    send(res, result.data, { message: 'Uploaded. A content administrator will verify it.' }, 201);
  });

  router.patch('/:id', editorsOnly, validate({ params: idParams, body: documentUpdate }), async (req, res) => {
    const changes = definedOnly(req.valid.body);
    if (Object.keys(changes).length === 0) throw badRequest('Send at least one field to change.');
    const document = await loadDocument(req);
    if (!isContentAdmin(req.staff) && document.verification_status === 'verified') {
      throw forbidden('Verified documents can only be changed by a content administrator.');
    }
    if (Object.hasOwn(changes, 'program_id') || Object.hasOwn(changes, 'department_id')) {
      const programId = Object.hasOwn(changes, 'program_id') ? changes.program_id : document.program_id;
      if (programId) changes.department_id = await programDepartment(req, programId, changes.department_id);
      if (Object.hasOwn(changes, 'department_id')) assertDepartmentAccess(req.staff, changes.department_id);
    }
    const updated = unwrap(
      await req.db
        .from('academic_documents')
        .update({ ...changes, updated_by: req.staff.id })
        .eq('id', document.id)
        .select(DOCUMENT_SELECT)
        .single(),
    );
    send(res, updated);
  });

  router.post('/:id/verify', contentAdminOnly, validate({ params: idParams, body: documentVerify }), async (req, res) => {
    const document = await loadDocument(req);
    const updated = unwrap(
      await req.db
        .from('academic_documents')
        .update({
          verification_status: 'verified',
          is_public: req.valid.body.is_public,
          review_notes: req.valid.body.review_notes ?? null,
          verified_by: req.staff.id,
          verified_at: new Date().toISOString(),
          updated_by: req.staff.id,
        })
        .eq('id', document.id)
        .select(DOCUMENT_SELECT)
        .single(),
    );
    send(res, updated, { message: 'Document verified.' });
  });

  router.post('/:id/reject', contentAdminOnly, validate({ params: idParams, body: documentReject }), async (req, res) => {
    const document = await loadDocument(req);
    const updated = unwrap(
      await req.db
        .from('academic_documents')
        .update({
          verification_status: 'rejected',
          is_public: false,
          review_notes: req.valid.body.review_notes,
          verified_by: null,
          verified_at: null,
          updated_by: req.staff.id,
        })
        .eq('id', document.id)
        .select(DOCUMENT_SELECT)
        .single(),
    );
    send(res, updated, { message: 'Document returned with your notes.' });
  });

  router.patch('/:id/visibility', contentAdminOnly, validate({ params: idParams, body: documentVisibility }), async (req, res) => {
    const document = await loadDocument(req);
    const updated = unwrap(
      await req.db
        .from('academic_documents')
        .update({ is_public: req.valid.body.is_public, updated_by: req.staff.id })
        .eq('id', document.id)
        .select(DOCUMENT_SELECT)
        .single(),
    );
    send(res, updated);
  });

  router.delete('/:id', editorsOnly, validate({ params: idParams }), async (req, res) => {
    const document = await loadDocument(req);
    // The database refuses to delete verified documents.
    unwrap(await req.db.from('academic_documents').delete().eq('id', document.id));
    const removed = await bucket(req.db).remove([document.file_path]);
    if (removed.error) req.log?.warn({ err: removed.error, path: document.file_path }, 'Stored file was not removed');
    res.status(204).end();
  });

  return router;
}
