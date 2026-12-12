import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { TermStrip } from '../src/components/TermStrip.jsx';

afterEach(cleanup);

const TERMS = [
  { year_level: 1, semester: 'first', units: 21, subjects: 8 },
  { year_level: 1, semester: 'second', units: 10.5, subjects: 4 },
  { year_level: 2, semester: 'summer', units: 6, subjects: 1 },
];

describe('TermStrip', () => {
  it('is a single image with the term loads in its accessible name', () => {
    render(<TermStrip terms={TERMS} label="BSIT curriculum, 37.5 units" size="md" />);
    const strip = screen.getByRole('img');
    expect(strip.getAttribute('aria-label')).toBe('BSIT curriculum, 37.5 units. Year 1: 21, 10.5 units; Year 2: 6 in summer units');
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('draws bar heights in proportion to units on the shared scale', () => {
    const { container } = render(<TermStrip terms={TERMS} size="md" maxUnits={21} />);
    const heights = [...container.querySelectorAll('.term-bar')].map((bar) => bar.style.height);
    expect(heights).toEqual(['46px', '23px', '13.1px']);
    expect(container.querySelectorAll('.term-col-summer')).toHaveLength(1);
  });

  it('never draws a bar taller than the strip, or too short to see', () => {
    const { container } = render(
      <TermStrip
        terms={[
          { year_level: 1, semester: 'first', units: 40, subjects: 12 },
          { year_level: 1, semester: 'second', units: 0, subjects: 0 },
        ]}
        size="sm"
        maxUnits={21}
      />,
    );
    const heights = [...container.querySelectorAll('.term-bar')].map((bar) => bar.style.height);
    expect(heights).toEqual(['28px', '3px']);
  });

  it('links each bar to its term when given a link builder', () => {
    render(
      <MemoryRouter initialEntries={['/programs/BSIT']}>
        <TermStrip
          terms={TERMS}
          label="BSIT terms"
          activeKey="y1-second"
          termHref={(term) => `/programs/BSIT/curriculum#y${term.year_level}-${term.semester}`}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('group', { name: 'BSIT terms' })).toBeTruthy();
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual([
      'First Year, First Semester: 21 units, 8 subjects',
      'First Year, Second Semester: 10.5 units, 4 subjects',
      'Second Year, Summer / Midyear: 6 units, 1 subject',
    ]);
    expect(links[0].getAttribute('href')).toBe('/programs/BSIT/curriculum#y1-first');
    expect(links[1].className).toContain('term-col-active');
  });

  it('labels years only when asked', () => {
    const { rerender } = render(<TermStrip terms={TERMS} />);
    expect(screen.queryByText('Year 1')).toBeNull();
    rerender(<TermStrip terms={TERMS} showYears />);
    expect(screen.getByText('Year 1')).toBeTruthy();
    expect(screen.getByText('Year 2')).toBeTruthy();
  });
});
