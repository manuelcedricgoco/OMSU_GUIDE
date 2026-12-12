import { SEMESTER_ORDER, formatNumber, formatUnits } from '../lib/format.js';
import { msg, t } from '../lib/i18n.js';

/** Codes compared the way the database compares them: case and extra spaces do not matter. */
export const codeKey = (code) => String(code ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const titleKey = (title) => String(title ?? '').toLowerCase().trim();

const termRank = (row) => Number(row.year_level) * 10 + (SEMESTER_ORDER[row.semester] ?? 3);
const CODE_FORMAT = /^[A-Za-z0-9][A-Za-z0-9 ._()/-]{0,29}$/;

export const READING_STATUSES = {
  reading: msg('AI is reading it'),
  ready: msg('Waiting to be checked'),
  failed: msg('Did not work'),
  applied: msg('Made into a draft curriculum'),
};

const FAILURES = {
  busy: msg('Gemini could not answer just now, often because the free limit was reached. Try again in a few minutes.'),
  no_subjects: msg('AI found no subjects in this file. Check that it is a curriculum and that its pages can be read.'),
  stopped: msg('The reading stopped before it finished, perhaps because the server restarted. Try again.'),
  failed: msg('AI could not read this file. Try again, or add the subjects by hand.'),
};

/** Why a reading did not work, in words. */
export const failureText = (code) => t(FAILURES[code] ?? FAILURES.failed);

/** Requisite codes as typed: "IT 101, IT 102". */
export function parseCodes(text) {
  const codes = String(text ?? '')
    .split(/[,;]/)
    .map((code) => code.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return [...new Set(codes)];
}

/** A number typed in a field, or null when it is empty. */
export function toNumber(value) {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

let lastKey = 0;
/** Rows get a key of their own on this page, so editing one never mixes it up with another. */
export const withKeys = (rows) => rows.map((row) => ({ ...row, key: `row-${(lastKey += 1)}` }));
export const withoutKeys = (rows) =>
  rows.map((row) => {
    const copy = { ...row };
    delete copy.key;
    return copy;
  });

export const blankRow = (year = 1, semester = 'first') => ({
  subject_code: '',
  subject_name: '',
  units: null,
  lecture_units: null,
  laboratory_units: null,
  year_level: year,
  semester,
  category: 'major',
  prerequisites: [],
  corequisites: [],
  note: '',
  checked: false,
});

/** The rows by term, in curriculum order. */
export function groupByTerm(rows) {
  const groups = new Map();
  for (const row of rows) {
    const id = `${row.year_level}-${row.semester}`;
    if (!groups.has(id)) groups.set(id, { id, year: Number(row.year_level), semester: row.semester, rank: termRank(row), rows: [] });
    groups.get(id).rows.push(row);
  }
  return [...groups.values()].sort((a, b) => a.rank - b.rank);
}

/**
 * How a row stands against the subject list: the same subject is already
 * there, another subject has its code, or it will be a new subject.
 */
export function subjectMatch(row, known) {
  const sameCode = known.filter((subject) => codeKey(subject.subject_code) === codeKey(row.subject_code));
  const same = sameCode.find((subject) => titleKey(subject.subject_name) === titleKey(row.subject_name));
  if (same) return { kind: 'existing', subject: same };
  return { kind: 'new', sameCode };
}

/** What still has to be fixed before the draft curriculum can be made, by row key. */
export function rowProblems(rows) {
  const problems = new Map();
  const add = (row, text) => problems.set(row.key, [...(problems.get(row.key) ?? []), text]);
  const byCode = new Map();

  for (const row of rows) {
    const code = String(row.subject_code ?? '').trim();
    if (!code) add(row, t('Enter the subject code.'));
    else if (!CODE_FORMAT.test(code)) {
      add(row, t('Subject codes use letters, numbers, spaces, dots, slashes, hyphens or parentheses (up to 30 characters).'));
    } else if (byCode.has(codeKey(code))) add(row, t('Another subject in this list has the same code.'));
    else byCode.set(codeKey(code), row);
    if (String(row.subject_name ?? '').trim().length < 2) add(row, t('Enter the subject title.'));
  }

  for (const row of rows) {
    for (const [kind, codes] of [
      ['prerequisite', row.prerequisites],
      ['corequisite', row.corequisites],
    ]) {
      for (const code of codes) {
        const other = byCode.get(codeKey(code));
        if (!other) add(row, t('{code} is not in this list. Fix the code or remove it.', { code }));
        else if (other === row) add(row, t('A subject cannot be its own requisite.'));
        else if (kind === 'prerequisite' && termRank(other) >= termRank(row)) {
          add(row, t('{code} must come in an earlier term to be a prerequisite.', { code }));
        } else if (kind === 'corequisite' && termRank(other) !== termRank(row)) {
          add(row, t('{code} must be in the same term to be a corequisite.', { code }));
        }
      }
    }
  }
  return problems;
}

/** "3 units (2 lecture, 1 laboratory)", or just "3 units" when they are not split. */
export function unitsText(row) {
  if (row.units === null || row.units === undefined) return t('No units given');
  if (!(Number(row.lecture_units) > 0 && Number(row.laboratory_units) > 0)) return formatUnits(row.units);
  const lecture = t('{units} lecture', { units: formatNumber(row.lecture_units) });
  const laboratory = t('{units} laboratory', { units: formatNumber(row.laboratory_units) });
  return `${formatUnits(row.units)} (${lecture}, ${laboratory})`;
}

// A code such as "IT 101" stays on one line.
const unbroken = (codes) => codes.map((code) => code.replace(/ /g, '\u00a0')).join(', ');

export function requisitesText(row) {
  const parts = [];
  if (row.prerequisites.length) parts.push(t('Prerequisite: {codes}', { codes: unbroken(row.prerequisites) }));
  if (row.corequisites.length) parts.push(t('Corequisite: {codes}', { codes: unbroken(row.corequisites) }));
  return parts.join('. ');
}
