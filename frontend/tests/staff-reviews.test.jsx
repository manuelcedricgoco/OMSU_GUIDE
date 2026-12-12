import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, apiError, contentAdmin, fakeSupabase, openAs, rep, resetStaff, sent } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

afterEach(() => {
  cleanup();
  resetStaff();
});

const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const decisions = () =>
  screen
    .queryAllByRole('button')
    .map((button) => button.textContent.trim())
    .filter((name) => /^(Approve|Publish|Return for correction)$/.test(name));

const review = {
  id: 'rev-1',
  entity_type: 'program',
  entity_id: 'prog-1',
  change_type: 'update',
  entity_label: 'BSIT · Bachelor of Science in Information Technology',
  status: 'submitted',
  submitted_by: rep.id,
  submitted_by_name: 'Rosa Rep',
  submitted_at: '2026-12-10T02:00:00Z',
  updated_at: '2026-12-10T02:00:00Z',
  department: rep.department,
  summary: 'From the 2026 prospectus',
  is_sample: false,
  review_notes: null,
  history: [{ id: 'h1', label: 'Submitted', by: 'Rosa Rep', at: '2026-12-10T02:00:00Z', notes: null }],
  entity: { id: 'prog-1' },
  curriculum: null,
  changes: [
    {
      field: 'overview',
      label: 'Overview',
      before: 'A four year program.',
      current: 'A four year program.',
      proposed: 'A four year degree program.',
      changed_since_proposal: false,
    },
    {
      field: 'skills',
      label: 'Skills',
      before: ['Programming', 'Typing'],
      current: ['Programming', 'Typing'],
      proposed: ['Programming', 'Databases'],
      changed_since_proposal: true,
    },
  ],
};

const approved = { ...review, status: 'approved', decided_by_name: 'Carla Admin', decided_at: '2026-12-11T02:00:00Z' };

describe('the list of submissions', () => {
  it('opens on what still needs a decision', async () => {
    openAs(contentAdmin, '/staff/reviews', {
      'GET /admin/reviews': { data: [review], meta: { page: 1, total: 1, total_pages: 1 } },
    });
    const link = await screen.findByRole('link', { name: 'BSIT Bachelor of Science in Information Technology' });
    expect(link.getAttribute('href')).toBe('/staff/reviews/rev-1');
    expect(sent('GET', '/admin/reviews')[0].query).toEqual({ status: 'submitted,under_review,approved' });
    expect(screen.getByText('Changes to a program')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'To review or publish' }).getAttribute('aria-current')).toBe('page');

    fireEvent.click(screen.getByRole('link', { name: 'Returned' }));
    await waitFor(() => expect(sent('GET', '/admin/reviews').at(-1).query).toEqual({ status: 'rejected' }));
  });
});

describe('reviewing changes', () => {
  it('marks what was removed and added, and warns when the published text moved on', async () => {
    openAs(contentAdmin, '/staff/reviews/rev-1', { 'GET /admin/reviews/rev-1': review });
    await screen.findByRole('heading', { name: 'What changes' });
    const overview = screen.getByRole('heading', { name: 'Overview' }).closest('section');
    expect([...overview.querySelectorAll('ins')].map((mark) => mark.textContent.trim())).toEqual(['degree']);
    expect(overview.querySelectorAll('del')).toHaveLength(0);
    const skills = screen.getByRole('heading', { name: 'Skills developed' }).closest('section');
    expect(skills.querySelector('del').textContent).toBe('Typing');
    expect(skills.querySelector('ins').textContent).toBe('Databases');
    expect(within(skills).getByText(/The published text changed after this was written/)).toBeTruthy();
    expect(screen.getByText('From the 2026 prospectus')).toBeTruthy();
  });

  it('needs notes before it returns a submission', async () => {
    let current = review;
    openAs(contentAdmin, '/staff/reviews/rev-1', {
      'GET /admin/reviews/rev-1': () => ({ data: current }),
      'POST /admin/reviews/rev-1/reject': ({ body }) => {
        current = { ...approved, status: 'rejected', review_notes: body.notes };
        return { data: current };
      },
    });
    await screen.findByRole('heading', { name: 'Your decision' });
    click('Return for correction');
    expect(screen.getByText('Say what needs to be corrected, so the department can fix it.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Notes for the department'));
    expect(sent('POST', '/admin/reviews/rev-1/reject')).toHaveLength(0);

    const notes = 'Check the overview against the prospectus.';
    fireEvent.change(screen.getByLabelText('Notes for the department'), { target: { value: notes } });
    click('Return for correction');
    await answer('Return it');
    expect(await screen.findByText('Returned to the department with your notes.')).toBeTruthy();
    expect(sent('POST', '/admin/reviews/rev-1/reject')[0].body).toEqual({ notes });
    expect(screen.getByText(notes)).toBeTruthy();
    expect(decisions()).toEqual([]);
  });

  it('approves first, then publishes', async () => {
    let current = review;
    openAs(contentAdmin, '/staff/reviews/rev-1', {
      'GET /admin/reviews/rev-1': () => ({ data: current }),
      'POST /admin/reviews/rev-1/approve': () => {
        current = approved;
        return { data: current };
      },
      'POST /admin/reviews/rev-1/publish': () => {
        current = { ...approved, status: 'published', published_by_name: 'Carla Admin', published_at: '2026-12-11T03:00:00Z' };
        return { data: current };
      },
    });
    await screen.findByRole('heading', { name: 'Your decision' });
    expect(decisions()).toEqual(['Approve', 'Return for correction']);
    click('Approve');
    await answer('Approve');
    expect(await screen.findByText('Approved. Publish it when visitors should see it.')).toBeTruthy();
    expect(sent('POST', '/admin/reviews/rev-1/approve')[0].body).toEqual({ notes: null });
    expect(decisions()).toEqual(['Publish', 'Return for correction']);
    click('Publish');
    await answer('Publish');
    expect(await screen.findByText('Published. Visitors can see it now.')).toBeTruthy();
    expect(decisions()).toEqual([]);
  });

  it('cannot be decided by the person who submitted it', async () => {
    openAs(contentAdmin, '/staff/reviews/rev-1', { 'GET /admin/reviews/rev-1': { ...review, submitted_by: contentAdmin.id } });
    expect(await screen.findByText('You submitted this, so another content administrator has to review it.')).toBeTruthy();
    expect(decisions()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Withdraw from review' })).toBeTruthy();
  });

  it('cannot be decided by a department representative', async () => {
    openAs(rep, '/staff/reviews/rev-1', { 'GET /admin/reviews/rev-1': review });
    await screen.findByRole('heading', { name: 'Review' });
    expect(decisions()).toEqual([]);
  });

  it('explains a decision the API refuses', async () => {
    openAs(contentAdmin, '/staff/reviews/rev-1', {
      'GET /admin/reviews/rev-1': review,
      'POST /admin/reviews/rev-1/approve': apiError(409, 'WORKFLOW', 'This submission was already decided.'),
    });
    await screen.findByRole('heading', { name: 'Your decision' });
    click('Approve');
    await answer('Approve');
    expect((await screen.findByRole('alert')).textContent).toBe('This submission was already decided.');
  });

  it('lists what was left blank in a new record', async () => {
    openAs(contentAdmin, '/staff/reviews/rev-1', {
      'GET /admin/reviews/rev-1': {
        ...review,
        change_type: 'create',
        changes: null,
        entity: { id: 'prog-1', program_code: 'BSIT', program_name: 'Information Technology', department: rep.department, overview: 'What it is', skills: [], objectives: ['One'] },
      },
    });
    await screen.findByRole('heading', { name: 'What was written' });
    expect(screen.getByText('What it is')).toBeTruthy();
    expect(screen.getByText(/^Left blank: duration in years, educational focus, skills developed/)).toBeTruthy();
  });
});

describe('reviewing a curriculum', () => {
  const subject = (entryId, code, name, prerequisites = []) => ({
    entry_id: entryId,
    subject_id: `s-${entryId}`,
    subject_code: code,
    subject_name: name,
    units: 3,
    prerequisites,
    corequisites: [],
  });
  const curriculum = {
    ...approved,
    entity_type: 'curriculum_version',
    entity_id: 'ver-2',
    change_type: 'create',
    entity_label: 'BSIT · BSIT Curriculum 2026',
    changes: null,
    entity: { id: 'ver-2', effective_school_year: '2026-2027', approval_reference: 'BOR 12' },
    curriculum: {
      total_units: 6,
      subject_count: 2,
      warnings: ['IT 102 has no units.'],
      comparison: {
        against: { id: 'ver-1', version_name: 'BSIT Curriculum 2022' },
        previous_total_units: 3,
        added: [{ subject_id: 's-e2', subject_code: 'IT 102', subject_name: 'Programming', term_label: 'First Year, First Semester' }],
        removed: [],
        moved: [],
      },
      years: [
        {
          year_level: 1,
          label: 'First Year',
          terms: [
            {
              semester: 'first',
              label: 'First Semester',
              total_units: 6,
              subjects: [subject('e1', 'IT 101', 'Computing'), subject('e2', 'IT 102', 'Programming', [{ subject_code: 'IT 101' }])],
            },
          ],
        },
      ],
    },
  };

  it('compares it with the published version and only archives that one when asked', async () => {
    openAs(contentAdmin, '/staff/reviews/rev-1', {
      'GET /admin/reviews/rev-1': curriculum,
      'POST /admin/reviews/rev-1/publish': {},
    });
    expect(await screen.findByRole('heading', { name: 'Compared with BSIT Curriculum 2022' })).toBeTruthy();
    expect(screen.getByText('3 more units: 6 instead of 3.')).toBeTruthy();
    expect(screen.getByText('IT 102 has no units.')).toBeTruthy();
    expect(within(screen.getByRole('row', { name: /IT 102/ })).getByText('Added')).toBeTruthy();

    click('Publish');
    expect((await screen.findByRole('dialog')).textContent).not.toContain('is archived at the same time');
    await answer('Publish');
    await waitFor(() => expect(sent('POST', '/admin/reviews/rev-1/publish')[0]?.body).toEqual({ archive_previous: false }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Publish' }).disabled).toBe(false));
    fireEvent.click(screen.getByLabelText('Archive BSIT Curriculum 2022'));
    click('Publish');
    expect((await screen.findByRole('dialog')).textContent).toContain('BSIT Curriculum 2022 is archived at the same time.');
    await answer('Publish');
    await waitFor(() => expect(sent('POST', '/admin/reviews/rev-1/publish')[1]?.body).toEqual({ archive_previous: true }));
  });
});
