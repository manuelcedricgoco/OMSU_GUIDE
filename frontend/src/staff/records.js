import { msg, t } from '../lib/i18n.js';
import { CAREER_FIELDS, PROGRAM_FIELDS, SUBJECT_FIELDS } from './fields.js';

/**
 * Academic records that are edited through drafts and review.
 * `departmentOf` gives the department whose representatives may edit a record;
 * null (a shared subject) means content administrators only.
 */
export const RECORDS = {
  program: {
    entityType: 'program',
    api: '/programs',
    path: '/staff/programs',
    title: msg('Programs'),
    one: msg('program'),
    addLabel: msg('Add a program'),
    fields: PROGRAM_FIELDS,
    sampleTable: 'programs',
    heading: (record) => record.program_name,
    code: (record) => record.program_code,
    detail: (record) => record.department?.name,
    departmentOf: (record) => record.department_id,
    isLive: (record) => record.status === 'active',
    publicPath: (record) => `/programs/${encodeURIComponent(record.program_code)}`,
    archivable: true,
    searchLabel: msg('Search programs by name or code'),
    statuses: ['draft', 'active', 'archived'],
  },
  subject: {
    entityType: 'subject',
    api: '/subjects',
    path: '/staff/subjects',
    title: msg('Subjects'),
    one: msg('subject'),
    addLabel: msg('Add a subject'),
    fields: SUBJECT_FIELDS,
    sampleTable: 'subjects',
    heading: (record) => record.subject_name,
    code: (record) => record.subject_code,
    detail: (record) => record.department?.name ?? t('Shared by all departments'),
    departmentOf: (record) => record.department_id,
    isLive: (record) => record.status === 'published',
    publicPath: (record) => `/subjects/${record.id}`,
    archivable: false,
    searchLabel: msg('Search subjects by title or code'),
    statuses: ['draft', 'published'],
  },
  career_pathway: {
    entityType: 'career_pathway',
    api: '/careers',
    path: '/staff/careers',
    title: msg('Careers'),
    one: msg('career'),
    addLabel: msg('Add a career'),
    fields: CAREER_FIELDS,
    sampleTable: 'career_pathways',
    heading: (record) => record.career_title,
    code: (record) => record.program?.program_code,
    detail: (record) => record.industry,
    departmentOf: (record) => record.program?.department_id ?? null,
    isLive: (record) => record.status === 'published',
    publicPath: (record) => `/careers?program=${encodeURIComponent(record.program?.program_code ?? '')}#career-${record.id}`,
    archivable: true,
    searchLabel: msg('Search careers by title or industry'),
    statuses: ['draft', 'published', 'archived'],
  },
};

/** Whether this staff member may edit a record of the given department. */
export function canEditFor(me, departmentId) {
  if (!me?.permissions?.edit_academic_content) return false;
  return me.role === 'content_admin' || (departmentId !== null && departmentId === me.department_id);
}

/** The unsubmitted or submitted changes to a published record, if any. */
export const pendingChanges = (record) => (record.open_review?.change_type === 'update' ? record.open_review.proposed_changes : null);

export const isInReview = (review) => Boolean(review) && review.status !== 'draft';

/** Select options from a list of records. */
export const toChoices = (rows, label, value = (row) => row.id) => (rows ?? []).map((row) => ({ value: value(row), label: label(row) }));
