// Public program data for page tests, shaped as the API sends it.

export const DEPARTMENT = {
  id: 'dep-csd',
  code: 'CSD',
  name: 'Computer Studies Department',
  description: 'Home of the computing programs.',
  contact_email: 'csd@example.edu',
  contact_number: '0917 000 0000',
  location: 'CSD Building, Room 2',
};

export const OTHER_DEPARTMENT = {
  id: 'dep-ted',
  code: 'TED',
  name: 'Teacher Education Department',
  description: null,
  contact_email: null,
  contact_number: null,
  location: 'Main Building',
};

export function program(code, name, values = {}) {
  return {
    id: `prog-${code}`,
    department_id: DEPARTMENT.id,
    program_code: code,
    program_name: name,
    overview: `${name} prepares students for work and further study.`,
    objectives: ['Build working software', 'Serve the community'],
    educational_focus: 'Programming, networks and databases.',
    duration_years: 4,
    career_overview: 'Graduates work in offices, schools and companies.',
    skills: ['Programming', 'Teamwork'],
    admission_requirements: 'Senior high school report card.',
    is_sample: true,
    published_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    department: DEPARTMENT,
    careers: [
      { id: `career-${code}-1`, career_title: 'Web developer', description: 'Builds websites.', is_regulated: false, regulation_note: null },
      { id: `career-${code}-2`, career_title: 'Licensed teacher', description: null, is_regulated: true, regulation_note: null },
    ],
    curriculum_versions: [{ id: `v-${code}`, version_name: '2024 curriculum', status: 'published', effective_school_year: '2024-2025' }],
    interest_areas: [],
    documents: [],
    related_programs: [],
    ...values,
  };
}

const subject = (id, code, name, values = {}) => ({
  entry_id: `entry-${id}`,
  subject_id: id,
  subject_code: code,
  subject_name: name,
  units: 3,
  lecture_units: 2,
  laboratory_units: 1,
  category: 'major',
  prerequisites: [],
  corequisites: [],
  required_for: [],
  simplified_description: null,
  notes: null,
  ...values,
});

export function curriculum(code, name) {
  const version = {
    id: `v-${code}`,
    version_name: '2024 curriculum',
    status: 'published',
    effective_school_year: '2024-2025',
    approval_reference: null,
    notes: null,
    is_sample: true,
  };
  return {
    program: { id: `prog-${code}`, program_code: code, program_name: name },
    version,
    versions: [version],
    document: null,
    years: [
      {
        year_level: 1,
        total_units: 6,
        terms: [
          {
            semester: 'first',
            total_units: 3,
            subject_count: 1,
            subjects: [subject('s1', 'IT 101', 'Introduction to Computing', { required_for: [{ subject_id: 's2', subject_code: 'IT 102' }] })],
          },
          {
            semester: 'second',
            total_units: 3,
            subject_count: 1,
            subjects: [
              subject('s2', 'IT 102', 'Computer Programming 1', {
                prerequisites: [{ subject_id: 's1', subject_code: 'IT 101', subject_name: 'Introduction to Computing' }],
              }),
            ],
          },
        ],
      },
    ],
    total_units: 6,
    subject_count: 2,
  };
}

/** The list of programs, as /programs sends it. */
export const PROGRAMS = [
  ['BEEd', 'Bachelor of Elementary Education'],
  ['BSBA-FM', 'Business Administration major in Financial Management'],
  ['BSIT', 'Information Technology'],
  ['BSBA-OM', 'Business Administration major in Operations Management'],
  ['BSCrim', 'Criminology'],
].map(([code, name]) => ({ id: `prog-${code}`, program_code: code, program_name: name, department: DEPARTMENT, is_sample: true }));

/** Answers for every program in PROGRAMS: its page and its curriculum. */
export function programAnswers(values = {}) {
  const answers = { 'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: true }, 'GET /programs': PROGRAMS };
  for (const { program_code: code, program_name: name } of PROGRAMS) {
    answers[`GET /programs/${code}`] = program(code, name, values[code]);
    answers[`GET /programs/${code}/curriculum`] = curriculum(code, name);
  }
  return answers;
}
