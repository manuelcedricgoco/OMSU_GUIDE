import { describe, expect, it } from 'vitest';
import { describeTerm, groupByYear, maxTermUnits, summarizeTerms, termsFromYears } from '../src/lib/terms.js';

const TERMS = [
  { year_level: 2, semester: 'first', units: 23, subjects: 8 },
  { year_level: 1, semester: 'second', units: 20, subjects: 7 },
  { year_level: 1, semester: 'first', units: 20, subjects: 8 },
  { year_level: 3, semester: 'summer', units: 6, subjects: 1 },
  { year_level: 3, semester: 'first', units: 18, subjects: 6 },
];

describe('term strip helpers', () => {
  it('uses a shared scale with a floor, so light programs are not stretched', () => {
    expect(maxTermUnits(TERMS)).toBe(23);
    expect(maxTermUnits([{ units: 12 }])).toBe(21);
    expect(maxTermUnits([{ units: '24.5' }])).toBe(24.5);
    expect(maxTermUnits([])).toBe(21);
  });

  it('groups terms by year in study order and numbers them for drawing', () => {
    const groups = groupByYear(TERMS);
    expect(groups.map((group) => group.year)).toEqual([1, 2, 3]);
    expect(groups[0].terms.map((term) => term.semester)).toEqual(['first', 'second']);
    expect(groups[2].terms.map((term) => term.semester)).toEqual(['first', 'summer']);
    expect(groups.flatMap((group) => group.terms.map((term) => term.index))).toEqual([0, 1, 2, 3, 4]);
  });

  it('describes the strip in words for screen readers', () => {
    expect(summarizeTerms(TERMS)).toBe('Year 1: 20, 20 units; Year 2: 23 units; Year 3: 18, 6 in summer units');
    expect(describeTerm(TERMS[3])).toBe('Third Year, Summer / Midyear: 6 units, 1 subject');
  });

  it('reads terms from the curriculum viewer response', () => {
    const years = [
      {
        year_level: 1,
        terms: [
          { semester: 'first', total_units: 21, subject_count: 8 },
          { semester: 'second', total_units: 19.5, subject_count: 7 },
        ],
      },
    ];
    expect(termsFromYears(years)).toEqual([
      { year_level: 1, semester: 'first', units: 21, subjects: 8 },
      { year_level: 1, semester: 'second', units: 19.5, subjects: 7 },
    ]);
    expect(termsFromYears()).toEqual([]);
  });
});
