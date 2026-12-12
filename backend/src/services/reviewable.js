import { CAREER_CHANGE_FIELDS, PROGRAM_CHANGE_FIELDS, SUBJECT_CHANGE_FIELDS } from '../validators/academic.js';

/**
 * Records that go through the review workflow. Labels match the
 * review_entity_info() database function so the review queue reads the same
 * whether a request was made by the API or by the workflow functions.
 */
export const REVIEWABLE = {
  program: {
    entityType: 'program',
    table: 'programs',
    what: 'Program',
    select: '*, department:departments!department_id(id, code, name)',
    changeFields: PROGRAM_CHANGE_FIELDS,
    liveStatuses: ['active'],
    label: (row) => `${row.program_code} · ${row.program_name}`,
    departmentId: (row) => row.department_id,
  },
  subject: {
    entityType: 'subject',
    table: 'subjects',
    what: 'Subject',
    select: '*, department:departments!department_id(id, code, name)',
    changeFields: SUBJECT_CHANGE_FIELDS,
    liveStatuses: ['published'],
    label: (row) => `${row.subject_code} · ${row.subject_name}`,
    departmentId: (row) => row.department_id,
  },
  career_pathway: {
    entityType: 'career_pathway',
    table: 'career_pathways',
    what: 'Career pathway',
    select: '*, program:programs!program_id(id, program_code, program_name, department_id, status)',
    changeFields: CAREER_CHANGE_FIELDS,
    liveStatuses: ['published'],
    label: (row) => `${row.career_title} (${row.program?.program_code ?? 'program'})`,
    departmentId: (row) => row.program?.department_id ?? null,
  },
  curriculum_version: {
    entityType: 'curriculum_version',
    table: 'curriculum_versions',
    what: 'Curriculum version',
    select: '*, program:programs!program_id(id, program_code, program_name, department_id, status)',
    changeFields: [],
    liveStatuses: [],
    label: (row) => `${row.program?.program_code ?? 'Program'} · ${row.version_name}`,
    departmentId: (row) => row.program?.department_id ?? null,
  },
};

/** Field names as reviewers see them in a change request. */
export const FIELD_LABELS = {
  department_id: 'Department',
  program_name: 'Program name',
  program_code: 'Program code',
  overview: 'Overview',
  objectives: 'Program objectives',
  educational_focus: 'Educational focus',
  duration_years: 'Duration (years)',
  career_overview: 'Career overview',
  skills: 'Skills developed',
  admission_requirements: 'Admission requirements',
  subject_code: 'Subject code',
  subject_name: 'Subject title',
  description: 'Official description',
  simplified_description: 'Simplified description',
  units: 'Units',
  lecture_units: 'Lecture units',
  laboratory_units: 'Laboratory units',
  category: 'Category',
  learning_outcomes: 'Learning outcomes',
  activities: 'Activities',
  sample_projects: 'Sample projects',
  career_title: 'Career title',
  required_skills: 'Required skills',
  industry: 'Industry',
  workplace_examples: 'Where they work',
  is_regulated: 'Needs a license or board exam',
  regulation_note: 'Licensing note',
  display_order: 'Display order',
};

export const fieldLabel = (field) => FIELD_LABELS[field] ?? field.replace(/_/g, ' ');
