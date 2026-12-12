import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/lib/errors.js';
import { scoreAssessment } from '../../src/services/assessment.js';
import { describeChanges, diffChanges } from '../../src/services/changeRequests.js';
import { buildComparison } from '../../src/services/compare.js';
import {
  buildCurriculumStructure,
  compareVersions,
  curriculumWarnings,
  termPath,
  termRank,
  unitsByCategory,
} from '../../src/services/curriculum.js';

const subject = (id, code, units, extra = {}) => ({ id, subject_code: code, subject_name: `${code} title`, units, category: 'major', status: 'published', ...extra });
const entry = (id, subjectRow, year, semester, extra = {}) => ({
  id,
  subject_id: subjectRow.id,
  year_level: year,
  semester,
  subject_category: subjectRow.category,
  display_order: 0,
  subject: subjectRow,
  ...extra,
});

const it101 = subject('s1', 'IT 101', 3);
const it102 = subject('s2', 'IT 102', 3);
const it201 = subject('s3', 'IT 201', 3);
const ge1 = subject('s4', 'GE 1', 3, { category: 'general_education' });
const pe = subject('s5', 'PATHFIT 1', 2, { category: 'physical_education' });
const ojt = subject('s6', 'IT 499', 6, { category: 'practicum' });
const lab = subject('s7', 'IT 102L', 1.5);

const entries = [
  entry('e2', it102, 1, 'second', { display_order: 1 }),
  entry('e1', it101, 1, 'first', { display_order: 2 }),
  entry('e4', ge1, 1, 'first', { display_order: 1 }),
  entry('e3', it201, 2, 'first'),
  entry('e5', pe, 1, 'first', { display_order: 3 }),
  entry('e7', lab, 1, 'second', { display_order: 2 }),
  entry('e6', ojt, 3, 'summer'),
];
const requisites = [
  { id: 'r1', curriculum_subject_id: 'e2', prerequisite_subject_id: 's1', requisite_type: 'prerequisite' },
  { id: 'r2', curriculum_subject_id: 'e3', prerequisite_subject_id: 's2', requisite_type: 'prerequisite' },
  { id: 'r3', curriculum_subject_id: 'e7', prerequisite_subject_id: 's2', requisite_type: 'corequisite' },
];

describe('buildCurriculumStructure', () => {
  const structure = buildCurriculumStructure(entries, requisites);

  it('groups subjects by year and term in order', () => {
    expect(structure.years.map((year) => year.label)).toEqual(['First Year', 'Second Year', 'Third Year']);
    expect(structure.years[0].terms.map((term) => term.semester)).toEqual(['first', 'second']);
    expect(structure.years[0].terms[0].subjects.map((item) => item.subject_code)).toEqual(['GE 1', 'IT 101', 'PATHFIT 1']);
    expect(structure.years[2].terms[0].label).toBe('Summer / Midyear');
  });

  it('adds up units per term, per year and overall without rounding noise', () => {
    expect(structure.years[0].terms[0].total_units).toBe(8);
    expect(structure.years[0].terms[1].total_units).toBe(4.5);
    expect(structure.years[0].total_units).toBe(12.5);
    expect(structure.total_units).toBe(21.5);
    expect(structure.subject_count).toBe(7);
  });

  it('lists prerequisites, co-requisites and what each subject unlocks', () => {
    const second = structure.years[0].terms[1].subjects;
    const it102Row = second.find((item) => item.subject_code === 'IT 102');
    expect(it102Row.prerequisites.map((item) => item.subject_code)).toEqual(['IT 101']);
    expect(it102Row.required_for.map((item) => item.subject_code)).toEqual(['IT 201']);
    const labRow = second.find((item) => item.subject_code === 'IT 102L');
    expect(labRow.corequisites.map((item) => item.subject_code)).toEqual(['IT 102']);
    expect(labRow.prerequisites).toEqual([]);
  });

  it('ranks terms in program order', () => {
    expect(termRank(1, 'first')).toBe(1);
    expect(termRank(1, 'summer')).toBe(3);
    expect(termRank(2, 'first')).toBe(4);
  });

  it('warns about heavy terms, missing units and new subjects', () => {
    const heavy = Array.from({ length: 11 }, (_, index) =>
      entry(`h${index}`, subject(`h${index}`, `HV ${index}`, 3), 1, 'first'),
    );
    const warnings = curriculumWarnings(
      buildCurriculumStructure([...heavy, entry('n1', subject('n1', 'NEW 1', null, { status: 'draft' }), 1, 'second')]),
    );
    expect(warnings.some((warning) => warning.includes('33 units'))).toBe(true);
    expect(warnings).toContain('NEW 1 has no unit value.');
    expect(warnings.some((warning) => warning.startsWith('NEW 1 is a new subject'))).toBe(true);
  });

  it('totals units by category', () => {
    expect(unitsByCategory(entries)[0]).toEqual({ category: 'major', units: 10.5, subjects: 4 });
  });

  it('compares two versions of a curriculum', () => {
    const next = [entry('x1', it101, 1, 'first'), entry('x2', it102, 2, 'first'), entry('x3', subject('s9', 'IT 300', 3), 3, 'first')];
    const diff = compareVersions(entries, next);
    expect(diff.added.map((item) => item.subject_code)).toEqual(['IT 300']);
    expect(diff.removed.map((item) => item.subject_code)).toEqual(['GE 1', 'IT 102L', 'IT 201', 'IT 499', 'PATHFIT 1']);
    expect(diff.moved).toEqual([
      expect.objectContaining({ subject_code: 'IT 102', previous_term_label: 'First Year, Second Semester', term_label: 'Second Year, First Semester' }),
    ]);
  });
});

describe('scoreAssessment', () => {
  const categories = [
    { id: 'tech', slug: 'technology', name: 'Technology' },
    { id: 'teach', slug: 'teaching', name: 'Teaching' },
    { id: 'biz', slug: 'business', name: 'Business' },
  ];
  const questions = [
    { id: 'q1', prompt: 'What do you enjoy?', allow_multiple: false, max_choices: null },
    { id: 'q2', prompt: 'Pick activities', allow_multiple: true, max_choices: 2 },
  ];
  const options = [
    { id: 'o1', question_id: 'q1' },
    { id: 'o2', question_id: 'q1' },
    { id: 'o3', question_id: 'q2' },
    { id: 'o4', question_id: 'q2' },
    { id: 'o5', question_id: 'q2' },
  ];
  const optionWeights = [
    { option_id: 'o1', category_id: 'tech', weight: 5 },
    { option_id: 'o2', category_id: 'teach', weight: 5 },
    { option_id: 'o3', category_id: 'tech', weight: 3 },
    { option_id: 'o3', category_id: 'biz', weight: 1 },
    { option_id: 'o4', category_id: 'biz', weight: 4 },
  ];
  const programs = [
    { id: 'p1', program_code: 'BSIT', program_name: 'Information Technology' },
    { id: 'p2', program_code: 'BEEd', program_name: 'Elementary Education' },
    { id: 'p3', program_code: 'BSBA', program_name: 'Business Administration' },
  ];
  const programCategories = [
    { program_id: 'p1', category_id: 'tech', weight: 5 },
    { program_id: 'p1', category_id: 'biz', weight: 1 },
    { program_id: 'p2', category_id: 'teach', weight: 5 },
    { program_id: 'p3', category_id: 'biz', weight: 5 },
  ];
  const data = { categories, questions, options, optionWeights, programs, programCategories };

  it('ranks programs by how closely they fit the answers', () => {
    const result = scoreAssessment(data, [
      { question_id: 'q1', option_ids: ['o1'] },
      { question_id: 'q2', option_ids: ['o3'] },
    ]);
    expect(result.interests[0]).toMatchObject({ slug: 'technology', points: 8 });
    expect(result.matches[0].program_code).toBe('BSIT');
    expect(result.matches[0].match).toBeGreaterThan(90);
    expect(result.matches[0].matched_interests).toEqual(['Technology', 'Business']);
    expect(result.matches.map((match) => match.program_code)).not.toContain('BEEd');
    expect(result.note).toMatch(/not a test/);
  });

  it('rejects two answers to a single-answer question', () => {
    expect(() => scoreAssessment(data, [{ question_id: 'q1', option_ids: ['o1', 'o2'] }])).toThrow(AppError);
  });

  it('rejects more answers than allowed and options of other questions', () => {
    expect(() => scoreAssessment(data, [{ question_id: 'q2', option_ids: ['o3', 'o4', 'o5'] }])).toThrow(/up to 2/);
    expect(() => scoreAssessment(data, [{ question_id: 'q1', option_ids: ['o3'] }])).toThrow(AppError);
    expect(() => scoreAssessment(data, [{ question_id: 'gone', option_ids: ['o1'] }])).toThrow(AppError);
  });

  it('returns no matches when the answers carry no interest weight', () => {
    const result = scoreAssessment(data, [{ question_id: 'q2', option_ids: ['o5'] }]);
    expect(result.matches).toEqual([]);
    expect(result.interests).toEqual([]);
  });
});

describe('buildComparison', () => {
  it('summarises each program and finds subjects they share', () => {
    const programs = [
      { id: 'p1', program_code: 'BSIT', program_name: 'IT', duration_years: 4 },
      { id: 'p2', program_code: 'BSCS', program_name: 'CS', duration_years: 4 },
    ];
    const curricula = new Map([
      ['p1', { version: { id: 'v1', version_name: 'IT 2023', effective_school_year: '2023-2024' }, entries: [entry('a', it101, 1, 'first'), entry('b', ojt, 3, 'summer'), entry('c', ge1, 1, 'first')] }],
      ['p2', { version: { id: 'v2', version_name: 'CS 2023', effective_school_year: '2023-2024' }, entries: [entry('d', ge1, 1, 'first')] }],
    ]);
    const careers = [{ id: 'c1', program_id: 'p1', career_title: 'Web Developer', industry: 'ICT', is_regulated: false }];
    const result = buildComparison(programs, curricula, careers);
    expect(result.programs[0].curriculum).toMatchObject({ total_units: 12, subject_count: 3, has_practicum: true, year_levels: 2 });
    expect(result.programs[0].careers).toHaveLength(1);
    expect(result.programs[1].curriculum.has_practicum).toBe(false);
    expect(result.shared_subjects).toEqual([expect.objectContaining({ subject_code: 'GE 1', programs: ['BSIT', 'BSCS'] })]);
  });

  it('shows a program without a published curriculum', () => {
    const result = buildComparison([{ id: 'p9', program_code: 'NEW', program_name: 'New' }], new Map(), []);
    expect(result.programs[0].curriculum).toBeNull();
  });
});

describe('change requests', () => {
  const record = { overview: 'Old overview', skills: ['A', 'B'], duration_years: 4, program_name: 'Name' };

  it('keeps only fields whose values actually change', () => {
    const diff = diffChanges(record, { overview: 'New overview', skills: ['A', 'B'], duration_years: 4, other: 'x' }, [
      'overview',
      'skills',
      'duration_years',
      'program_name',
    ]);
    expect(diff).toEqual({ overview: 'New overview' });
  });

  it('describes proposed changes and notices edits made since the proposal', () => {
    const rows = describeChanges(
      { proposed_changes: { overview: 'New overview' }, base_values: { overview: 'Older overview' } },
      record,
    );
    expect(rows).toEqual([
      {
        field: 'overview',
        label: 'Overview',
        before: 'Older overview',
        current: 'Old overview',
        proposed: 'New overview',
        changed_since_proposal: true,
      },
    ]);
  });
});

describe('termPath', () => {
  it('sums units and subjects per term in program order', () => {
    expect(termPath(entries)).toEqual([
      { year_level: 1, semester: 'first', units: 8, subjects: 3 },
      { year_level: 1, semester: 'second', units: 4.5, subjects: 2 },
      { year_level: 2, semester: 'first', units: 3, subjects: 1 },
      { year_level: 3, semester: 'summer', units: 6, subjects: 1 },
    ]);
  });
});
