import { describe, expect, it } from 'vitest';
import { buildKnowledge, splitText } from '../../src/services/assistant/knowledge.js';
import { rank, searchWords, understand } from '../../src/services/assistant/understand.js';
import { buildCurriculumStructure } from '../../src/services/curriculum.js';

const subject = (id, subjectCode, name, units, category = 'major') => ({
  id,
  subject_code: subjectCode,
  subject_name: name,
  units,
  lecture_units: units,
  laboratory_units: 0,
  category,
});
const SUBJECTS = [
  subject('s1', 'IT 101', 'Introduction to Computing', 3),
  subject('s2', 'IT 102', 'Computer Programming', 3),
  subject('s3', 'IT 309', 'Practicum', 6, 'practicum'),
  subject('s4', 'ED 101', 'The Child and Adolescent Learner', 3),
];
const entry = (id, item, year, semester) => ({
  id,
  curriculum_version_id: 'v',
  subject_id: item.id,
  year_level: year,
  semester,
  subject_category: item.category,
  subject: item,
});

function information() {
  const it = [entry('e1', SUBJECTS[0], 1, 'first'), entry('e2', SUBJECTS[1], 1, 'second'), entry('e3', SUBJECTS[2], 2, 'summer')];
  const ed = [entry('e4', SUBJECTS[3], 1, 'first')];
  const needs = [{ id: 'r1', curriculum_subject_id: 'e2', prerequisite_subject_id: 's1', requisite_type: 'prerequisite' }];
  const version = (name) => ({ id: name, version_name: `${name} Curriculum 2025`, effective_school_year: '2025-2026', is_sample: false });
  return {
    site: { university_name: 'Test University', campus_name: 'Test Campus', contact_email: 'hello@example.edu' },
    departments: [{ id: 'd1', code: 'CSD', name: 'Computing Department', location: 'Building 2' }],
    programs: [
      {
        id: 'p1',
        department_id: 'd1',
        program_code: 'BSIT',
        program_name: 'Bachelor of Science in Information Technology',
        duration_years: 4,
        overview: 'Computers.',
        objectives: ['Build systems'],
        skills: ['Programming'],
        admission_requirements: 'Report card.',
        is_sample: true,
      },
      { id: 'p2', department_id: 'd1', program_code: 'BEEd', program_name: 'Bachelor of Elementary Education', objectives: [], skills: [] },
      { id: 'p3', department_id: 'd1', program_code: 'BSBA-OM', program_name: 'Bachelor of Science in Business Administration major in Operations Management', objectives: [], skills: [] },
    ],
    careers: [
      { program_id: 'p1', career_title: 'Developer', industry: 'Tech', description: 'Writes software.' },
      { program_id: 'p2', career_title: 'Teacher', description: 'Teaches.', is_regulated: true, regulation_note: 'Pass the licensure exam.' },
    ],
    curricula: new Map([
      ['p1', { version: version('BSIT'), entries: it, structure: buildCurriculumStructure(it, needs) }],
      ['p2', { version: version('BEEd'), entries: ed, structure: buildCurriculumStructure(ed) }],
    ]),
    subjects: SUBJECTS,
    offices: [{ id: 'o1', name: 'Registrar', services: ['Transcripts'], office_hours: '8 to 5', location: 'Main building' }],
    faqs: [{ id: 'f1', question: 'Is this official?', answer: 'Ask the university.' }],
    glossary: [{ id: 'g1', term: 'Prerequisite', definition: 'Taken first.' }],
    announcements: [{ id: 'a1', title: 'Enrollment', content: 'Starts soon.', start_date: '2026-06-01T00:00:00Z' }],
    links: [{ id: 'l1', label: 'University website', url: 'https://example.edu', description: 'The main site.' }],
    documents: [{ id: 'doc', title: 'Student handbook', program_id: 'p1' }],
    texts: new Map([['doc', 'Wear your ID. Be on time.']]),
  };
}

const pieces = buildKnowledge(information());
const byKey = (key) => pieces.find((piece) => piece.key === key);

describe('what the assistant knows', () => {
  it('has unique keys, and content in every piece', () => {
    expect(new Set(pieces.map((piece) => piece.key)).size).toBe(pieces.length);
    expect(pieces.every((piece) => piece.content && piece.title && piece.hash)).toBe(true);
  });

  it('has totals worked out, so that nothing has to add them up', () => {
    const glance = byKey('program:p1:curriculum').content;
    expect(glance).toContain('12 units in 3 subjects over 2 years');
    expect(glance).toContain('- First Year: 6 units (First Semester 3, Second Semester 3)');
    expect(glance).toContain('IT 309 Practicum (Second Year, Summer / Midyear, 6 units)');
    expect(byKey('campus:programs').content).toContain('(BSIT), Computing Department, 4 years, 12 units in 3 subjects');
  });

  it('lists the subjects of each year with what to take first', () => {
    const year = byKey('program:p1:year:1');
    expect(year.content).toContain('- IT 102 Computer Programming, 3 units (take first: IT 101)');
    expect(year.content).not.toContain('Practicum');
    expect(year.url).toBe('/programs/BSIT/curriculum#y1-first');
    expect(byKey('subject:s1').content).toContain('In BSIT: First Year, First Semester. Needed before: IT 102.');
  });

  it('says which careers need a license', () => {
    expect(byKey('program:p2:careers').content).toContain('Teacher: Teaches. Needs a license or board exam: Pass the licensure exam.');
  });

  it('says when a program has no published curriculum', () => {
    expect(byKey('program:p3:curriculum').content).toContain('is not published on OMSU-GUIDE yet');
  });

  it('marks samples, and links to where visitors can read more', () => {
    expect(byKey('program:p1:about')).toMatchObject({ sample: true, url: '/programs/BSIT' });
    expect(byKey('program:p2:about').sample).toBe(false);
    expect(byKey('document:doc:1')).toMatchObject({ title: 'Student handbook', url: '/programs/BSIT', content: expect.stringContaining('Wear your ID.') });
  });

  it('changes the hash of a piece only when the piece changes', () => {
    const again = buildKnowledge(information());
    expect(again.map((piece) => piece.hash)).toEqual(pieces.map((piece) => piece.hash));
    const changed = information();
    changed.faqs[0].answer = 'Yes.';
    const different = buildKnowledge(changed).filter((piece) => byKey(piece.key).hash !== piece.hash);
    expect(different.map((piece) => piece.key)).toEqual(['faq:f1']);
  });

  it('cuts long documents at the end of sentences, without losing any', () => {
    const sentences = Array.from({ length: 50 }, (_, n) => `Rule ${n + 1} says to be kind to each other.`);
    const parts = splitText(sentences.join(' '), 200);
    expect(parts.length).toBeGreaterThan(5);
    expect(parts.every((part) => part.length <= 200 && part.endsWith('.'))).toBe(true);
    expect(parts.join(' ').replace(/\s+/g, ' ')).toBe(sentences.join(' '));
    expect(splitText('x'.repeat(500), 200).map((part) => part.length)).toEqual([200, 200, 100]);
    expect(splitText('  ')).toEqual([]);
  });
});

describe('understanding a question', () => {
  const about = (question, context) => understand(question, pieces, context);

  it.each(['How many units is BSIT?', 'bs it units', 'BS-IT?', 'ilang units ang Information Technology', 'Bachelor of Science in Information Technology'])(
    'finds the program in "%s"',
    (question) => expect([...about(question).programs]).toEqual(['BSIT']),
  );

  it('does not find programs in words that only contain the code', () => {
    expect(about('Are there jobs it can give?').programs.size).toBe(0);
    expect(about('What are elementary particles?').programs.size).toBe(0);
  });

  it('uses the page the visitor is on, then the question before', () => {
    expect([...about('How many units?', { program: 'bsit' }).programs]).toEqual(['BSIT']);
    expect([...about('How about second year?', { earlier: 'What are the subjects in BEEd?' }).programs]).toEqual(['BEEd']);
    expect([...about('And in BEEd?', { program: 'BSIT' }).programs]).toEqual(['BEEd']);
  });

  it('finds subjects by code or name, and years in both languages', () => {
    expect([...about('What is it101 about?').subjects]).toEqual(['subject:s1']);
    expect([...about('mahirap ba ang computer programming?').subjects]).toEqual(['subject:s2']);
    expect([...about('subjects sa unang taon').years]).toEqual([1]);
    expect([...about('2nd year subjects').years]).toEqual([2]);
  });

  it('looks up Tagalog words in English too', () => {
    expect(searchWords('Ano ang trabaho ng BSIT?')).toBe('trabaho or job or career or work or bsit');
    expect(searchWords('ano po ba?')).toBe('');
    expect(searchWords(`"quotes" -minus & (signs)'`)).toBe('quotes or minus or signs');
  });
});

describe('choosing what answers a question', () => {
  const best = (question, matches = [], context) => rank(pieces, understand(question, pieces, context), matches).map((piece) => piece.key);

  it('puts the part of the program that was asked about first', () => {
    expect(best('How many units is BSIT?')[0]).toBe('program:p1:curriculum');
    expect(best('anong trabaho pagkatapos ng BSIT')[0]).toBe('program:p1:careers');
    expect(best('What are the second year subjects of BSIT?')[0]).toBe('program:p1:year:2');
    expect(best('admission requirements', [], { program: 'BSIT' })[0]).toBe('program:p1:admission');
    expect(best('What is IT 102?')[0]).toBe('subject:s2');
  });

  it('falls back on what the database found', () => {
    expect(best('Where do I get a transcript?', ['office:o1', 'faq:f1'])).toEqual(['office:o1', 'faq:f1']);
    expect(best('Where do I get a transcript?')).toEqual([]);
  });

  it('can leave out pieces that fit much less well', () => {
    const about = understand('How many units is BSIT?', pieces);
    const all = rank(pieces, about, []);
    const close = rank(pieces, about, [], 0.6);
    expect(all.length).toBeGreaterThan(close.length);
    expect(close.map((piece) => piece.key)).toEqual(['program:p1:curriculum']);
  });
});
