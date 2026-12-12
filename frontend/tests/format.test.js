import { describe, expect, it } from 'vitest';
import {
  categoryLabel,
  formatFileSize,
  formatNumber,
  formatSchoolYear,
  formatUnits,
  plural,
  semesterLabel,
  termKey,
  termLabel,
} from '../src/lib/format.js';

describe('number formatting', () => {
  it('formats units and counts in words', () => {
    expect(formatUnits(3)).toBe('3 units');
    expect(formatUnits(1)).toBe('1 unit');
    expect(formatUnits(4.5)).toBe('4.5 units');
    expect(formatUnits(1250)).toBe('1,250 units');
    expect(plural(1, 'subject')).toBe('1 subject');
    expect(plural(12, 'subject')).toBe('12 subjects');
    expect(plural(2, 'facility', 'facilities')).toBe('2 facilities');
  });

  it('shows a dash for missing numbers instead of NaN or 0', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
    expect(formatNumber('')).toBe('—');
    expect(formatNumber('abc')).toBe('—');
    expect(formatNumber(0)).toBe('0');
  });

  it('formats file sizes', () => {
    expect(formatFileSize(0)).toBe('');
    expect(formatFileSize(300)).toBe('1 KB');
    expect(formatFileSize(250 * 1024)).toBe('250 KB');
    expect(formatFileSize(3.25 * 1024 * 1024)).toBe('3.3 MB');
  });
});

describe('terms and categories', () => {
  it('names terms the way the university does', () => {
    expect(termLabel(1, 'first')).toBe('First Year, First Semester');
    expect(termLabel(3, 'summer')).toBe('Third Year, Summer / Midyear');
    expect(termLabel(7, 'second')).toBe('Year 7, Second Semester');
    expect(semesterLabel('unknown')).toBe('unknown');
  });

  it('builds stable anchors for terms', () => {
    expect(termKey(2, 'second')).toBe('y2-second');
  });

  it('labels categories and school years', () => {
    expect(categoryLabel('general_education')).toBe('General education');
    expect(categoryLabel('nonsense')).toBe('Other');
    expect(formatSchoolYear('2024-2025')).toBe('2024–2025');
    expect(formatSchoolYear(null)).toBe('');
  });
});
