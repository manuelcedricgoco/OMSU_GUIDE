import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answer, open, requests, resetStaff, stubApi } from './helpers/staff.jsx';
import { OTHER_DEPARTMENT, programAnswers } from './helpers/programs.js';

const NOTE =
  'These suggestions are based only on the interests you shared. They are a starting point for exploring programs, ' +
  'not a test of ability or an admission decision. Talk to the campus guidance office or the department before deciding.';

beforeEach(() => {
  sessionStorage.clear();
  window.print = vi.fn();
});
afterEach(() => {
  cleanup();
  resetStaff();
  delete window.print;
});

function openGuide(path = '/guide', values) {
  stubApi(programAnswers(values));
  return open(path);
}
const sheet = () => screen.findByRole('article', { name: 'Your program guide' });
const where = (router) => router.state.location.pathname + router.state.location.search;
const choose = async (code) => fireEvent.click(await screen.findByRole('checkbox', { name: new RegExp(`^${code} `) }));

describe('the program guide', () => {
  it('fills in as programs are chosen, and keeps them in the address', async () => {
    const { router } = openGuide();
    expect(await screen.findByText('Choose a program to begin')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Print or save as PDF' }).disabled).toBe(true);

    await choose('BSIT');
    await waitFor(() => expect(where(router)).toBe('/guide?programs=BSIT'));
    const guide = await sheet();
    expect(within(guide).getByRole('heading', { level: 2, name: 'Information Technology' })).toBeTruthy();
    expect(within(guide).getByText('Program guide')).toBeTruthy();
    expect(await within(guide).findByText('First Semester, 3 units')).toBeTruthy();
    expect(within(guide).getByText('Take first: IT 101')).toBeTruthy();
    expect(within(guide).getByText('Senior high school report card.')).toBeTruthy();
    expect(within(guide).getByText('Web developer')).toBeTruthy();
    // A regulated career without its own note still says that it needs a license.
    expect(within(guide).getByText('License required')).toBeTruthy();
    expect(within(guide).getByText('csd@example.edu')).toBeTruthy();
    expect(within(guide).getByText('Please confirm official requirements')).toBeTruthy();

    await choose('BEEd');
    await waitFor(() => expect(where(router)).toBe('/guide?programs=BSIT%2CBEEd'));
    expect(await within(guide).findByRole('heading', { level: 2, name: 'Bachelor of Elementary Education' })).toBeTruthy();
    // Each program after the first starts on a page of its own.
    expect(within(guide).getAllByRole('heading', { level: 2 }).map((heading) => heading.closest('section').className)).toEqual([
      'guide-program ',
      'guide-program guide-next',
    ]);
  });

  it('opens with the programs in the address, and says when one is not found', async () => {
    openGuide('/guide?programs=BSIT,bsit,NOPE');
    const guide = await sheet();
    expect(await within(guide).findByRole('heading', { level: 2, name: 'Information Technology' })).toBeTruthy();
    expect(await within(guide).findByText('NOPE was not found. It may have been renamed or removed.')).toBeTruthy();
    // The same program twice is printed once.
    expect(within(guide).getAllByRole('heading', { level: 2 })).toHaveLength(1);
    expect(screen.getByRole('checkbox', { name: /^BSIT / }).checked).toBe(true);
  });

  it('holds four programs at most', async () => {
    openGuide('/guide?programs=BEEd,BSBA-FM,BSIT,BSBA-OM');
    expect(await screen.findByText('Choose up to 4.')).toBeTruthy();
    expect((await screen.findByRole('checkbox', { name: /^BSCrim / })).disabled).toBe(true);
    expect(screen.getByRole('checkbox', { name: /^BSIT / }).disabled).toBe(false);
  });

  it('leaves out the parts the visitor unticks', async () => {
    openGuide('/guide?programs=BSIT');
    const guide = await sheet();
    await within(guide).findByText('Web developer');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Careers' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Curriculum, term by term' }));
    expect(within(guide).queryByText('Web developer')).toBeNull();
    expect(within(guide).queryByText('IT 101')).toBeNull();
    expect(within(guide).getByText('Senior high school report card.')).toBeTruthy();
    // The choice stays for the rest of the visit.
    expect(JSON.parse(sessionStorage.getItem('omsu-guide-program-guide')).parts).toEqual(['about', 'admission', 'contact', 'interests', 'checklist', 'notes']);
  });

  it('puts the name and notes on the guide without sending them anywhere', async () => {
    openGuide('/guide?programs=BSIT');
    const guide = await sheet();
    expect(guide.querySelectorAll('.guide-line')).toHaveLength(6);

    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Juana Dela Cruz' } });
    fireEvent.change(screen.getByLabelText('Your notes'), { target: { value: 'Ask about the entrance exam.' } });
    expect(within(guide).getByText('Prepared for Juana Dela Cruz')).toBeTruthy();
    expect(within(guide).getByText('Ask about the entrance exam.')).toBeTruthy();
    expect(guide.querySelectorAll('.guide-line')).toHaveLength(0);
    expect(JSON.stringify(requests)).not.toContain('Juana');
    expect(JSON.parse(sessionStorage.getItem('omsu-guide-program-guide'))).toMatchObject({ name: 'Juana Dela Cruz' });
  });

  it('asks before clearing the name and notes', async () => {
    sessionStorage.setItem('omsu-guide-program-guide', JSON.stringify({ name: 'Juana', notes: 'Bring my card.' }));
    openGuide('/guide?programs=BSIT');
    const guide = await sheet();
    expect(within(guide).getByText('Prepared for Juana')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Clear name and notes' }));
    await answer('Cancel');
    expect(screen.getByLabelText('Your name').value).toBe('Juana');

    fireEvent.click(screen.getByRole('button', { name: 'Clear name and notes' }));
    expect(within(await screen.findByRole('dialog')).getByText('Clear your name and notes?')).toBeTruthy();
    await answer('Clear them');
    await waitFor(() => expect(screen.getByLabelText('Your name').value).toBe(''));
    expect(screen.getByLabelText('Your notes').value).toBe('');
    expect(within(guide).queryByText('Prepared for Juana')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear name and notes' })).toBeNull();
  });

  it('lists what to do before applying, once for each department', async () => {
    openGuide('/guide?programs=BSIT,BSBA-OM,BEEd', { BEEd: { department: OTHER_DEPARTMENT, admission_requirements: null } });
    const guide = await sheet();
    await within(guide).findByRole('heading', { level: 2, name: 'Bachelor of Elementary Education' });
    const list = within(guide).getByRole('heading', { name: 'Before you apply' }).closest('section');
    await waitFor(() =>
      expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'Confirm the admission requirements and the application schedule with the Admission Office.',
        'Prepare the documents that the admission requirements ask for.',
        'Ask the Computer Studies Department which curriculum applies to students who start this school year.',
        'Ask the Teacher Education Department which curriculum applies to students who start this school year.',
        'Read the first-year subjects, so you know what to expect.',
        'Write down your questions, and bring this guide when you visit the campus.',
      ]),
    );
  });

  it('prints when asked', async () => {
    openGuide('/guide?programs=BSIT');
    await sheet();
    fireEvent.click(screen.getByRole('button', { name: 'Print or save as PDF' }));
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it('carries the interest check results only from the interest check', async () => {
    const interests = {
      note: NOTE,
      matches: [{ program_id: 'prog-BSIT', program_code: 'BSIT', program_name: 'Information Technology', match: 82, matched_interests: ['Computers'] }],
      interests: [{ name: 'Computers', share: 60 }],
    };
    openGuide({ pathname: '/guide', search: '?programs=BSIT', state: { interests } });
    const guide = await sheet();
    const results = within(guide).getByRole('heading', { name: 'Your interest check results' }).closest('section');
    expect(within(results).getByText('82% match')).toBeTruthy();
    expect(within(results).getByText('Your interests: Computers (60%)')).toBeTruthy();
    expect(within(results).getByText(NOTE)).toBeTruthy();

    // Ticking another program keeps them.
    await choose('BSBA-OM');
    expect(await within(guide).findByRole('heading', { level: 2, name: 'Business Administration major in Operations Management' })).toBeTruthy();
    expect(within(guide).getByText('82% match')).toBeTruthy();
    cleanup();
    resetStaff();

    // Opened any other way, the guide has no such part to offer.
    openGuide('/guide?programs=BSIT');
    await sheet();
    expect(screen.queryByRole('checkbox', { name: 'Your interest check results' })).toBeNull();
    expect(screen.queryByText('Your interest check results')).toBeNull();
  });

  it('is offered on every program page', async () => {
    openGuide('/programs/BSIT');
    const link = await screen.findByRole('link', { name: 'Make a printable guide' });
    expect(link.getAttribute('href')).toBe('/guide?programs=BSIT');
  });
});
