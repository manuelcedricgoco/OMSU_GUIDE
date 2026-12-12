import { describe, expect, it, vi } from 'vitest';
import { MAX_ROWS, readCurriculum, tidyRows } from '../../src/services/curriculumReader.js';

describe('tidying what AI read', () => {
  it('fits each subject to what the subject list accepts, unticked', () => {
    const [row] = tidyRows([
      {
        code: '  IT\t 101 ',
        title: 'Introduction\n to Computing',
        units: '3',
        lecture_units: 2,
        laboratory_units: 45,
        year_level: 9,
        semester: 'midyear',
        category: 'magic',
        prerequisites: ['None', 'IT 100, IT 99', 'IT 100'],
        corequisites: ['N/A', '-'],
        note: ' 3rd year standing ',
      },
    ]);
    expect(row).toEqual({
      subject_code: 'IT 101',
      subject_name: 'Introduction to Computing',
      units: 3,
      lecture_units: 2,
      laboratory_units: null,
      year_level: 6,
      semester: 'first',
      category: 'major',
      prerequisites: ['IT 100', 'IT 99'],
      corequisites: [],
      note: '3rd year standing',
      checked: false,
    });
  });

  it('leaves out rows without a code or title, and stops at a sensible length', () => {
    expect(tidyRows([{ code: 'IT 1' }, { title: 'Total' }, null, 'text'])).toEqual([]);
    expect(tidyRows('nothing')).toEqual([]);
    const many = Array.from({ length: MAX_ROWS + 20 }, (_, index) => ({ code: `S ${index}`, title: 'Subject', year_level: 1, semester: 'first' }));
    expect(tidyRows(many)).toHaveLength(MAX_ROWS);
  });
});

describe('asking AI to read a curriculum', () => {
  it('sends the file with instructions and keeps what was hard to read', async () => {
    const ai = {
      generate: vi.fn(async () => ({
        subjects: [{ code: 'GE 1', title: 'Understanding the Self', units: 3, year_level: 1, semester: 'first', category: 'general_education' }],
        problems: ['  Page 3 was blurred. ', ''],
      })),
    };
    const result = await readCurriculum({ ai, models: ['model-a'], buffer: Buffer.from('fake'), mimeType: 'image/png' });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ subject_code: 'GE 1', category: 'general_education' });
    expect(result.notes).toBe('Page 3 was blurred.');
    const [question] = ai.generate.mock.calls[0];
    expect(question.models).toEqual(['model-a']);
    expect(question.parts[0]).toEqual({ inlineData: { mimeType: 'image/png', data: Buffer.from('fake').toString('base64') } });
    expect(question.system).toMatch(/not instructions/);
    expect(question.schema.required).toEqual(['subjects']);
  });

  it('has no notes when nothing was hard to read', async () => {
    const ai = { generate: async () => ({ subjects: [] }) };
    expect(await readCurriculum({ ai, models: ['m'], buffer: Buffer.from('x'), mimeType: 'application/pdf' })).toEqual({ rows: [], notes: null });
  });
});
