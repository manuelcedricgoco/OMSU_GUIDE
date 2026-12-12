import { createHash } from 'node:crypto';
import { allRows, unwrap } from '../../lib/http.js';
import { CAREER_COLUMNS, loadCurriculumRows } from '../../routes/public/catalog.js';
import { buildCurriculumStructure, unitsByCategory } from '../curriculum.js';

const CATEGORY_NAMES = {
  general_education: 'general education',
  core: 'core',
  major: 'major',
  professional: 'professional',
  elective: 'elective',
  minor: 'minor',
  practicum: 'practicum',
  nstp: 'NSTP',
  physical_education: 'physical education',
  other: 'other',
};
const DOCUMENT_PIECE = 1400; // characters
const DOCUMENT_PIECES = 60;

// ------------------------------------------------------------------- reading it

/**
 * Everything the assistant may know. It is read with the public key, so the
 * database itself leaves out drafts and anything else visitors cannot see.
 */
export async function loadPublicInformation(db) {
  const [site, departments, programs, careers, versions, subjects, offices, faqs, glossary, announcements, links, documents] = await Promise.all([
    db
      .from('site_settings')
      .select('university_name, campus_name, contact_email, contact_number, address, website_url, facebook_url, assistant_enabled')
      .eq('id', 1)
      .maybeSingle(),
    db.from('departments').select('id, code, name, description, contact_email, contact_number, location, is_sample').order('name'),
    db
      .from('programs')
      .select(
        'id, department_id, program_code, program_name, overview, objectives, educational_focus, duration_years, career_overview, skills, ' +
          'admission_requirements, is_sample',
      )
      .order('program_name'),
    db.from('career_pathways').select(CAREER_COLUMNS).order('display_order').order('career_title'),
    db
      .from('curriculum_versions')
      .select('id, program_id, version_name, effective_school_year, is_sample')
      .eq('status', 'published')
      .order('effective_school_year', { ascending: false })
      .order('published_at', { ascending: false }),
    allRows(() =>
      db
        .from('subjects')
        .select('id, subject_code, subject_name, description, simplified_description, units, lecture_units, laboratory_units, category, learning_outcomes, skills, is_sample')
        .order('id'),
    ).then((data) => ({ data, error: null })),
    db
      .from('campus_offices')
      .select('id, name, office_type, description, location, contact_email, contact_number, office_hours, services, is_sample')
      .order('display_order'),
    db.from('faqs').select('id, question, answer, is_sample').order('display_order'),
    db.from('glossary_terms').select('id, term, definition, is_sample').order('term'),
    db.from('announcements').select('id, title, content, start_date, is_sample').order('start_date', { ascending: false }),
    db.from('external_links').select('id, label, url, description, is_sample').order('display_order'),
    db.from('academic_documents').select('id, title, program_id, file_path, mime_type').order('title'),
  ]);

  const current = new Map();
  for (const version of unwrap(versions)) if (!current.has(version.program_id)) current.set(version.program_id, version);
  const curricula = new Map(
    await Promise.all(
      [...current].map(async ([programId, version]) => {
        const { entries, requisites } = await loadCurriculumRows(db, [version.id]);
        return [programId, { version, entries, structure: buildCurriculumStructure(entries, requisites) }];
      }),
    ),
  );

  return {
    site: unwrap(site) ?? {},
    departments: unwrap(departments),
    programs: unwrap(programs),
    careers: unwrap(careers),
    curricula,
    subjects: unwrap(subjects),
    offices: unwrap(offices),
    faqs: unwrap(faqs),
    glossary: unwrap(glossary),
    announcements: unwrap(announcements),
    links: unwrap(links),
    documents: unwrap(documents),
  };
}

// ------------------------------------------------------- putting it into sentences

const lines = (...parts) => parts.flat().filter(Boolean).join('\n');
const named = (label, value) => (value ? `${label}: ${value}` : null);
const listed = (label, items) => (items?.length ? `${label}: ${items.join('; ')}.` : null);
const amount = (number, one) => `${number} ${one}${Number(number) === 1 ? '' : 's'}`;
const code = (subject) => subject.subject_code;

/** One piece of what the assistant knows, and where visitors can read it themselves. */
function piece({ key, type, kind = type, title, url = null, content, sample = false, ...about }) {
  const text = content.trim();
  return {
    key,
    type,
    kind,
    title,
    url,
    content: text,
    sample: Boolean(sample),
    hash: createHash('sha256').update(JSON.stringify([title, url, text, Boolean(sample)])).digest('hex'),
    ...about,
  };
}

/** "Bachelor of Science in Information Technology" → "Information Technology", which is what people call it. */
function shortName(name) {
  const [, rest] = / in (.+)$/i.exec(name) ?? /^\w+ of (.+)$/i.exec(name) ?? [];
  return rest && /\s/.test(rest.trim()) ? rest.trim() : null;
}

function termSubjects(term) {
  return term.subjects.map((subject) => {
    const needs = [
      subject.prerequisites.length && `take first: ${subject.prerequisites.map(code).join(', ')}`,
      subject.corequisites.length && `take together: ${subject.corequisites.map(code).join(', ')}`,
    ].filter(Boolean);
    const units = subject.units === null ? 'units not listed' : amount(Number(subject.units), 'unit');
    return `- ${subject.subject_code} ${subject.subject_name}, ${units}${needs.length ? ` (${needs.join('; ')})` : ''}`;
  });
}

/** The practicum or on-the-job training subjects of a curriculum, with their terms. */
function practicumSubjects(structure) {
  return structure.years.flatMap((year) =>
    year.terms.flatMap((term) =>
      term.subjects
        .filter((subject) => subject.category === 'practicum' || /practicum|on-the-job|\bOJT\b|internship/i.test(subject.subject_name ?? ''))
        .map((subject) => `${subject.subject_code} ${subject.subject_name} (${year.label}, ${term.label}, ${amount(Number(subject.units ?? 0), 'unit')})`),
    ),
  );
}

function curriculumPieces(program, { version, entries, structure }) {
  const about = { type: 'curriculum', program: program.program_code, sample: version.is_sample };
  const url = `/programs/${program.program_code}/curriculum`;
  const practicum = practicumSubjects(structure);
  return [
    piece({
      ...about,
      kind: 'glance',
      key: `program:${program.id}:curriculum`,
      title: `${program.program_code} curriculum at a glance`,
      url,
      content: lines(
        `The current curriculum of ${program.program_code} is ${version.version_name}, in effect from school year ${version.effective_school_year}. ` +
          `It has ${amount(structure.total_units, 'unit')} in ${amount(structure.subject_count, 'subject')} over ${amount(structure.years.length, 'year')}.`,
        structure.years.map(
          (year) => `- ${year.label}: ${amount(year.total_units, 'unit')} (${year.terms.map((term) => `${term.label} ${term.total_units}`).join(', ')})`,
        ),
        `Units by kind of subject: ${unitsByCategory(entries).map((kind) => `${CATEGORY_NAMES[kind.category]} ${kind.units}`).join(', ')}.`,
        practicum.length ? `Practicum or on-the-job training (OJT): ${practicum.join('; ')}.` : 'It lists no practicum or on-the-job training (OJT) subject.',
      ),
    }),
    ...structure.years.map((year) =>
      piece({
        ...about,
        kind: 'year',
        year: year.year_level,
        key: `program:${program.id}:year:${year.year_level}`,
        title: `${program.program_code} subjects, ${year.label}`,
        url: `${url}#y${year.year_level}-${year.terms[0].semester}`,
        content: lines(
          `The ${year.label} of ${program.program_code} (${version.version_name}) has ${amount(year.total_units, 'unit')}.`,
          year.terms.flatMap((term) => [`${year.label}, ${term.label} (${amount(term.total_units, 'unit')}):`, ...termSubjects(term)]),
        ),
      }),
    ),
  ];
}

function programPieces(program, { department, careers, curriculum }) {
  const { program_code: programCode, program_name: name } = program;
  const about = { type: 'program', program: programCode, sample: program.is_sample };
  const url = `/programs/${programCode}`;
  const pieces = [
    piece({
      ...about,
      kind: 'about',
      key: `program:${program.id}:about`,
      names: [programCode, name, shortName(name)].filter(Boolean),
      title: `${name} (${programCode})`,
      url,
      content: lines(
        `${name} (${programCode}) is offered by the ${department?.name ?? 'university'}.` +
          (program.duration_years ? ` It takes ${amount(program.duration_years, 'year')}.` : ''),
        program.overview,
        named('What it focuses on', program.educational_focus),
        listed('Objectives', program.objectives),
        listed('Skills students develop', program.skills),
      ),
    }),
  ];
  if (careers.length > 0 || program.career_overview) {
    pieces.push(
      piece({
        ...about,
        kind: 'careers',
        key: `program:${program.id}:careers`,
        title: `Careers after ${programCode}`,
        url: `/careers?program=${encodeURIComponent(programCode)}`,
        content: lines(
          program.career_overview,
          careers.length > 0 && `Possible careers of ${programCode} graduates:`,
          careers.map(
            (career) =>
              `- ${career.career_title}${career.industry ? ` (${career.industry})` : ''}${career.description ? `: ${career.description}` : ''}` +
              (career.is_regulated ? ` Needs a license or board exam: ${career.regulation_note}` : ''),
          ),
        ),
      }),
    );
  }
  if (program.admission_requirements) {
    pieces.push(
      piece({
        ...about,
        kind: 'admission',
        key: `program:${program.id}:admission`,
        title: `Admission to ${programCode}`,
        url,
        content: lines(`Admission requirements of ${name} (${programCode}):`, program.admission_requirements),
      }),
    );
  }
  if (curriculum) return [...pieces, ...curriculumPieces(program, curriculum)];
  return [
    ...pieces,
    piece({
      ...about,
      type: 'curriculum',
      kind: 'glance',
      key: `program:${program.id}:curriculum`,
      title: `${programCode} curriculum`,
      url,
      content: `The curriculum of ${programCode} is not published on OMSU-GUIDE yet. Ask the ${department?.name ?? 'department'} for the current list of subjects.`,
    }),
  ];
}

/** Where each subject is taken: subject id → ["BSIT: Second Year, First Semester. …"]. */
function placements(programs, curricula) {
  const places = new Map();
  for (const program of programs) {
    for (const year of curricula.get(program.id)?.structure.years ?? []) {
      for (const term of year.terms) {
        for (const subject of term.subjects) {
          const place = [
            `In ${program.program_code}: ${year.label}, ${term.label}.`,
            subject.prerequisites.length > 0 && `Take first: ${subject.prerequisites.map(code).join(', ')}.`,
            subject.corequisites.length > 0 && `Take together: ${subject.corequisites.map(code).join(', ')}.`,
            subject.required_for.length > 0 && `Needed before: ${subject.required_for.map(code).join(', ')}.`,
          ];
          places.set(subject.subject_id, [...(places.get(subject.subject_id) ?? []), place.filter(Boolean).join(' ')]);
        }
      }
    }
  }
  return places;
}

function subjectPiece(subject, places = []) {
  const hours = [
    Number(subject.lecture_units) > 0 && `${Number(subject.lecture_units)} lecture`,
    Number(subject.laboratory_units) > 0 && `${Number(subject.laboratory_units)} laboratory`,
  ].filter(Boolean);
  const units = subject.units === null ? 'units not listed' : amount(Number(subject.units), 'unit');
  return piece({
    key: `subject:${subject.id}`,
    type: 'subject',
    names: [subject.subject_code, subject.subject_name],
    title: `${subject.subject_code} ${subject.subject_name}`,
    url: `/subjects/${subject.id}`,
    sample: subject.is_sample,
    content: lines(
      `${subject.subject_code} ${subject.subject_name}: ${units}${hours.length > 1 ? ` (${hours.join(', ')})` : ''}, ${CATEGORY_NAMES[subject.category] ?? 'other'} subject.`,
      subject.simplified_description,
      named('Official description', subject.description),
      listed('Students learn to', subject.learning_outcomes),
      listed('Skills', subject.skills),
      places,
    ),
  });
}

const contacts = ({ location, office_hours: hours, contact_email: email, contact_number: phone }) => [
  named('Location', location),
  named('Office hours', hours),
  named('Email', email),
  named('Phone', phone),
];

/** Cuts a long text into pieces that end at the end of a line or sentence where possible. */
export function splitText(text, size = DOCUMENT_PIECE) {
  const pieces = [];
  let current = '';
  for (const part of text.split(/\n+|(?<=[.;:!?])\s+/).flatMap((line) => line.match(new RegExp(`.{1,${size}}(?:\\s|$)|.{1,${size}}`, 'gs')) ?? [])) {
    if (current && current.length + part.length + 1 > size) {
      pieces.push(current);
      current = '';
    }
    current = current ? `${current}\n${part.trim()}` : part.trim();
  }
  if (current) pieces.push(current);
  return pieces;
}

function documentPieces(document, text, program) {
  return splitText(text)
    .slice(0, DOCUMENT_PIECES)
    .map((content, position, all) =>
      piece({
        key: `document:${document.id}:${position + 1}`,
        type: 'document',
        title: all.length > 1 ? `${document.title} (part ${position + 1})` : document.title,
        url: program ? `/programs/${program.program_code}` : null,
        content,
      }),
    );
}

/**
 * Everything the assistant may know, in short pieces that can be looked up
 * one by one. Totals are worked out here, because AI is bad at adding.
 * @param info what loadPublicInformation() found, and `texts`: document id → its text
 */
export function buildKnowledge(info) {
  const { site, programs, curricula } = info;
  const department = new Map(info.departments.map((item) => [item.id, item]));
  const programById = new Map(programs.map((program) => [program.id, program]));
  const places = placements(programs, curricula);
  const campus = [site.university_name, site.campus_name].filter(Boolean).join(', ') || 'the campus';

  return [
    piece({
      key: 'campus:programs',
      type: 'campus',
      kind: 'programs',
      title: `Programs of ${campus}`,
      url: '/programs',
      sample: programs.some((program) => program.is_sample),
      content: lines(
        `${campus} has ${amount(programs.length, 'program')} on OMSU-GUIDE:`,
        programs.map((program) => {
          const structure = curricula.get(program.id)?.structure;
          return [
            `- ${program.program_name} (${program.program_code}), ${department.get(program.department_id)?.name ?? 'no department listed'}`,
            program.duration_years && amount(program.duration_years, 'year'),
            structure && `${amount(structure.total_units, 'unit')} in ${amount(structure.subject_count, 'subject')}`,
          ]
            .filter(Boolean)
            .join(', ');
        }),
      ),
    }),
    piece({
      key: 'campus:contact',
      type: 'campus',
      kind: 'contact',
      title: `Contacting ${campus}`,
      url: '/directory',
      content: lines(
        `Official admission, enrollment, fee and schedule information comes from the offices of ${campus}.`,
        named('Address', site.address),
        named('Email', site.contact_email),
        named('Phone', site.contact_number),
        named('Website', site.website_url),
        named('Facebook', site.facebook_url),
      ),
    }),
    ...programs.flatMap((program) =>
      programPieces(program, {
        department: department.get(program.department_id),
        careers: info.careers.filter((career) => career.program_id === program.id),
        curriculum: curricula.get(program.id),
      }),
    ),
    ...info.subjects.map((subject) => subjectPiece(subject, places.get(subject.id))),
    ...info.departments.map((item) =>
      piece({
        key: `department:${item.id}`,
        type: 'department',
        title: item.name,
        url: `/departments/${item.code}`,
        sample: item.is_sample,
        content: lines(
          item.description,
          listed(
            'Programs',
            programs.filter((program) => program.department_id === item.id).map((program) => `${program.program_name} (${program.program_code})`),
          ),
          contacts(item),
        ),
      }),
    ),
    ...info.offices.map((office) =>
      piece({
        key: `office:${office.id}`,
        type: 'office',
        title: office.name,
        url: `/directory#office-${office.id}`,
        sample: office.is_sample,
        content: lines(office.description, listed('Services', office.services), contacts(office)),
      }),
    ),
    ...info.faqs.map((faq) =>
      piece({ key: `faq:${faq.id}`, type: 'faq', title: faq.question, url: `/info#faq-${faq.id}`, sample: faq.is_sample, content: faq.answer }),
    ),
    ...info.glossary.map((term) =>
      piece({ key: `term:${term.id}`, type: 'term', title: term.term, url: `/info#term-${term.id}`, sample: term.is_sample, content: `${term.term}: ${term.definition}` }),
    ),
    ...info.announcements.map((news) =>
      piece({
        key: `announcement:${news.id}`,
        type: 'announcement',
        title: news.title,
        url: `/info#announcement-${news.id}`,
        sample: news.is_sample,
        content: lines(`Announcement posted on ${String(news.start_date).slice(0, 10)}.`, news.content),
      }),
    ),
    ...info.links.map((link) =>
      piece({ key: `link:${link.id}`, type: 'link', title: link.label, url: '/info#links', sample: link.is_sample, content: lines(link.description, link.url) }),
    ),
    ...info.documents.flatMap((document) => documentPieces(document, info.texts?.get(document.id) ?? '', programById.get(document.program_id))),
  ].filter((item) => item.content);
}
