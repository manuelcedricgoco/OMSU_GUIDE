import { getLocale, msg, t } from './i18n.js';

/** Makes a formatter once for each language it is used in. */
function perLanguage(make) {
  const made = new Map();
  return () => {
    const locale = getLocale();
    if (!made.has(locale)) made.set(locale, make(locale));
    return made.get(locale);
  };
}

const number = perLanguage((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
const longDate = perLanguage((locale) => new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric' }));
const dateTime = perLanguage((locale) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }));
const list = perLanguage((locale) => new Intl.ListFormat(locale, { type: 'conjunction' }));

export function formatNumber(value) {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return '—';
  return number().format(Number(value));
}

export function plural(count, one, many = `${one}s`) {
  return `${formatNumber(count)} ${t(Number(count) === 1 ? one : many)}`;
}

export const formatUnits = (value) => plural(Number(value ?? 0), 'unit');

/** "A, B and C" */
export const formatList = (items) => list().format(items);

export function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : longDate().format(date);
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dateTime().format(date);
}

export function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!size) return '';
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

const YEARS = [msg('First Year'), msg('Second Year'), msg('Third Year'), msg('Fourth Year'), msg('Fifth Year'), msg('Sixth Year')];
const SEMESTERS = { first: msg('First Semester'), second: msg('Second Semester'), summer: msg('Summer / Midyear') };
export const SEMESTER_ORDER = { first: 1, second: 2, summer: 3 };

export const yearLabel = (year) => (YEARS[year - 1] ? t(YEARS[year - 1]) : t('Year {number}', { number: year }));
export const semesterLabel = (semester) => t(SEMESTERS[semester] ?? semester);
export const termLabel = (year, semester) => `${yearLabel(year)}, ${semesterLabel(semester)}`;
/** Anchor id of a term in the curriculum viewer, e.g. "y1-first". */
export const termKey = (year, semester) => `y${year}-${semester}`;

export const CATEGORY_LABELS = {
  general_education: msg('General education'),
  core: msg('Core'),
  major: msg('Major'),
  professional: msg('Professional'),
  elective: msg('Elective'),
  minor: msg('Minor'),
  practicum: msg('Practicum'),
  nstp: msg('NSTP'),
  physical_education: msg('Physical education'),
  other: msg('Other'),
};
export const categoryLabel = (category) => t(CATEGORY_LABELS[category] ?? CATEGORY_LABELS.other);

/** Short tags shown in curriculum rows; core and major subjects carry none. */
const CATEGORY_TAGS = {
  general_education: msg('GE'),
  professional: msg('Professional'),
  elective: msg('Elective'),
  minor: msg('Minor'),
  practicum: msg('Practicum'),
  nstp: msg('NSTP'),
  physical_education: msg('PE'),
  other: msg('Other'),
};
export const categoryTag = (category) => (CATEGORY_TAGS[category] ? t(CATEGORY_TAGS[category]) : null);

/** "2023-2024" → "2023–2024" */
export const formatSchoolYear = (value) => (value ? String(value).replace('-', '–') : '');

export const ANNOUNCEMENT_CATEGORIES = {
  admission: msg('Admission'),
  enrollment: msg('Enrollment'),
  academic: msg('Academic'),
  scholarship: msg('Scholarship'),
  event: msg('Event'),
  general: msg('General'),
};

export const FAQ_CATEGORIES = {
  general: msg('General'),
  admission: msg('Admission'),
  programs: msg('Programs'),
  curriculum: msg('Curriculum'),
  enrollment: msg('Enrollment'),
  careers: msg('Careers'),
  platform: msg('Using OMSU-GUIDE'),
};

export const LINK_CATEGORIES = {
  official: msg('University'),
  admission: msg('Admission'),
  scholarship: msg('Scholarships'),
  government: msg('Government'),
  other: msg('Other'),
};

export const OFFICE_TYPES = { office: msg('Office'), facility: msg('Facility'), service: msg('Student service') };

export const DOCUMENT_TYPES = {
  curriculum: msg('Curriculum'),
  program_guide: msg('Program guide'),
  prospectus: msg('Prospectus'),
  memorandum: msg('Memorandum'),
  other: msg('Document'),
};

export const FEEDBACK_TARGETS = {
  program: msg('A program'),
  subject: msg('A subject'),
  curriculum: msg('A curriculum'),
  department: msg('A department'),
  career: msg('A career'),
  page: msg('A page on this site'),
  other: msg('Something else'),
};
