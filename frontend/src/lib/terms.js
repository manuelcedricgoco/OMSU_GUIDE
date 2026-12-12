import { SEMESTER_ORDER, formatNumber, formatUnits, plural, termLabel } from './format.js';
import { t } from './i18n.js';

/** The largest term load among the given terms, never below `floor`, so strips can share one scale. */
export function maxTermUnits(terms, floor = 21) {
  let max = floor;
  for (const term of terms) max = Math.max(max, Number(term.units) || 0);
  return max;
}

/** Turns the curriculum viewer's `years` into strip terms. */
export function termsFromYears(years = []) {
  return years.flatMap((year) =>
    year.terms.map((term) => ({
      year_level: year.year_level,
      semester: term.semester,
      units: term.total_units,
      subjects: term.subject_count,
    })),
  );
}

/** Groups terms by year in study order and numbers them, for staggered drawing. */
export function groupByYear(terms) {
  const years = new Map();
  for (const term of terms) {
    const list = years.get(term.year_level) ?? [];
    list.push(term);
    years.set(term.year_level, list);
  }
  const groups = [];
  let index = 0;
  for (const [year, list] of [...years.entries()].sort(([a], [b]) => a - b)) {
    const sorted = [...list].sort((a, b) => (SEMESTER_ORDER[a.semester] ?? 9) - (SEMESTER_ORDER[b.semester] ?? 9));
    groups.push({ year, terms: sorted.map((term, offset) => ({ ...term, index: index + offset })) });
    index += sorted.length;
  }
  return groups;
}

export function describeTerm(term) {
  return `${termLabel(term.year_level, term.semester)}: ${formatUnits(term.units)}, ${plural(term.subjects, 'subject')}`;
}

/** The strip in words, for screen readers: units per term, year by year. */
export function summarizeTerms(terms) {
  return groupByYear(terms)
    .map(({ year, terms: list }) => {
      const units = list.map((term) => {
        const count = formatNumber(term.units);
        return term.semester === 'summer' ? t('{count} in summer', { count }) : count;
      });
      return t('Year {number}: {units} units', { number: year, units: units.join(', ') });
    })
    .join('; ');
}
