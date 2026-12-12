import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, apiError, contentAdmin, fakeSupabase, openAs, rep, resetStaff, sent } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

afterEach(() => {
  cleanup();
  resetStaff();
});

const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

const program = {
  id: 'prog-1',
  program_code: 'BSIT',
  program_name: 'Bachelor of Science in Information Technology',
  department_id: 'dep-a',
  department: { id: 'dep-a', code: 'CSD', name: 'Computer Studies Department' },
  duration_years: 4,
  overview: 'Old overview',
  objectives: ['First', 'Second'],
  educational_focus: null,
  skills: [],
  career_overview: null,
  admission_requirements: null,
  status: 'active',
  is_sample: false,
  open_review: null,
  returned_review: null,
  curriculum_versions: [],
  careers: [],
};

describe('editing a program', () => {
  it('sends only what changed, and keeps the published version until a review', async () => {
    let record = program;
    openAs(rep, '/staff/programs/prog-1', {
      'GET /admin/programs/prog-1': () => ({ data: record }),
      'PATCH /admin/programs/prog-1': ({ body }) => {
        record = { ...program, open_review: { id: 'rev-1', status: 'draft', change_type: 'update', proposed_changes: body, submitted_by: null } };
        return { data: record, meta: { mode: 'change_request' } };
      },
      'POST /admin/programs/prog-1/submit': () => {
        record = { ...record, open_review: { ...record.open_review, status: 'submitted', submitted_by: rep.id, submitted_at: '2026-12-11T02:00:00Z' } };
        return { data: record };
      },
    });
    await screen.findByRole('heading', { name: program.program_name });
    // Representatives work in their own department, so it is not theirs to change.
    expect(screen.queryByLabelText('Department')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save changes' }).disabled).toBe(true);

    change('Overview (optional)', 'New overview');
    change('Skills developed (optional)', ' Programming \n\nDatabases');
    click('Save changes');
    expect(await screen.findByText('Saved. Submit the changes when they are ready.')).toBeTruthy();
    expect(sent('PATCH', '/admin/programs/prog-1')[0].body).toEqual({ overview: 'New overview', skills: ['Programming', 'Databases'] });
    expect(screen.getByText('Your changes are saved but not submitted yet. Visitors still see the published version.')).toBeTruthy();

    change('Note for the reviewer (optional)', 'From the 2026 prospectus');
    click('Submit changes for review');
    await answer('Submit for review');
    expect(await screen.findByText(/^Submitted for review\./)).toBeTruthy();
    expect(sent('POST', '/admin/programs/prog-1/submit')[0].body).toEqual({ summary: 'From the 2026 prospectus' });
    // Locked while someone reviews it, and the form shows what was submitted.
    expect(screen.getByLabelText('Overview (optional)').value).toBe('New overview');
    expect(screen.getByLabelText('Overview (optional)').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Save/ })).toBeNull();
  });

  it('does not submit changes that are still unsaved', async () => {
    openAs(rep, '/staff/programs/prog-1', { 'GET /admin/programs/prog-1': { ...program, status: 'draft' } });
    await screen.findByRole('heading', { name: program.program_name });
    expect(screen.getByRole('button', { name: 'Submit for review' }).disabled).toBe(false);
    change('Overview (optional)', 'Not saved');
    expect(screen.getByRole('button', { name: 'Submit for review' }).disabled).toBe(true);
    expect(screen.getByText('Save your changes before you submit them.')).toBeTruthy();
  });

  it('is read-only for another department', async () => {
    openAs(rep, '/staff/programs/prog-1', { 'GET /admin/programs/prog-1': { ...program, department_id: 'dep-b' } });
    await screen.findByRole('heading', { name: program.program_name });
    expect(screen.getByLabelText('Program name').disabled).toBe(true);
    expect(screen.queryByRole('button', { name: /Save|Submit|Delete/ })).toBeNull();
  });

  it('puts the API’s messages next to the fields they are about', async () => {
    openAs(contentAdmin, '/staff/programs/prog-1', {
      'GET /admin/programs/prog-1': program,
      'PATCH /admin/programs/prog-1': apiError(422, 'VALIDATION_ERROR', 'Some fields need attention.', [{ field: 'duration_years', message: 'Duration cannot be more than 10.' }]),
    });
    await screen.findByRole('heading', { name: program.program_name });
    change('Duration in years (optional)', '40');
    click('Save changes');
    expect(await screen.findByText('Duration cannot be more than 10.')).toBeTruthy();
    const field = screen.getByLabelText('Duration in years (optional)');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(field));
    // Nothing typed is lost.
    expect(field.value).toBe('40');
  });

  it('shows why a submission was returned', async () => {
    openAs(rep, '/staff/programs/prog-1', {
      'GET /admin/programs/prog-1': {
        ...program,
        status: 'draft',
        returned_review: { id: 'rev-0', change_type: 'create', review_notes: 'The duration is wrong.', decided_by_name: 'Carla Admin', decided_at: '2026-12-01T02:00:00Z' },
      },
    });
    expect(await screen.findByText('The duration is wrong.')).toBeTruthy();
    expect(screen.getByText(/^Returned for correction by Carla Admin on/)).toBeTruthy();
  });

  it('asks before deleting a draft, and says so afterwards', async () => {
    const { router } = openAs(rep, '/staff/programs/prog-1', {
      'GET /admin/programs/prog-1': { ...program, status: 'draft' },
      'DELETE /admin/programs/prog-1': { deleted: true },
    });
    await screen.findByRole('heading', { name: program.program_name });
    click('Delete this draft');
    const dialog = await screen.findByRole('dialog', { name: 'Delete this program?' });
    expect(sent('DELETE', '/admin/programs/prog-1')).toHaveLength(0);
    // Browsers give the keyboard to a dialog's first button, which must not be the one that deletes.
    expect(within(dialog).getAllByRole('button')[0].textContent).toBe('Cancel');
    await answer('Delete it');
    expect(await screen.findByText('Draft deleted.')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/staff/programs');
  });

  it('asks before leaving unsaved changes behind', async () => {
    const { router } = openAs(rep, '/staff/programs/prog-1', { 'GET /admin/programs/prog-1': program });
    await screen.findByRole('heading', { name: program.program_name });
    change('Overview (optional)', 'Unsaved');
    fireEvent.click(screen.getByRole('link', { name: 'All programs' }));
    await screen.findByRole('dialog', { name: 'Leave without saving?' });
    await answer('Stay here');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/staff/programs/prog-1');
    expect(screen.getByLabelText('Overview (optional)').value).toBe('Unsaved');

    // It asks again the next time.
    fireEvent.click(screen.getByRole('link', { name: 'All programs' }));
    await answer('Leave');
    expect(await screen.findByRole('heading', { name: 'Programs' })).toBeTruthy();
  });
});

describe('adding a subject', () => {
  it('needs the required fields, then opens the new draft', async () => {
    const created = {
      id: 'sub-9', subject_code: 'IT 305', subject_name: 'Web Systems', category: 'major', department_id: 'dep-a', department: rep.department,
      units: 3, lecture_units: 2, laboratory_units: 1, status: 'draft', is_sample: false, open_review: null, returned_review: null, curricula: [],
    };
    const { router } = openAs(rep, '/staff/subjects/new', {
      'POST /admin/subjects': { status: 201, data: created },
      'GET /admin/subjects/sub-9': created,
    });
    await screen.findByRole('heading', { name: 'New subject' });
    click('Save draft');
    expect(screen.getByText('Subject code is required.')).toBeTruthy();
    expect(screen.getByText('Choose the category.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Subject code'));
    expect(sent('POST', '/admin/subjects')).toHaveLength(0);

    change('Subject code', 'IT 305');
    change('Category', 'major');
    change('Subject title', 'Web Systems');
    change('Units (optional)', '3');
    click('Save draft');
    expect(await screen.findByRole('heading', { name: 'Web Systems' })).toBeTruthy();
    expect(screen.getByText('Draft saved.')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/staff/subjects/sub-9');
    const [{ body }] = sent('POST', '/admin/subjects');
    expect(body).toMatchObject({ subject_code: 'IT 305', subject_name: 'Web Systems', category: 'major', units: 3, department_id: 'dep-a' });
  });
});

describe('a curriculum draft', () => {
  const subject = (entryId, code, values) => ({
    entry_id: entryId,
    subject_id: `sub-${entryId}`,
    subject_code: code,
    subject_name: `${code} title`,
    units: 3,
    category: 'major',
    notes: null,
    status: 'published',
    display_order: 1,
    prerequisites: [],
    corequisites: [],
    ...values,
  });
  const term = (semester, label, subjects) => ({ semester, label, total_units: subjects.length * 3, subjects });
  const version = {
    id: 'ver-1',
    program_id: 'prog-1',
    program: { id: 'prog-1', program_code: 'BSIT', program_name: 'Information Technology', department_id: 'dep-a' },
    version_name: 'BSIT Curriculum 2026',
    effective_school_year: '2026-2027',
    approval_reference: null,
    notes: null,
    document_id: null,
    document: null,
    status: 'draft',
    editable: true,
    is_sample: false,
    total_units: 9,
    subject_count: 3,
    warnings: ['IT 102 comes before its prerequisite.'],
    open_review: null,
    returned_review: null,
    years: [
      {
        year_level: 1,
        label: 'First Year',
        terms: [
          term('first', 'First Semester', [subject('e1', 'IT 101', { display_order: 1 }), subject('e2', 'IT 102', { display_order: 2 })]),
          term('second', 'Second Semester', [subject('e3', 'IT 103')]),
        ],
      },
    ],
  };
  const answers = { 'GET /admin/curricula/ver-1': version, 'GET /admin/documents': [] };

  it('adds subjects one after another without the mouse', async () => {
    openAs(rep, '/staff/curricula/ver-1', {
      ...answers,
      'GET /admin/subjects': ({ query }) => ({
        data: query.q === 'net' ? [{ id: 'sub-n', subject_code: 'IT 201', subject_name: 'Networking', units: 3, status: 'draft' }, { id: 'sub-e1', subject_code: 'IT 101', subject_name: 'IT 101 title', units: 3, status: 'published' }] : [],
        meta: { total: 2 },
      }),
      'POST /admin/curricula/ver-1/entries': { status: 201, data: {} },
    });
    await screen.findByRole('heading', { name: 'BSIT Curriculum 2026' });
    expect(screen.getByText('IT 102 comes before its prerequisite.')).toBeTruthy();
    change('Subject', 'net');
    fireEvent.click(await screen.findByRole('button', { name: /IT 201 *Networking/ }));
    expect(document.activeElement).toBe(screen.getByLabelText('Year'));
    change('Year', '2');
    change('Term', 'second');
    click('Add to curriculum');
    expect(await screen.findByText('IT 201 added to Second Year, Second Semester.')).toBeTruthy();
    expect(sent('POST', '/admin/curricula/ver-1/entries')[0].body).toEqual({ subject_id: 'sub-n', year_level: 2, semester: 'second' });
    expect(document.activeElement).toBe(screen.getByLabelText('Subject'));

    change('Subject', 'net');
    const taken = await screen.findByRole('button', { name: /IT 101 title/ });
    expect(taken.disabled).toBe(true);
    expect(taken.textContent).toContain('Already in this curriculum');
  });

  it('only offers prerequisites from earlier terms', async () => {
    openAs(rep, '/staff/curricula/ver-1', { ...answers, 'POST /admin/curricula/ver-1/entries/e3/requisites': { status: 201, data: {} } });
    await screen.findByRole('heading', { name: 'BSIT Curriculum 2026' });
    click('Change IT 103');
    const group = screen.getByRole('group', { name: 'Subjects to take first or together' });
    const choices = () => within(group).getAllByRole('option').map((option) => option.textContent);
    expect(choices()).toEqual(expect.arrayContaining(['IT 101, IT 101 title', 'IT 102, IT 102 title']));
    fireEvent.change(within(group).getByLabelText('Kind'), { target: { value: 'corequisite' } });
    expect(choices()).toContain('No other subject in this term');
    fireEvent.change(within(group).getByLabelText('Kind'), { target: { value: 'prerequisite' } });
    fireEvent.change(within(group).getByLabelText('Subject'), { target: { value: 'sub-e1' } });
    fireEvent.click(within(group).getByRole('button', { name: 'Add' }));
    await waitFor(() =>
      expect(sent('POST', '/admin/curricula/ver-1/entries/e3/requisites')[0]?.body).toEqual({
        prerequisite_subject_id: 'sub-e1',
        requisite_type: 'prerequisite',
      }),
    );
  });

  it('moves a subject down by rewriting only the positions that change', async () => {
    openAs(rep, '/staff/curricula/ver-1', {
      ...answers,
      'PATCH /admin/curricula/ver-1/entries/e1': {},
      'PATCH /admin/curricula/ver-1/entries/e2': {},
    });
    await screen.findByRole('heading', { name: 'BSIT Curriculum 2026' });
    expect(screen.getByRole('button', { name: 'Move IT 101 up' }).disabled).toBe(true);
    click('Move IT 101 down');
    await waitFor(() => expect(sent('PATCH', '/admin/curricula/ver-1/entries/e1')).toHaveLength(1));
    expect(sent('PATCH', '/admin/curricula/ver-1/entries/e2')[0].body).toEqual({ display_order: 1 });
    expect(sent('PATCH', '/admin/curricula/ver-1/entries/e1')[0].body).toEqual({ display_order: 2 });
  });

  it('removes a subject only after asking', async () => {
    openAs(rep, '/staff/curricula/ver-1', { ...answers, 'DELETE /admin/curricula/ver-1/entries/e2': {} });
    await screen.findByRole('heading', { name: 'BSIT Curriculum 2026' });
    click('Change IT 102');
    click('Remove');
    await screen.findByRole('dialog', { name: 'Remove IT 102 from this curriculum?' });
    expect(sent('DELETE', '/admin/curricula/ver-1/entries/e2')).toHaveLength(0);
    await answer('Remove it');
    await waitFor(() => expect(sent('DELETE', '/admin/curricula/ver-1/entries/e2')).toHaveLength(1));
  });

  it('cannot be changed once published, only copied into a new version', async () => {
    const { router } = openAs(rep, '/staff/curricula/ver-1', {
      ...answers,
      'GET /admin/curricula/ver-1': { ...version, status: 'published', editable: false, warnings: [] },
      'POST /admin/curricula/ver-1/clone': { status: 201, data: { id: 'ver-2' } },
      'GET /admin/curricula/ver-2': { ...version, id: 'ver-2', version_name: 'BSIT Curriculum 2027' },
    });
    await screen.findByRole('heading', { name: 'BSIT Curriculum 2026' });
    expect(screen.queryByRole('heading', { name: 'Add a subject' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Change IT|^Move IT/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Edit details|Link the official document/ })).toBeNull();
    click('Create a new version');
    expect(screen.getByLabelText('Starts in school year').value).toBe('2027-2028');
    change('Version name', 'BSIT Curriculum 2027');
    click('Create the new version');
    await answer('Create the new version');
    expect(await screen.findByRole('heading', { name: 'BSIT Curriculum 2027' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/staff/curricula/ver-2');
    expect(sent('POST', '/admin/curricula/ver-1/clone')[0].body).toEqual({ version_name: 'BSIT Curriculum 2027', effective_school_year: '2027-2028' });
  });

  it('still lets a content administrator link the official document once published', async () => {
    openAs(contentAdmin, '/staff/curricula/ver-1', {
      ...answers,
      'GET /admin/curricula/ver-1': { ...version, status: 'published', editable: false, warnings: [] },
      'GET /admin/documents': [{ id: 'doc-1', title: 'Approved BSIT curriculum' }],
      'PATCH /admin/curricula/ver-1': {},
    });
    await screen.findByRole('heading', { name: 'BSIT Curriculum 2026' });
    click('Link the official document');
    await screen.findByRole('option', { name: 'Approved BSIT curriculum' });
    expect(screen.queryByLabelText(/^Version name/)).toBeNull();
    change(/^Official document/, 'doc-1');
    click('Save details');
    await waitFor(() => expect(sent('PATCH', '/admin/curricula/ver-1')[0]?.body).toEqual({ document_id: 'doc-1' }));
  });
});
