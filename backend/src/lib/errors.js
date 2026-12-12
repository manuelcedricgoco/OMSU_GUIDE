/**
 * Errors the API reports to clients. Anything else becomes a generic 500 so
 * internal details never leak.
 */
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) => new AppError(400, 'BAD_REQUEST', message, details);
export const unauthenticated = (message = 'Sign in to continue.') => new AppError(401, 'UNAUTHENTICATED', message);
export const forbidden = (message = 'You do not have permission to do this.') =>
  new AppError(403, 'FORBIDDEN', message);
export const notFound = (what = 'Record') => new AppError(404, 'NOT_FOUND', `${what} not found.`);
export const conflict = (message, details) => new AppError(409, 'CONFLICT', message, details);
export const locked = (message) => new AppError(423, 'LOCKED', message);
export const unavailable = (message) => new AppError(503, 'SERVICE_UNAVAILABLE', message);

/** A problem with a sign-in account, from Supabase Auth. */
export function fromAuthError(error, fallback) {
  const message = error?.message ?? '';
  if (error?.status === 422 && /already|registered|exists/i.test(message)) {
    return new AppError(409, 'DUPLICATE', 'An account with this email address already exists.');
  }
  if (error?.code === 'weak_password' || /password/i.test(message)) {
    return new AppError(422, 'WEAK_PASSWORD', 'Choose a stronger password: at least 10 characters with letters and numbers.');
  }
  const failure = new AppError(502, 'AUTH_ERROR', fallback);
  failure.cause = error;
  return failure;
}

// Hints raised by the database functions and triggers (see the migrations).
const HINT_STATUS = {
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID: 422,
  WORKFLOW: 409,
  LOCKED: 423,
};

const UNIQUE_MESSAGES = {
  departments_code_key: 'Another department already uses this code.',
  departments_name_key: 'Another department already has this name.',
  programs_code_key: 'Another program already uses this code.',
  subjects_code_name_key: 'A subject with the same code and title already exists.',
  curriculum_versions_name_key: 'This program already has a curriculum version with that name.',
  curriculum_subjects_unique_subject: 'This subject is already in the curriculum.',
  subject_prerequisites_unique: 'This requisite is already listed for the subject.',
  glossary_terms_term_key: 'This term is already in the glossary.',
  interest_categories_slug_key: 'Another interest category already uses this key.',
  review_requests_one_open_per_entity: 'This record already has an open submission.',
  academic_documents_path_key: 'A file with this name already exists.',
};

const CHECK_MESSAGES = {
  programs_code_format: 'Program codes start with a letter and use letters, numbers, dots, hyphens or parentheses (up to 30 characters).',
  subjects_code_format: 'Subject codes use letters, numbers, spaces, dots, slashes, hyphens or parentheses (up to 30 characters).',
  departments_code_format: 'Department codes use letters, numbers, dots, hyphens or underscores (up to 20 characters).',
  curriculum_versions_school_year: 'Enter the school year as two consecutive years, for example 2026-2027.',
  career_pathways_regulation_note: 'Explain the license or exam requirement for a regulated career.',
  announcements_dates_check: 'The end date must come after the start date.',
  academic_documents_public_needs_verification: 'Only verified documents can be made public.',
  profiles_rep_needs_department: 'Department representatives must belong to a department.',
  profiles_active_needs_role: 'Give the account a role before activating it.',
  assessment_questions_max_choices: 'A maximum number of choices (2 to 10) only applies to multiple-answer questions.',
};

const constraintName = (error) => /constraint "([^"]+)"/.exec(error.message ?? '')?.[1];

/** Turns a Supabase/PostgREST error into an AppError with a helpful message. */
export function fromDbError(error) {
  if (!error) return null;
  if (error instanceof AppError) return error;

  const hint = typeof error.hint === 'string' ? error.hint.trim().toUpperCase() : '';
  if (HINT_STATUS[hint]) return new AppError(HINT_STATUS[hint], hint, error.message);

  const constraint = constraintName(error);
  switch (error.code) {
    case 'PGRST116':
      return new AppError(404, 'NOT_FOUND', 'Record not found.');
    case '23505':
      return new AppError(409, 'DUPLICATE', UNIQUE_MESSAGES[constraint] ?? 'A record with the same details already exists.', {
        constraint,
      });
    case '23503':
      return (error.message ?? '').startsWith('update or delete')
        ? new AppError(409, 'IN_USE', 'Other records still use this one, so it cannot be removed.', { constraint })
        : new AppError(422, 'INVALID_REFERENCE', 'One of the linked records does not exist.', { constraint });
    case '23514':
      return new AppError(422, 'INVALID', CHECK_MESSAGES[constraint] ?? 'Some values are not allowed.', { constraint });
    case '23502':
      return new AppError(422, 'INVALID', 'A required value is missing.');
    case '22001':
      return new AppError(422, 'INVALID', 'One of the values is too long.');
    case '22P02':
    case '22007':
    case '22008':
    case '22003':
      return new AppError(400, 'BAD_REQUEST', 'One of the values has the wrong format.');
    case 'P0001':
      return new AppError(422, 'INVALID', error.message);
    default: {
      const wrapped = new AppError(500, 'DATABASE_ERROR', 'The database could not complete the request.');
      wrapped.cause = error;
      return wrapped;
    }
  }
}
