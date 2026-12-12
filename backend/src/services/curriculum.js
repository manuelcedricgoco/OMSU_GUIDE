/**
 * Turns flat curriculum rows into the year → term → subject structure the
 * curriculum viewer shows (MOD-003), with requisites and unit totals.
 * Pure functions: no database access, so they are easy to test.
 */

export const SEMESTER_ORDER = ['first', 'second', 'summer'];

const YEAR_LABELS = ['First Year', 'Second Year', 'Third Year', 'Fourth Year', 'Fifth Year', 'Sixth Year'];
const SEMESTER_LABELS = {
  first: 'First Semester',
  second: 'Second Semester',
  summer: 'Summer / Midyear',
};

export const yearLabel = (year) => YEAR_LABELS[year - 1] ?? `Year ${year}`;
export const semesterLabel = (semester) => SEMESTER_LABELS[semester] ?? semester;

/** Position of a term in the program: first year first semester = 1, and so on. */
export function termRank(yearLevel, semester) {
  return (yearLevel - 1) * SEMESTER_ORDER.length + SEMESTER_ORDER.indexOf(semester) + 1;
}

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

// Keeps sums like 3 + 1.5 + 2.7 free of floating point noise.
const roundUnits = (value) => Math.round(value * 100) / 100;

function compareEntries(a, b) {
  return (
    (a.display_order ?? 0) - (b.display_order ?? 0) ||
    String(a.subject?.subject_code ?? '').localeCompare(String(b.subject?.subject_code ?? ''), 'en', { numeric: true })
  );
}

/**
 * @param entries curriculum_subjects rows, each with an embedded `subject`
 * @param requisites subject_prerequisites rows for those entries
 */
export function buildCurriculumStructure(entries, requisites = []) {
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));
  const entryBySubject = new Map(entries.map((entry) => [entry.subject_id, entry]));
  const brief = (subjectId, fallback) => {
    const subject = entryBySubject.get(subjectId)?.subject ?? fallback;
    return {
      subject_id: subjectId,
      subject_code: subject?.subject_code ?? null,
      subject_name: subject?.subject_name ?? null,
    };
  };

  const needs = new Map(); // entry id → { prerequisites, corequisites }
  const unlocks = new Map(); // subject id → subjects that list it as a prerequisite
  for (const requisite of requisites) {
    const entry = entryById.get(requisite.curriculum_subject_id);
    if (!entry) continue;
    const bucket = needs.get(entry.id) ?? { prerequisites: [], corequisites: [] };
    const target = brief(requisite.prerequisite_subject_id, requisite.prerequisite);
    const item = { requisite_id: requisite.id, ...target };
    if (requisite.requisite_type === 'corequisite') bucket.corequisites.push(item);
    else {
      bucket.prerequisites.push(item);
      const list = unlocks.get(requisite.prerequisite_subject_id) ?? [];
      list.push(brief(entry.subject_id, entry.subject));
      unlocks.set(requisite.prerequisite_subject_id, list);
    }
    needs.set(entry.id, bucket);
  }

  const years = new Map();
  for (const entry of [...entries].sort(compareEntries)) {
    const subject = entry.subject ?? {};
    const year = years.get(entry.year_level) ?? { year_level: entry.year_level, terms: new Map() };
    const term = year.terms.get(entry.semester) ?? { semester: entry.semester, subjects: [] };
    const requisite = needs.get(entry.id) ?? { prerequisites: [], corequisites: [] };
    term.subjects.push({
      entry_id: entry.id,
      subject_id: entry.subject_id,
      subject_code: subject.subject_code ?? null,
      subject_name: subject.subject_name ?? null,
      simplified_description: subject.simplified_description ?? null,
      units: subject.units ?? null,
      lecture_units: subject.lecture_units ?? null,
      laboratory_units: subject.laboratory_units ?? null,
      category: entry.subject_category ?? subject.category ?? null,
      status: subject.status ?? null,
      display_order: entry.display_order ?? 0,
      notes: entry.notes ?? null,
      prerequisites: requisite.prerequisites,
      corequisites: requisite.corequisites,
      required_for: unlocks.get(entry.subject_id) ?? [],
    });
    year.terms.set(entry.semester, term);
    years.set(entry.year_level, year);
  }

  let totalUnits = 0;
  const yearList = [...years.values()]
    .sort((a, b) => a.year_level - b.year_level)
    .map((year) => {
      let yearUnits = 0;
      const terms = SEMESTER_ORDER.filter((semester) => year.terms.has(semester)).map((semester) => {
        const term = year.terms.get(semester);
        const units = roundUnits(term.subjects.reduce((sum, item) => sum + toNumber(item.units), 0));
        yearUnits += units;
        return {
          semester,
          label: semesterLabel(semester),
          term_rank: termRank(year.year_level, semester),
          total_units: units,
          subject_count: term.subjects.length,
          subjects: term.subjects,
        };
      });
      totalUnits += yearUnits;
      return {
        year_level: year.year_level,
        label: yearLabel(year.year_level),
        total_units: roundUnits(yearUnits),
        terms,
      };
    });

  return {
    years: yearList,
    total_units: roundUnits(totalUnits),
    subject_count: entries.length,
  };
}

/** Units per subject category, largest first (used by the comparison tool). */
export function unitsByCategory(entries) {
  const totals = new Map();
  for (const entry of entries) {
    const category = entry.subject_category ?? entry.subject?.category ?? 'other';
    const current = totals.get(category) ?? { category, units: 0, subjects: 0 };
    current.units = roundUnits(current.units + toNumber(entry.subject?.units));
    current.subjects += 1;
    totals.set(category, current);
  }
  return [...totals.values()].sort((a, b) => b.units - a.units || a.category.localeCompare(b.category));
}

/**
 * Checks a curriculum before it is submitted and while it is reviewed.
 * Returns readable warnings; none of them block a submission.
 */
export function curriculumWarnings(structure, { maxTermUnits = 30 } = {}) {
  const warnings = [];
  if (structure.subject_count === 0) warnings.push('The curriculum has no subjects yet.');
  for (const year of structure.years) {
    for (const term of year.terms) {
      if (term.semester !== 'summer' && term.total_units > maxTermUnits) {
        warnings.push(`${year.label}, ${term.label} has ${term.total_units} units, which is more than ${maxTermUnits}.`);
      }
      for (const subject of term.subjects) {
        if (subject.units === null || subject.units === undefined) {
          warnings.push(`${subject.subject_code} has no unit value.`);
        }
        if (subject.status === 'draft') {
          warnings.push(`${subject.subject_code} is a new subject; it will be published together with this curriculum.`);
        }
      }
    }
  }
  return warnings;
}

/**
 * What changed between two versions of a program's curriculum: subjects added,
 * removed, or moved to another term. Helps reviewers check a new version
 * against the one currently published.
 */
export function compareVersions(previousEntries, nextEntries) {
  const before = new Map(previousEntries.map((entry) => [entry.subject_id, entry]));
  const after = new Map(nextEntries.map((entry) => [entry.subject_id, entry]));
  const brief = (entry) => ({
    subject_id: entry.subject_id,
    subject_code: entry.subject?.subject_code ?? null,
    subject_name: entry.subject?.subject_name ?? null,
    units: entry.subject?.units ?? null,
    year_level: entry.year_level,
    semester: entry.semester,
    term_label: `${yearLabel(entry.year_level)}, ${semesterLabel(entry.semester)}`,
  });
  const byCode = (a, b) => String(a.subject_code).localeCompare(String(b.subject_code), 'en', { numeric: true });

  const added = nextEntries.filter((entry) => !before.has(entry.subject_id)).map(brief).sort(byCode);
  const removed = previousEntries.filter((entry) => !after.has(entry.subject_id)).map(brief).sort(byCode);
  const moved = nextEntries
    .filter((entry) => {
      const old = before.get(entry.subject_id);
      return old && (old.year_level !== entry.year_level || old.semester !== entry.semester);
    })
    .map((entry) => {
      const old = brief(before.get(entry.subject_id));
      return { ...brief(entry), previous_term_label: old.term_label, previous_year_level: old.year_level, previous_semester: old.semester };
    })
    .sort(byCode);
  return { added, removed, moved };
}

/**
 * The "shape" of a program: units and subjects per term, in program order.
 * Drawn as the term strip wherever a program appears.
 */
export function termPath(entries) {
  const terms = new Map();
  for (const entry of entries) {
    const key = `${entry.year_level}:${entry.semester}`;
    const term = terms.get(key) ?? { year_level: entry.year_level, semester: entry.semester, units: 0, subjects: 0 };
    term.units = roundUnits(term.units + toNumber(entry.subject?.units));
    term.subjects += 1;
    terms.set(key, term);
  }
  return [...terms.values()].sort((a, b) => termRank(a.year_level, a.semester) - termRank(b.year_level, b.semester));
}
