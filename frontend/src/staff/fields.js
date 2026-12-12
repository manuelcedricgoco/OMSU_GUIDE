import {
  ANNOUNCEMENT_CATEGORIES,
  CATEGORY_LABELS,
  DOCUMENT_TYPES,
  FAQ_CATEGORIES,
  LINK_CATEGORIES,
  OFFICE_TYPES,
} from '../lib/format.js';
import { msg, t } from '../lib/i18n.js';

/*
 * Form fields of everything staff can edit, in display order. Limits match the
 * API's validators; the API has the last word and its messages appear next to
 * the field they are about.
 *
 * type     text | textarea | list (one item per line) | number | select |
 *          checkbox | datetime | email | url
 * required must be filled in
 * nullable an empty value is saved as "none"
 * width    half or third of the form; full when missing
 * showIf   (values) → whether the field applies
 */
const options = (labels) => Object.entries(labels).map(([value, label]) => ({ value, label }));

const order = {
  name: 'display_order',
  label: msg('Position in the list'),
  type: 'number',
  width: 'half',
  hint: msg('Lower numbers come first.'),
};
const published = { name: 'is_published', label: msg('Show on the public site'), type: 'checkbox' };

export const PROGRAM_FIELDS = [
  { name: 'program_name', label: msg('Program name'), type: 'text', required: true, maxLength: 200 },
  { name: 'program_code', label: msg('Program code'), type: 'text', required: true, maxLength: 30, width: 'half', hint: msg('For example, BSIT.') },
  { name: 'duration_years', label: msg('Duration in years'), type: 'number', nullable: true, width: 'half' },
  { name: 'department_id', label: msg('Department'), type: 'select', required: true },
  { name: 'overview', label: msg('Overview'), type: 'textarea', rows: 6, maxLength: 5000, hint: msg('What the program is, in two or three paragraphs.') },
  { name: 'objectives', label: msg('Program objectives'), type: 'list', rows: 6 },
  { name: 'educational_focus', label: msg('Educational focus'), type: 'textarea', maxLength: 3000, hint: msg('What students spend most of their time learning.') },
  { name: 'skills', label: msg('Skills developed'), type: 'list', rows: 6 },
  { name: 'career_overview', label: msg('Career overview'), type: 'textarea', maxLength: 3000 },
  {
    name: 'admission_requirements',
    label: msg('Admission requirements'),
    type: 'textarea',
    maxLength: 3000,
    hint: msg('Only requirements the university has officially published.'),
  },
];

export const SUBJECT_FIELDS = [
  { name: 'subject_code', label: msg('Subject code'), type: 'text', required: true, maxLength: 30, width: 'half', hint: msg('As printed in the curriculum, for example IT 201.') },
  { name: 'category', label: msg('Category'), type: 'select', required: true, width: 'half', options: options(CATEGORY_LABELS) },
  { name: 'subject_name', label: msg('Subject title'), type: 'text', required: true, maxLength: 200 },
  { name: 'department_id', label: msg('Department'), type: 'select', nullable: true, emptyLabel: msg('Shared by all departments') },
  { name: 'units', label: msg('Units'), type: 'number', nullable: true, width: 'third' },
  { name: 'lecture_units', label: msg('Lecture units'), type: 'number', nullable: true, width: 'third' },
  { name: 'laboratory_units', label: msg('Laboratory units'), type: 'number', nullable: true, width: 'third' },
  {
    name: 'description',
    label: msg('Official description'),
    type: 'textarea',
    rows: 6,
    maxLength: 3000,
    hint: msg('Copied from the official syllabus or curriculum, word for word.'),
  },
  {
    name: 'simplified_description',
    label: msg('In plain words'),
    type: 'textarea',
    maxLength: 2000,
    hint: msg('A short explanation for a Grade 12 student. Shown apart from the official description.'),
  },
  { name: 'learning_outcomes', label: msg('What students learn to do'), type: 'list' },
  { name: 'activities', label: msg('Typical activities'), type: 'list' },
  { name: 'sample_projects', label: msg('Sample projects'), type: 'list' },
  { name: 'skills', label: msg('Skills'), type: 'list' },
];

export const CAREER_PROGRAM_FIELD = { name: 'program_id', label: msg('Program'), type: 'select', required: true };
export const CAREER_FIELDS = [
  { name: 'career_title', label: msg('Career title'), type: 'text', required: true, maxLength: 160 },
  { name: 'industry', label: msg('Industry'), type: 'text', maxLength: 120, width: 'half' },
  { ...order },
  { name: 'description', label: msg('What the work is like'), type: 'textarea', maxLength: 2000 },
  { name: 'required_skills', label: msg('Skills used'), type: 'list' },
  { name: 'workplace_examples', label: msg('Where people work'), type: 'list' },
  { name: 'is_regulated', label: msg('Needs a license or board exam'), type: 'checkbox' },
  {
    name: 'regulation_note',
    label: msg('License or exam required'),
    type: 'textarea',
    maxLength: 1000,
    hint: msg('For example: graduates must pass the Licensure Examination for Professional Teachers before teaching.'),
    showIf: (values) => values.is_regulated,
  },
];

export const CURRICULUM_FIELDS = [
  { name: 'version_name', label: msg('Version name'), type: 'text', required: true, maxLength: 120, hint: msg('For example, BSIT Curriculum 2026.') },
  { name: 'effective_school_year', label: msg('Starts in school year'), type: 'text', required: true, maxLength: 9, width: 'half', hint: msg('For example, 2026-2027.') },
  { name: 'approval_reference', label: msg('Approval reference'), type: 'text', maxLength: 200, width: 'half', hint: msg('Board resolution or memorandum number.') },
  { name: 'notes', label: msg('Notes for readers'), type: 'textarea', maxLength: 2000 },
];

export const ANNOUNCEMENT_FIELDS = [
  { name: 'title', label: msg('Title'), type: 'text', required: true, maxLength: 200 },
  { name: 'category', label: msg('Category'), type: 'select', required: true, options: options(ANNOUNCEMENT_CATEGORIES), width: 'half', initial: 'general' },
  {
    name: 'status',
    label: msg('Status'),
    type: 'select',
    required: true,
    width: 'half',
    initial: 'draft',
    options: options({ draft: msg('Draft'), published: msg('Published'), archived: msg('Archived') }),
  },
  { name: 'content', label: msg('Announcement'), type: 'textarea', required: true, rows: 8, maxLength: 10000 },
  { name: 'start_date', label: msg('Show from'), type: 'datetime', width: 'half', hint: msg('Leave blank to show it right away.') },
  { name: 'expiry_date', label: msg('Show until'), type: 'datetime', nullable: true, width: 'half', hint: msg('Leave blank to keep showing it.') },
];

export const FAQ_FIELDS = [
  { name: 'question', label: msg('Question'), type: 'text', required: true, maxLength: 300 },
  { name: 'answer', label: msg('Answer'), type: 'textarea', required: true, rows: 6, maxLength: 4000 },
  { name: 'category', label: msg('Topic'), type: 'select', required: true, options: options(FAQ_CATEGORIES), width: 'half', initial: 'general' },
  { ...order },
  { ...published },
];

export const GLOSSARY_FIELDS = [
  { name: 'term', label: msg('Term'), type: 'text', required: true, maxLength: 120 },
  { name: 'definition', label: msg('Definition'), type: 'textarea', required: true, rows: 4, maxLength: 2000 },
  { name: 'related_terms', label: msg('Related terms'), type: 'list', rows: 3, hint: msg('Other glossary terms, spelled the same way. One per line.') },
  { ...published },
];

export const LINK_FIELDS = [
  { name: 'label', label: msg('Link text'), type: 'text', required: true, maxLength: 120 },
  { name: 'url', label: msg('Web address'), type: 'url', required: true, maxLength: 500, hint: msg('Starts with https://') },
  { name: 'description', label: msg('Description'), type: 'textarea', rows: 3, maxLength: 500 },
  { name: 'category', label: msg('Group'), type: 'select', required: true, options: options(LINK_CATEGORIES), width: 'half', initial: 'official' },
  { ...order },
  { ...published },
];

export const OFFICE_FIELDS = [
  { name: 'name', label: msg('Name'), type: 'text', required: true, maxLength: 160 },
  { name: 'office_type', label: msg('Kind'), type: 'select', required: true, options: options(OFFICE_TYPES), width: 'half', initial: 'office' },
  { name: 'department_id', label: msg('Department'), type: 'select', nullable: true, emptyLabel: msg('None'), width: 'half' },
  { name: 'description', label: msg('What it does'), type: 'textarea', rows: 4, maxLength: 2000 },
  { name: 'services', label: msg('Services'), type: 'list' },
  { name: 'location', label: msg('Location'), type: 'text', maxLength: 200, width: 'half' },
  { name: 'office_hours', label: msg('Office hours'), type: 'text', maxLength: 200, width: 'half' },
  { name: 'contact_email', label: msg('Email'), type: 'email', width: 'half' },
  { name: 'contact_number', label: msg('Phone'), type: 'text', maxLength: 60, width: 'half' },
  { ...order },
  { ...published },
];

export const DEPARTMENT_FIELDS = [
  { name: 'name', label: msg('Department name'), type: 'text', required: true, maxLength: 160 },
  { name: 'code', label: msg('Code'), type: 'text', required: true, maxLength: 20, width: 'half', hint: msg('For example, CSD.') },
  { name: 'is_active', label: msg('Active'), type: 'checkbox', initial: true, hint: msg('Inactive departments are not offered when adding records.') },
  { name: 'description', label: msg('Description'), type: 'textarea', rows: 4, maxLength: 2000 },
  { name: 'location', label: msg('Location'), type: 'text', maxLength: 200, width: 'half' },
  { name: 'contact_number', label: msg('Phone'), type: 'text', maxLength: 60, width: 'half' },
  { name: 'contact_email', label: msg('Email'), type: 'email', width: 'half' },
];

export const INTEREST_CATEGORY_FIELDS = [
  { name: 'name', label: msg('Name'), type: 'text', required: true, maxLength: 80, width: 'half' },
  { name: 'slug', label: msg('Short id'), type: 'text', required: true, maxLength: 40, width: 'half', hint: msg('Lowercase letters, numbers and underscores.') },
  { name: 'description', label: msg('Description'), type: 'textarea', rows: 2, maxLength: 500 },
  { ...order },
  { name: 'is_active', label: msg('Used in the interest check'), type: 'checkbox', initial: true },
];

export const QUESTION_FIELDS = [
  { name: 'prompt', label: msg('Question'), type: 'text', required: true, maxLength: 300 },
  { name: 'help_text', label: msg('Help text'), type: 'text', maxLength: 300 },
  { name: 'allow_multiple', label: msg('Visitors may choose several answers'), type: 'checkbox' },
  {
    name: 'max_choices',
    label: msg('Most answers allowed'),
    type: 'number',
    nullable: true,
    width: 'half',
    hint: msg('Leave blank for no limit.'),
    showIf: (values) => values.allow_multiple,
  },
  { ...order },
  { name: 'is_active', label: msg('Ask this question'), type: 'checkbox', initial: true },
];

export const SETTINGS_FIELDS = [
  { name: 'platform_name', label: msg('Site name'), type: 'text', required: true, maxLength: 80, width: 'half' },
  { name: 'campus_name', label: msg('Campus'), type: 'text', required: true, maxLength: 200, width: 'half' },
  { name: 'university_name', label: msg('University'), type: 'text', required: true, maxLength: 200 },
  { name: 'tagline', label: msg('Tagline'), type: 'text', required: true, maxLength: 200 },
  { name: 'disclaimer', label: msg('Disclaimer'), type: 'textarea', required: true, rows: 5, maxLength: 3000, hint: msg('Shown at the bottom of every page.') },
  { name: 'contact_email', label: msg('Contact email'), type: 'email', width: 'half' },
  { name: 'contact_number', label: msg('Phone'), type: 'text', maxLength: 60, width: 'half' },
  { name: 'address', label: msg('Address'), type: 'text', maxLength: 300 },
  { name: 'website_url', label: msg('University website'), type: 'url', width: 'half', hint: msg('Starts with https://') },
  { name: 'facebook_url', label: msg('Facebook page'), type: 'url', width: 'half', hint: msg('Starts with https://') },
];

export const DOCUMENT_FIELDS = [
  { name: 'title', label: msg('Title'), type: 'text', required: true, maxLength: 200 },
  { name: 'document_type', label: msg('Kind'), type: 'select', required: true, options: options(DOCUMENT_TYPES), width: 'half', initial: 'curriculum' },
  { name: 'program_id', label: msg('Program'), type: 'select', nullable: true, emptyLabel: msg('Not for one program'), width: 'half' },
];

// ---------------------------------------------------------------------------
// Between records and forms
// ---------------------------------------------------------------------------
const pad = (number) => String(number).padStart(2, '0');

/** An ISO time as a value for <input type="datetime-local">, in this computer's time zone. */
export function toLocalDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Form values (strings and booleans) for a record; pass null for a new one. */
export function toFormValues(fields, record) {
  return Object.fromEntries(
    fields.map((field) => {
      const value = record ? record[field.name] : field.initial;
      switch (field.type) {
        case 'list':
          return [field.name, (value ?? []).join('\n')];
        case 'checkbox':
          return [field.name, Boolean(value)];
        case 'datetime':
          return [field.name, toLocalDateTime(value)];
        default:
          return [field.name, value === null || value === undefined ? '' : String(value)];
      }
    }),
  );
}

function toApiValue(field, value) {
  switch (field.type) {
    case 'list':
      return value
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean);
    case 'checkbox':
      return Boolean(value);
    case 'number': {
      const text = value.trim();
      if (text === '') return field.nullable ? null : undefined;
      // Anything that is not a number goes to the API as typed, for its message.
      return Number.isNaN(Number(text)) ? text : Number(text);
    }
    case 'datetime':
      if (!value) return field.nullable ? null : undefined;
      return new Date(value).toISOString();
    case 'select':
      return value || (field.nullable ? null : value);
    default:
      return value.trim();
  }
}

/** The API body for form values; fields that do not apply or are left out of the body are skipped. */
export function toPayload(fields, values) {
  const payload = {};
  for (const field of fields) {
    if (field.showIf && !field.showIf(values)) continue;
    const value = toApiValue(field, values[field.name]);
    if (value !== undefined) payload[field.name] = value;
  }
  return payload;
}

/** Messages for required fields that are still empty, by field name. */
export function missingFields(fields, values) {
  const errors = {};
  for (const field of fields) {
    if (!field.required || (field.showIf && !field.showIf(values))) continue;
    if (String(values[field.name] ?? '').trim() === '') {
      const label = t(field.label);
      errors[field.name] =
        field.type === 'select' ? t('Choose the {field}.', { field: label.toLowerCase() }) : t('{field} is required.', { field: label });
    }
  }
  return errors;
}

/** A record's value as a reviewer reads it: text, a list, or null when empty. */
export function readableValue(field, value) {
  if (value === null || value === undefined || value === '') return null;
  if (Array.isArray(value)) return value.length > 0 ? value : null;
  if (typeof value === 'boolean') return value ? t('Yes') : t('No');
  if (field?.type === 'select') return t(field.options?.find((option) => option.value === value)?.label ?? String(value));
  return String(value);
}
