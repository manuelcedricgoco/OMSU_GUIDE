import { describe, expect, it } from 'vitest';
import { headingId, parseInline, parseMarkdown } from '../src/lib/markdown.js';

describe('parseMarkdown', () => {
  it('finds headings, paragraphs, lists and notes', () => {
    expect(parseMarkdown('## Sign in\n\nOpen the page.\nIt is **easy**.\n\n1. One\n2. Two\n\n- A\n* B\n\n> Careful\n> here')).toEqual([
      { type: 'heading', level: 2, text: 'Sign in' },
      { type: 'paragraph', text: 'Open the page.\nIt is **easy**.' },
      { type: 'list', ordered: true, items: ['One', 'Two'] },
      { type: 'list', ordered: false, items: ['A', 'B'] },
      { type: 'note', text: 'Careful\nhere' },
    ]);
  });

  it('keeps a list together across blank lines and continued lines', () => {
    expect(parseMarkdown('1. One\n   more of one\n\n2. Two\nAfter')).toEqual([
      { type: 'list', ordered: true, items: ['One more of one', 'Two'] },
      { type: 'paragraph', text: 'After' },
    ]);
  });

  it('reads tables', () => {
    expect(parseMarkdown('| Who | What |\n| --- | :-: |\n| Staff | Edit |')).toEqual([
      { type: 'table', head: ['Who', 'What'], rows: [['Staff', 'Edit']] },
    ]);
  });

  it('does not mind odd text', () => {
    expect(parseMarkdown('')).toEqual([]);
    expect(parseMarkdown(undefined)).toEqual([]);
    expect(parseMarkdown('-5 degrees')).toEqual([{ type: 'paragraph', text: '-5 degrees' }]);
    expect(parseMarkdown('2026 is the year')).toEqual([{ type: 'paragraph', text: '2026 is the year' }]);
  });
});

describe('parseInline', () => {
  it('finds bold, code and links', () => {
    expect(parseInline('Press **Save** in [Settings](/staff/settings) or `Enter`.')).toEqual([
      { type: 'text', text: 'Press ' },
      { type: 'bold', text: 'Save' },
      { type: 'text', text: ' in ' },
      { type: 'link', text: 'Settings', url: '/staff/settings' },
      { type: 'text', text: ' or ' },
      { type: 'code', text: 'Enter' },
      { type: 'text', text: '.' },
    ]);
  });

  it('leaves everything else as it is', () => {
    expect(parseInline('2 * 3 * 4 [sic] <b>')).toEqual([{ type: 'text', text: '2 * 3 * 4 [sic] <b>' }]);
  });
});

describe('headingId', () => {
  it('makes an address', () => {
    expect(headingId('Paano mag-sign in?')).toBe('paano-mag-sign-in');
    expect(headingId('Señior: 1st')).toBe('senior-1st');
  });
});
