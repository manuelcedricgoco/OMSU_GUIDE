import { z } from 'zod';

export const SUBJECT_CATEGORIES = [
  'general_education', 'core', 'major', 'professional', 'elective',
  'minor', 'practicum', 'nstp', 'physical_education', 'other',
];
export const SEMESTERS = ['first', 'second', 'summer'];
export const REVIEW_ENTITY_TYPES = ['program', 'subject', 'career_pathway', 'curriculum_version'];
export const REVIEW_STATUSES = ['draft', 'submitted', 'under_review', 'approved', 'rejected', 'published', 'withdrawn'];

export const uuid = z.uuid('Invalid id.');
export const idParams = z.object({ id: uuid });

const lengthMessages = (label, min, max) => ({
  min: `${label} must be at least ${min} character${min === 1 ? '' : 's'}.`,
  max: `${label} must be at most ${max} characters.`,
});

/** Required text, trimmed. */
export function text(label, min, max) {
  const m = lengthMessages(label, min, max);
  return z.string(`${label} is required.`).trim().min(min, m.min).max(max, m.max);
}

/** Optional text: empty becomes null so a field can be cleared. */
export function optionalText(label, max) {
  return z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters.`)
    .nullable()
    .optional()
    .transform((value) => (value === '' ? null : value));
}

/** A list of short texts: trimmed, empty entries and duplicates dropped. */
export function textList(label, maxItems, maxLength) {
  return z
    .array(z.string().trim().max(maxLength, `Each ${label} must be at most ${maxLength} characters.`))
    .max(maxItems, `List at most ${maxItems} ${label}s.`)
    .transform((items) => [...new Set(items.filter((item) => item.length > 0))]);
}

export function nullableNumber(label, min, max) {
  return z
    .number(`${label} must be a number.`)
    .min(min, `${label} cannot be less than ${min}.`)
    .max(max, `${label} cannot be more than ${max}.`)
    .nullable();
}

export function integer(label, min, max) {
  return z
    .number(`${label} must be a number.`)
    .int(`${label} must be a whole number.`)
    .min(min, `${label} cannot be less than ${min}.`)
    .max(max, `${label} cannot be more than ${max}.`);
}

export const displayOrder = integer('Display order', 0, 10000);

export const email = z
  .email('Enter a valid email address.')
  .max(254, 'The email address is too long.')
  .transform((value) => value.toLowerCase());

export const optionalEmail = z
  .union([email, z.literal(''), z.null()])
  .optional()
  .transform((value) => (value === '' ? null : value));

export const httpsUrl = z
  .string()
  .trim()
  .max(500, 'The address must be at most 500 characters.')
  .regex(/^https:\/\/\S+$/, 'Use a full address that starts with https://');

export const optionalHttpsUrl = z
  .union([httpsUrl, z.literal(''), z.null()])
  .optional()
  .transform((value) => (value === '' ? null : value));

export const dateTime = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid date and time.')
  .transform((value) => new Date(value).toISOString());

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25),
});

/** Search text: trimmed, PostgREST wildcard (*) removed. */
export const searchTerm = z
  .string()
  .trim()
  .max(100, 'Search text must be at most 100 characters.')
  .transform((value) => value.replace(/\*/g, ' ').trim());

export const booleanQuery = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');
