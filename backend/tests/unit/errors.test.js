import { describe, expect, it } from 'vitest';
import { AppError, fromDbError } from '../../src/lib/errors.js';

describe('fromDbError', () => {
  it.each([
    ['FORBIDDEN', 403],
    ['NOT_FOUND', 404],
    ['CONFLICT', 409],
    ['INVALID', 422],
    ['WORKFLOW', 409],
    ['LOCKED', 423],
  ])('maps the %s hint raised by the database to HTTP %i', (hint, status) => {
    const error = fromDbError({ code: 'P0001', hint, message: 'Explained by the database.' });
    expect(error).toBeInstanceOf(AppError);
    expect(error.status).toBe(status);
    expect(error.code).toBe(hint);
    expect(error.message).toBe('Explained by the database.');
  });

  it('explains duplicate values using the constraint name', () => {
    const error = fromDbError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "programs_code_key"',
    });
    expect(error.status).toBe(409);
    expect(error.code).toBe('DUPLICATE');
    expect(error.message).toBe('Another program already uses this code.');
  });

  it('tells removals that are blocked by other records apart from missing links', () => {
    const inUse = fromDbError({
      code: '23503',
      message: 'update or delete on table "subjects" violates foreign key constraint "curriculum_subjects_subject_id_fkey"',
    });
    expect(inUse.status).toBe(409);
    expect(inUse.code).toBe('IN_USE');

    const missing = fromDbError({
      code: '23503',
      message: 'insert or update on table "programs" violates foreign key constraint "programs_department_id_fkey"',
    });
    expect(missing.status).toBe(422);
    expect(missing.code).toBe('INVALID_REFERENCE');
  });

  it('gives check constraint failures a readable message', () => {
    const error = fromDbError({
      code: '23514',
      message: 'new row for relation "curriculum_versions" violates check constraint "curriculum_versions_school_year"',
    });
    expect(error.status).toBe(422);
    expect(error.message).toMatch(/consecutive years/);
  });

  it('maps "no rows" to 404', () => {
    expect(fromDbError({ code: 'PGRST116', message: 'no rows' }).status).toBe(404);
  });

  it('hides unknown database errors behind a generic 500', () => {
    const original = { code: 'XX000', message: 'internal detail: relation secret_table' };
    const error = fromDbError(original);
    expect(error.status).toBe(500);
    expect(error.message).not.toMatch(/secret_table/);
    expect(error.cause).toBe(original);
  });

  it('passes AppErrors through unchanged', () => {
    const error = new AppError(418, 'TEAPOT', 'Short and stout.');
    expect(fromDbError(error)).toBe(error);
  });
});
