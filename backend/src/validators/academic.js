import { z } from 'zod';
import {
  SEMESTERS,
  SUBJECT_CATEGORIES,
  displayOrder,
  integer,
  nullableNumber,
  optionalText,
  text,
  textList,
  uuid,
} from './common.js';

// A short note that travels with edits to a published record (change request).
const changeSummary = { change_summary: optionalText('Change summary', 500) };

// ---------------------------------------------------------------------------
// Programs
// ---------------------------------------------------------------------------
export const programCode = z
  .string('Program code is required.')
  .trim()
  .regex(
    /^[A-Za-z][A-Za-z0-9._()-]{0,29}$/,
    'Program codes start with a letter and use letters, numbers, dots, hyphens or parentheses (up to 30 characters).',
  );

const programFields = {
  department_id: uuid,
  program_name: text('Program name', 3, 200),
  program_code: programCode,
  overview: optionalText('Overview', 5000),
  objectives: textList('objective', 20, 500),
  educational_focus: optionalText('Educational focus', 3000),
  duration_years: integer('Duration', 1, 6).nullable(),
  career_overview: optionalText('Career overview', 3000),
  skills: textList('skill', 30, 120),
  admission_requirements: optionalText('Admission requirements', 3000),
};

export const programCreate = z.object({
  ...programFields,
  objectives: programFields.objectives.default([]),
  skills: programFields.skills.default([]),
  duration_years: programFields.duration_years.optional(),
});
export const programUpdate = z.object(programFields).partial().extend(changeSummary);
export const PROGRAM_CHANGE_FIELDS = Object.keys(programFields);

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------
export const subjectCode = z
  .string('Subject code is required.')
  .trim()
  .transform((value) => value.replace(/\s+/g, ' '))
  .pipe(
    z.string().regex(
      /^[A-Za-z0-9][A-Za-z0-9 ._()/-]{0,29}$/,
      'Subject codes use letters, numbers, spaces, dots, slashes, hyphens or parentheses (up to 30 characters).',
    ),
  );

const subjectFields = {
  subject_code: subjectCode,
  subject_name: text('Subject title', 2, 200),
  description: optionalText('Official description', 3000),
  simplified_description: optionalText('Simplified description', 2000),
  units: nullableNumber('Units', 0, 30),
  lecture_units: nullableNumber('Lecture units', 0, 30),
  laboratory_units: nullableNumber('Laboratory units', 0, 30),
  category: z.enum(SUBJECT_CATEGORIES, 'Choose a subject category.'),
  learning_outcomes: textList('learning outcome', 20, 300),
  activities: textList('activity', 20, 300),
  sample_projects: textList('sample project', 20, 300),
  skills: textList('skill', 20, 120),
  department_id: uuid.nullable(),
};

export const subjectCreate = z.object({
  ...subjectFields,
  units: subjectFields.units.optional(),
  lecture_units: subjectFields.lecture_units.optional(),
  laboratory_units: subjectFields.laboratory_units.optional(),
  category: subjectFields.category.default('major'),
  learning_outcomes: subjectFields.learning_outcomes.default([]),
  activities: subjectFields.activities.default([]),
  sample_projects: subjectFields.sample_projects.default([]),
  skills: subjectFields.skills.default([]),
  department_id: subjectFields.department_id.optional().default(null),
});
export const subjectUpdate = z.object(subjectFields).partial().extend(changeSummary);
export const SUBJECT_CHANGE_FIELDS = Object.keys(subjectFields);

// ---------------------------------------------------------------------------
// Career pathways
// ---------------------------------------------------------------------------
const careerFields = {
  career_title: text('Career title', 2, 160),
  description: optionalText('Description', 2000),
  required_skills: textList('skill', 20, 120),
  industry: optionalText('Industry', 120),
  workplace_examples: textList('workplace example', 20, 160),
  is_regulated: z.boolean(),
  regulation_note: optionalText('Licensing note', 1000),
  display_order: displayOrder,
};

const regulatedNeedsNote = (value) => !value.is_regulated || Boolean(value.regulation_note);
const regulatedMessage = {
  message: 'Explain the license or exam requirement for a regulated career.',
  path: ['regulation_note'],
};

export const careerCreate = z
  .object({
    program_id: uuid,
    ...careerFields,
    required_skills: careerFields.required_skills.default([]),
    workplace_examples: careerFields.workplace_examples.default([]),
    is_regulated: careerFields.is_regulated.default(false),
    display_order: careerFields.display_order.default(0),
  })
  .refine(regulatedNeedsNote, regulatedMessage);
export const careerUpdate = z.object(careerFields).partial().extend(changeSummary);
export const CAREER_CHANGE_FIELDS = Object.keys(careerFields);

// ---------------------------------------------------------------------------
// Curriculum versions and their subjects
// ---------------------------------------------------------------------------
export const schoolYear = z
  .string('School year is required.')
  .trim()
  .regex(/^\d{4}-\d{4}$/, 'Enter the school year as two consecutive years, for example 2026-2027.')
  .refine((value) => Number(value.slice(5)) === Number(value.slice(0, 4)) + 1, {
    message: 'The second year must follow the first, for example 2026-2027.',
  });

const versionFields = {
  version_name: text('Version name', 3, 120),
  effective_school_year: schoolYear,
  approval_reference: optionalText('Approval reference', 200),
  notes: optionalText('Notes', 2000),
};

export const curriculumCreate = z.object({ program_id: uuid, ...versionFields });
export const curriculumUpdate = z
  .object({ ...versionFields, document_id: uuid.nullable() })
  .partial();
export const curriculumClone = z.object({
  version_name: versionFields.version_name,
  effective_school_year: schoolYear,
});

export const curriculumEntryCreate = z.object({
  subject_id: uuid,
  year_level: integer('Year level', 1, 6),
  semester: z.enum(SEMESTERS, 'Choose a term.'),
  subject_category: z.enum(SUBJECT_CATEGORIES).optional(),
  display_order: displayOrder.optional(),
  notes: optionalText('Notes', 500),
});
export const curriculumEntryUpdate = curriculumEntryCreate.omit({ subject_id: true }).partial();

export const requisiteCreate = z.object({
  prerequisite_subject_id: uuid,
  requisite_type: z.enum(['prerequisite', 'corequisite']).default('prerequisite'),
});

export const entryParams = z.object({ id: uuid, entryId: uuid });
export const requisiteParams = z.object({ id: uuid, requisiteId: uuid });

// ---------------------------------------------------------------------------
// Curriculum files read by AI (SRS Part XV, item 3)
// ---------------------------------------------------------------------------
const MAX_READ_ROWS = 150;

const requisiteCodes = z
  .array(z.string().trim().max(30, 'Each requisite code must be at most 30 characters.'))
  .max(10, 'List at most 10 requisites for a subject.')
  .transform((items) => [...new Set(items.map((item) => item.replace(/\s+/g, ' ')).filter((item) => item.length > 0))]);

const readRowFields = {
  units: nullableNumber('Units', 0, 30),
  lecture_units: nullableNumber('Lecture units', 0, 30),
  laboratory_units: nullableNumber('Laboratory units', 0, 30),
  year_level: integer('Year level', 1, 6),
  semester: z.enum(SEMESTERS, 'Choose a term.'),
  category: z.enum(SUBJECT_CATEGORIES, 'Choose a subject category.'),
  prerequisites: requisiteCodes,
  corequisites: requisiteCodes,
  note: z.string().trim().max(500, 'Notes must be at most 500 characters.').default(''),
  checked: z.boolean(),
};

// Saved while staff are still checking, so a code or title may still be wrong.
const readRowDraft = z.object({
  subject_code: z.string().trim().max(60, 'Subject codes must be at most 60 characters.'),
  subject_name: z.string().trim().max(300, 'Subject titles must be at most 300 characters.'),
  ...readRowFields,
});
// What the curriculum is made from: every row must fit the subject list.
const readRow = z.object({ subject_code: subjectCode, subject_name: text('Subject title', 2, 200), ...readRowFields });

export const readingStart = z.object({ document_id: uuid });
export const readingSave = z.object({
  rows: z.array(readRowDraft).max(MAX_READ_ROWS, `Keep at most ${MAX_READ_ROWS} subjects.`),
});
export const readingApply = z.object({
  rows: z.array(readRow).min(1, 'Keep at least one subject.').max(MAX_READ_ROWS, `Keep at most ${MAX_READ_ROWS} subjects.`),
  version_name: versionFields.version_name,
  effective_school_year: schoolYear,
});

// ---------------------------------------------------------------------------
// Review workflow
// ---------------------------------------------------------------------------
export const submitBody = z.object({ summary: optionalText('Summary', 500) });
export const approveBody = z.object({ notes: optionalText('Notes', 2000) });
export const rejectBody = z.object({
  notes: text('Correction notes', 5, 2000),
});
export const publishBody = z.object({ archive_previous: z.boolean().default(false) });
