import { formatDate } from '../lib/format.js';
import { msg, t } from '../lib/i18n.js';

export const ROLE_LABELS = {
  department_rep: msg('Department representative'),
  content_admin: msg('Content administrator'),
  system_admin: msg('System administrator'),
};

export const ROLE_DESCRIPTIONS = {
  department_rep: msg('Writes and submits the programs, subjects and curricula of one department.'),
  content_admin: msg('Reviews and publishes submissions, and keeps announcements, questions, the glossary and the directory up to date.'),
  system_admin: msg('Manages staff accounts and site settings. Does not approve academic content.'),
};

export const ENTITY_LABELS = {
  program: msg('Program'),
  subject: msg('Subject'),
  career_pathway: msg('Career'),
  curriculum_version: msg('Curriculum'),
};

const ENTITY_PATHS = {
  program: '/staff/programs',
  subject: '/staff/subjects',
  career_pathway: '/staff/careers',
  curriculum_version: '/staff/curricula',
};

/** The staff page where a record is edited. */
export const recordPath = (entityType, id) => `${ENTITY_PATHS[entityType] ?? '/staff'}/${id}`;

const RECORD_STATUS = {
  draft: [msg('Draft'), 'muted'],
  submitted: [msg('Waiting for review'), 'info'],
  under_review: [msg('In review'), 'info'],
  approved: [msg('Approved'), 'ok'],
  active: [msg('Published'), 'ok'],
  published: [msg('Published'), 'ok'],
  rejected: [msg('Returned'), 'danger'],
  withdrawn: [msg('Withdrawn'), 'muted'],
  archived: [msg('Archived'), 'muted'],
  hidden: [msg('Hidden'), 'muted'],
  inactive: [msg('Inactive'), 'muted'],
};

const OTHER_STATUS = {
  document: {
    pending: [msg('Waiting for verification'), 'info'],
    verified: [msg('Verified'), 'ok'],
    rejected: [msg('Returned'), 'danger'],
  },
  feedback: {
    pending: [msg('New'), 'info'],
    reviewed: [msg('Checked'), 'muted'],
    resolved: [msg('Corrected'), 'ok'],
    rejected: [msg('No change needed'), 'muted'],
  },
  // A draft submission is a published record's edits that nobody has submitted yet.
  review: { draft: [msg('Changes not submitted'), 'caution'] },
};

const TONE_CLASSES = { muted: 'tag-muted', info: '', ok: 'tag-ok', danger: 'tag-danger', caution: 'tag-sample' };

/** Display label and tag class for a status; `kind` names where the status comes from. */
export function statusInfo(status, kind = 'record') {
  const [label, tone] = OTHER_STATUS[kind]?.[status] ?? RECORD_STATUS[status] ?? [String(status ?? '').replace(/_/g, ' '), 'muted'];
  return { label: t(label), className: TONE_CLASSES[tone] };
}

/** What to ask before a sample record counts as real; for ConfirmButton. */
export const officialQuestion = () => ({
  question: t('Mark this as official?'),
  detail: t('Do this only after checking it against the university’s documents. Visitors will no longer see that it is an example.'),
  confirmLabel: t('Mark as official'),
  tone: 'plain',
});

export const FEEDBACK_STATUSES = ['pending', 'reviewed', 'resolved', 'rejected'];

/** What the audit log calls each table. */
export const TABLE_LABELS = {
  programs: msg('Program'),
  subjects: msg('Subject'),
  career_pathways: msg('Career'),
  curriculum_versions: msg('Curriculum version'),
  curriculum_subjects: msg('Curriculum subject'),
  subject_prerequisites: msg('Prerequisite'),
  review_requests: msg('Submission'),
  departments: msg('Department'),
  announcements: msg('Announcement'),
  faqs: msg('Common question'),
  glossary_terms: msg('Glossary term'),
  external_links: msg('Link'),
  campus_offices: msg('Office or facility'),
  academic_documents: msg('Document'),
  curriculum_extractions: msg('AI reading of a curriculum file'),
  feedback: msg('Visitor report'),
  profiles: msg('Staff account'),
  site_settings: msg('Site settings'),
  interest_categories: msg('Interest area'),
  assessment_questions: msg('Interest check question'),
  assessment_options: msg('Interest check answer'),
  assessment_option_weights: msg('Answer’s interest area'),
  program_interest_categories: msg('Program’s interest area'),
};

/** Splits a submission's label ("BSIT · Bachelor of Science…") into its code and name. */
export function splitLabel(label) {
  const text = String(label ?? '');
  const at = text.indexOf(' · ');
  return at === -1 ? { code: null, name: text } : { code: text.slice(0, at).trim(), name: text.slice(at + 3) };
}

export function plainLabel(label) {
  const { code, name } = splitLabel(label);
  return code ? `${code} ${name}` : name;
}

/** What a submission is, for example "New subject" or "Changes to a program". */
export function submissionKind(review) {
  if (review.entity_type === 'curriculum_version') return t('Curriculum version');
  const what = t(ENTITY_LABELS[review.entity_type] ?? msg('Record')).toLowerCase();
  return review.change_type === 'update' ? t('Changes to a {what}', { what }) : t('New {what}', { what });
}

/** "Returned by Ana Cruz on December 3, 2026", as far as it is known. `what` is already translated. */
export function byAndOn(what, name, date) {
  const values = { what, name, date: formatDate(date) };
  if (name && date) return t('{what} by {name} on {date}', values);
  if (name) return t('{what} by {name}', values);
  return date ? t('{what} on {date}', values) : what;
}

/** An audit log entry's action in plain words. */
export function auditAction(action, table) {
  if (action === 'create') return t('Added');
  if (action === 'delete') return t('Deleted');
  if (action?.startsWith('status:')) return t('Set to “{status}”', { status: newStatus(action, table) });
  return t('Edited');
}

/** The status an audit log entry's action ("status:published") names. */
const newStatus = (action, table) => statusInfo(action.slice('status:'.length), table === 'feedback' ? 'feedback' : 'record').label;

/** What an audit log entry records: "Edited program" or "Program set to “Published”". */
export function auditSentence({ action, entity_type: table }) {
  const what = t(TABLE_LABELS[table] ?? columnLabel(table));
  if (action?.startsWith('status:')) return t('{what} set to “{status}”', { what, status: newStatus(action, table) });
  const values = { what: what.toLowerCase() };
  if (action === 'create') return t('Added {what}', values);
  if (action === 'delete') return t('Deleted {what}', values);
  return t('Edited {what}', values);
}

/** A database column as a reader sees it: "effective_school_year" → "Effective school year". */
export function columnLabel(column) {
  const text = String(column).replace(/_id$/, '').replace(/_/g, ' ');
  return t(text.charAt(0).toUpperCase() + text.slice(1));
}
