import { z } from 'zod';
import { SUBJECT_CATEGORIES, email, optionalEmail, optionalText, pagination, searchTerm, text, uuid } from './common.js';
import { programCode } from './academic.js';
import { password } from './site.js';

export const codeParams = z.object({ code: programCode });
export const departmentCodeParams = z.object({
  code: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/, 'Unknown department code.'),
});

export const programListQuery = z.object({
  q: searchTerm.optional(),
  department: z.string().trim().max(20).optional(),
});

export const curriculumQuery = z.object({ version: uuid.optional() });

export const subjectListQuery = pagination.extend({
  q: searchTerm.optional(),
  category: z.enum(SUBJECT_CATEGORIES).optional(),
  department: z.string().trim().max(20).optional(),
  page_size: z.coerce.number().int().min(1).max(100).default(30),
});

export const careerListQuery = z.object({
  q: searchTerm.optional(),
  program: z.string().trim().max(30).optional(),
});

export const compareQuery = z.object({
  programs: z
    .string('Choose two or three programs to compare.')
    .transform((value) => [...new Set(value.split(',').map((code) => code.trim()).filter(Boolean))])
    .pipe(
      z
        .array(programCode)
        .min(2, 'Choose at least two programs to compare.')
        .max(3, 'You can compare up to three programs at a time.'),
    ),
});

export const searchQuery = z.object({
  q: searchTerm.pipe(z.string().min(2, 'Type at least 2 characters to search.')),
});

export const announcementQuery = z.object({
  category: z.enum(['admission', 'enrollment', 'academic', 'scholarship', 'event', 'general']).optional(),
});

export const faqQuery = z.object({
  category: z.enum(['general', 'admission', 'programs', 'curriculum', 'enrollment', 'careers', 'platform']).optional(),
});

export const assessmentBody = z.object({
  answers: z
    .array(
      z.object({
        question_id: uuid,
        option_ids: z.array(uuid).min(1, 'Choose an answer.').max(10),
      }),
    )
    .min(1, 'Answer at least one question.')
    .max(50),
});

export const forgotBody = z.object({ email, language: z.enum(['en', 'fil']).default('en') });

export const resetBody = z.object({
  token: z.string('This link is not complete.').regex(/^[\w.-]{20,200}$/, 'This link is not complete.'),
  password,
});

export const askBody = z.object({
  question: text('Question', 2, 500),
  // The program whose page the visitor is reading.
  program: programCode.nullable().optional(),
  // The last few questions, so that "How about second year?" makes sense.
  history: z
    .array(z.object({ question: z.string().trim().max(500), answer: z.string().trim().max(4000) }))
    .max(3)
    .default([]),
  language: z.enum(['en', 'fil']).default('en'),
  // Whether the visitor agreed to have AI write the answer.
  ai: z.boolean().default(false),
});

export const feedbackBody = z.object({
  target_type: z.enum(['program', 'subject', 'curriculum', 'department', 'career', 'page', 'other']).default('page'),
  target_id: uuid.nullable().optional(),
  target_label: optionalText('Page or record', 200),
  page_url: optionalText('Page address', 500),
  message: text('Message', 10, 2000),
  email: optionalEmail,
  // Honeypot: people never see this field; automated scripts tend to fill it.
  website: z.string().max(200).optional(),
});
