import { z } from 'zod';
import {
  dateTime,
  displayOrder,
  email,
  httpsUrl,
  integer,
  optionalEmail,
  optionalHttpsUrl,
  optionalText,
  text,
  textList,
  uuid,
} from './common.js';

// ---------------------------------------------------------------------------
// Departments and the campus directory
// ---------------------------------------------------------------------------
const departmentFields = {
  code: z
    .string('Department code is required.')
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/, 'Department codes use letters, numbers, dots, hyphens or underscores (up to 20 characters).'),
  name: text('Department name', 2, 160),
  description: optionalText('Description', 2000),
  contact_email: optionalEmail,
  contact_number: optionalText('Contact number', 60),
  location: optionalText('Location', 200),
  is_active: z.boolean(),
};
export const departmentCreate = z.object({ ...departmentFields, is_active: departmentFields.is_active.default(true) });
export const departmentUpdate = z.object(departmentFields).partial();

const officeFields = {
  name: text('Name', 2, 160),
  office_type: z.enum(['office', 'facility', 'service']),
  description: optionalText('Description', 2000),
  location: optionalText('Location', 200),
  contact_email: optionalEmail,
  contact_number: optionalText('Contact number', 60),
  office_hours: optionalText('Office hours', 200),
  services: textList('service', 20, 160),
  department_id: uuid.nullable(),
  display_order: displayOrder,
  is_published: z.boolean(),
};
export const officeCreate = z.object({
  ...officeFields,
  office_type: officeFields.office_type.default('office'),
  services: officeFields.services.default([]),
  department_id: officeFields.department_id.optional().default(null),
  display_order: officeFields.display_order.default(0),
  is_published: officeFields.is_published.default(false),
});
export const officeUpdate = z.object(officeFields).partial();

// ---------------------------------------------------------------------------
// Announcements and the information hub
// ---------------------------------------------------------------------------
const announcementFields = {
  title: text('Title', 3, 200),
  content: text('Content', 1, 10000),
  category: z.enum(['admission', 'enrollment', 'academic', 'scholarship', 'event', 'general']),
  start_date: dateTime,
  expiry_date: dateTime.nullable(),
  status: z.enum(['draft', 'published', 'archived']),
};
const endsAfterStart = (value) =>
  !value.expiry_date || !value.start_date || new Date(value.expiry_date) > new Date(value.start_date);
const endMessage = { message: 'The end date must come after the start date.', path: ['expiry_date'] };

export const announcementCreate = z
  .object({
    ...announcementFields,
    category: announcementFields.category.default('general'),
    start_date: announcementFields.start_date.optional(),
    expiry_date: announcementFields.expiry_date.optional(),
    status: announcementFields.status.default('draft'),
  })
  .refine(endsAfterStart, endMessage);
export const announcementUpdate = z.object(announcementFields).partial().refine(endsAfterStart, endMessage);

const faqFields = {
  question: text('Question', 5, 300),
  answer: text('Answer', 5, 4000),
  category: z.enum(['general', 'admission', 'programs', 'curriculum', 'enrollment', 'careers', 'platform']),
  display_order: displayOrder,
  is_published: z.boolean(),
};
export const faqCreate = z.object({
  ...faqFields,
  category: faqFields.category.default('general'),
  display_order: faqFields.display_order.default(0),
  is_published: faqFields.is_published.default(false),
});
export const faqUpdate = z.object(faqFields).partial();

const glossaryFields = {
  term: text('Term', 2, 120),
  definition: text('Definition', 5, 2000),
  related_terms: textList('related term', 10, 120),
  is_published: z.boolean(),
};
export const glossaryCreate = z.object({
  ...glossaryFields,
  related_terms: glossaryFields.related_terms.default([]),
  is_published: glossaryFields.is_published.default(false),
});
export const glossaryUpdate = z.object(glossaryFields).partial();

const linkFields = {
  label: text('Label', 2, 120),
  url: httpsUrl,
  description: optionalText('Description', 500),
  category: z.enum(['official', 'admission', 'scholarship', 'government', 'other']),
  display_order: displayOrder,
  is_published: z.boolean(),
};
export const linkCreate = z.object({
  ...linkFields,
  category: linkFields.category.default('official'),
  display_order: linkFields.display_order.default(0),
  is_published: linkFields.is_published.default(false),
});
export const linkUpdate = z.object(linkFields).partial();

export const settingsUpdate = z
  .object({
    platform_name: text('Platform name', 2, 80),
    university_name: text('University name', 2, 200),
    campus_name: text('Campus name', 2, 200),
    tagline: text('Tagline', 2, 200),
    disclaimer: text('Disclaimer', 10, 3000),
    contact_email: optionalEmail,
    contact_number: optionalText('Contact number', 60),
    address: optionalText('Address', 300),
    website_url: optionalHttpsUrl,
    facebook_url: optionalHttpsUrl,
    assistant_enabled: z.boolean(),
  })
  .partial();

// ---------------------------------------------------------------------------
// Interest assessment
// ---------------------------------------------------------------------------
const categoryFields = {
  slug: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{1,39}$/, 'Use 2 to 40 lowercase letters, numbers or underscores, starting with a letter.'),
  name: text('Name', 2, 80),
  description: optionalText('Description', 500),
  display_order: displayOrder,
  is_active: z.boolean(),
};
export const interestCategoryCreate = z.object({
  ...categoryFields,
  display_order: categoryFields.display_order.default(0),
  is_active: categoryFields.is_active.default(true),
});
export const interestCategoryUpdate = z.object(categoryFields).partial();

const questionFields = {
  prompt: text('Question', 5, 300),
  help_text: optionalText('Help text', 300),
  allow_multiple: z.boolean(),
  max_choices: integer('Maximum choices', 2, 10).nullable(),
  display_order: displayOrder,
  is_active: z.boolean(),
};
const choicesMatch = (value) => !value.max_choices || value.allow_multiple !== false;
const choicesMessage = {
  message: 'A maximum number of choices only applies to questions that allow several answers.',
  path: ['max_choices'],
};
export const questionCreate = z
  .object({
    ...questionFields,
    allow_multiple: questionFields.allow_multiple.default(false),
    max_choices: questionFields.max_choices.optional().default(null),
    display_order: questionFields.display_order.default(0),
    is_active: questionFields.is_active.default(true),
  })
  .refine(choicesMatch, choicesMessage);
export const questionUpdate = z.object(questionFields).partial().refine(choicesMatch, choicesMessage);

export const optionCreate = z.object({
  question_id: uuid,
  label: text('Answer option', 1, 200),
  display_order: displayOrder.default(0),
});
export const optionUpdate = z.object({ label: text('Answer option', 1, 200), display_order: displayOrder }).partial();

const weightList = z
  .array(z.object({ category_id: uuid, weight: integer('Weight', 1, 5) }))
  .max(30)
  .refine((items) => new Set(items.map((item) => item.category_id)).size === items.length, 'Each category can appear only once.');
export const optionWeightsBody = z.object({ weights: weightList });
export const programCategoriesBody = z.object({ categories: weightList });

// ---------------------------------------------------------------------------
// Feedback (staff side)
// ---------------------------------------------------------------------------
export const feedbackUpdate = z
  .object({
    status: z.enum(['pending', 'reviewed', 'resolved', 'rejected']),
    admin_notes: optionalText('Notes', 2000),
  })
  .partial();

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------
export const DOCUMENT_TYPES = ['curriculum', 'program_guide', 'prospectus', 'memorandum', 'other'];

// Multipart fields arrive as strings; empty means "not linked".
const formUuid = z
  .union([uuid, z.literal(''), z.null()])
  .optional()
  .transform((value) => (value ? value : null));

export const documentUpload = z.object({
  title: text('Title', 3, 200),
  document_type: z.enum(DOCUMENT_TYPES).default('other'),
  department_id: formUuid,
  program_id: formUuid,
});
export const documentUpdate = z
  .object({
    title: text('Title', 3, 200),
    document_type: z.enum(DOCUMENT_TYPES),
    department_id: uuid.nullable(),
    program_id: uuid.nullable(),
  })
  .partial();
export const documentVerify = z.object({
  is_public: z.boolean().default(false),
  review_notes: optionalText('Notes', 1000),
});
export const documentReject = z.object({ review_notes: text('Reason', 5, 1000) });
export const documentVisibility = z.object({ is_public: z.boolean() });

// ---------------------------------------------------------------------------
// Staff accounts
// ---------------------------------------------------------------------------
export const STAFF_ROLES = ['department_rep', 'content_admin', 'system_admin'];

export const password = z
  .string('Enter a password.')
  .min(10, 'Use at least 10 characters.')
  .max(72, 'Use at most 72 characters.')
  .regex(/[A-Za-z]/, 'Include at least one letter.')
  .regex(/[0-9]/, 'Include at least one number.');

const repNeedsDepartment = (value) => value.role !== 'department_rep' || Boolean(value.department_id);
const repMessage = { message: 'Choose the department this representative belongs to.', path: ['department_id'] };

export const userCreate = z
  .object({
    email,
    full_name: text('Full name', 2, 120),
    role: z.enum(STAFF_ROLES, 'Choose a role.'),
    department_id: uuid.nullable().optional().default(null),
    temporary_password: password,
  })
  .refine(repNeedsDepartment, repMessage);

export const userUpdate = z
  .object({
    full_name: text('Full name', 2, 120),
    role: z.enum(STAFF_ROLES),
    department_id: uuid.nullable(),
    is_active: z.boolean(),
  })
  .partial();

export const passwordReset = z.object({ temporary_password: password });
export const passwordChange = z.object({ password });

export const sampleVerifyBody = z.object({
  table: z.enum([
    'departments', 'programs', 'subjects', 'curriculum_versions', 'career_pathways',
    'announcements', 'campus_offices', 'faqs', 'glossary_terms', 'external_links',
  ]),
  id: uuid,
});
