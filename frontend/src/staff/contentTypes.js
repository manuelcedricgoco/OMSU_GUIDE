import { ANNOUNCEMENT_CATEGORIES, FAQ_CATEGORIES, LINK_CATEGORIES, OFFICE_TYPES, formatDate } from '../lib/format.js';
import { msg, t } from '../lib/i18n.js';
import { ANNOUNCEMENT_FIELDS, DEPARTMENT_FIELDS, FAQ_FIELDS, GLOSSARY_FIELDS, LINK_FIELDS, OFFICE_FIELDS } from './fields.js';

const shown = (row) => (row.is_published ? 'published' : 'hidden');

/** Public information that content administrators change directly, by its address under /staff/content. */
const CONTENT = {
  announcements: {
    api: '/announcements',
    table: 'announcements',
    title: msg('Announcements'),
    one: msg('announcement'),
    addLabel: msg('Add an announcement'),
    fields: ANNOUNCEMENT_FIELDS,
    heading: (row) => row.title,
    detail: (row) =>
      [
        t(ANNOUNCEMENT_CATEGORIES[row.category]),
        row.expiry_date
          ? t('from {start} until {end}', { start: formatDate(row.start_date), end: formatDate(row.expiry_date) })
          : t('from {start}', { start: formatDate(row.start_date) }),
      ].join(', '),
    status: (row) => row.status,
    // Clearing "Show from" means "right away".
    prepare: (body, values) => (values.start_date ? body : { ...body, start_date: new Date().toISOString() }),
  },
  questions: {
    api: '/faqs',
    table: 'faqs',
    title: msg('Common questions'),
    one: msg('question'),
    addLabel: msg('Add a question'),
    fields: FAQ_FIELDS,
    heading: (row) => row.question,
    detail: (row) => t(FAQ_CATEGORIES[row.category]),
    status: shown,
  },
  glossary: {
    api: '/glossary',
    table: 'glossary_terms',
    title: msg('Glossary'),
    one: msg('term'),
    addLabel: msg('Add a term'),
    fields: GLOSSARY_FIELDS,
    heading: (row) => row.term,
    detail: (row) => row.definition,
    status: shown,
  },
  offices: {
    api: '/directory',
    table: 'campus_offices',
    title: msg('Campus directory'),
    one: msg('office'),
    addLabel: msg('Add an office or facility'),
    fields: OFFICE_FIELDS,
    heading: (row) => row.name,
    detail: (row) => [t(OFFICE_TYPES[row.office_type] ?? ''), row.location].filter(Boolean).join(', '),
    status: shown,
  },
  links: {
    api: '/links',
    table: 'external_links',
    title: msg('Links'),
    one: msg('link'),
    addLabel: msg('Add a link'),
    fields: LINK_FIELDS,
    heading: (row) => row.label,
    detail: (row) => `${t(LINK_CATEGORIES[row.category])}, ${row.url}`,
    status: shown,
  },
  departments: {
    api: '/departments',
    table: 'departments',
    title: msg('Departments'),
    one: msg('department'),
    addLabel: msg('Add a department'),
    fields: DEPARTMENT_FIELDS,
    heading: (row) => row.name,
    detail: (row) => row.code,
    status: (row) => (row.is_active ? null : 'inactive'),
  },
};

export const contentType = (type) => (Object.hasOwn(CONTENT, type) ? CONTENT[type] : null);


/** The page where a sample record of this table is edited. */
const RECORD_PATHS = {
  programs: '/staff/programs',
  subjects: '/staff/subjects',
  curriculum_versions: '/staff/curricula',
  career_pathways: '/staff/careers',
  ...Object.fromEntries(Object.entries(CONTENT).map(([type, config]) => [config.table, `/staff/content/${type}`])),
};
export const tablePath = (table, id) => (RECORD_PATHS[table] ? `${RECORD_PATHS[table]}/${id}` : null);
