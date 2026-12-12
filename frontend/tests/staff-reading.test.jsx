import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, fakeSupabase, openAs, rep, resetStaff, sent } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetStaff();
});

const withAi = { ...rep, features: { ai: true } };
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

const document_ = {
  id: 'doc-1',
  title: 'BSIT prospectus',
  document_type: 'prospectus',
  program_id: 'prog-1',
  program: { id: 'prog-1', program_code: 'BSIT' },
  department_id: 'dep-a',
  verification_status: 'pending',
  is_public: false,
  original_filename: 'prospectus.pdf',
  file_size: 1000,
  mime_type: 'application/pdf',
  created_at: '2026-12-01T00:00:00Z',
};

const row = (values) => ({
  subject_code: 'IT 101',
  subject_name: 'Introduction to Computing',
  units: 3,
  lecture_units: 2,
  laboratory_units: 1,
  year_level: 1,
  semester: 'first',
  category: 'major',
  prerequisites: [],
  corequisites: [],
  note: '',
  checked: false,
  ...values,
});

const reading = (values) => ({
  id: 'r1',
  status: 'ready',
  document_id: 'doc-1',
  document: { id: 'doc-1', title: 'BSIT prospectus', mime_type: 'application/pdf', verification_status: 'pending' },
  program: { id: 'prog-1', program_code: 'BSIT', program_name: 'Information Technology' },
  rows: [row(), row({ subject_code: 'IT 102', subject_name: 'Computer Programming 1', semester: 'second', prerequisites: ['IT 101'] })],
  notes: 'The units on page 2 were blurred.',
  known_subjects: [{ id: 's1', subject_code: 'IT 101', subject_name: 'Introduction to Computing', status: 'published' }],
  created_at: '2026-12-12T01:00:00Z',
  ...values,
});

describe('asking AI to list the subjects of a file', () => {
  it('says what is sent to Google first, then opens the reading', async () => {
    openAs(withAi, '/staff/documents', {
      'GET /admin/documents': [document_],
      'GET /admin/readings': [],
      'POST /admin/readings': { status: 202, data: { id: 'r1', status: 'reading' } },
      'GET /admin/readings/r1': reading({ status: 'reading', rows: [], known_subjects: [] }),
    });
    fireEvent.click(await screen.findByRole('button', { name: /Manage/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'List its subjects with AI' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Google may keep what is sent/)).toBeTruthy();
    await answer('Send it');

    await waitFor(() => expect(sent('POST', '/admin/readings')[0]?.body).toEqual({ document_id: 'doc-1' }));
    expect(await screen.findByText('Gemini is reading the file.')).toBeTruthy();
  });

  it('sends nothing when the question is turned down', async () => {
    openAs(withAi, '/staff/documents', { 'GET /admin/documents': [document_], 'GET /admin/readings': [] });
    fireEvent.click(await screen.findByRole('button', { name: /Manage/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'List its subjects with AI' }));
    await answer('Cancel');
    expect(sent('POST', '/admin/readings')).toHaveLength(0);
  });

  it('explains why it is not offered when the server has no Gemini key', async () => {
    openAs({ ...rep, features: { ai: false } }, '/staff/documents', { 'GET /admin/documents': [document_] });
    fireEvent.click(await screen.findByRole('button', { name: /Manage/ }));
    expect(await screen.findByText(/It needs a Gemini key/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'List its subjects with AI' })).toBeNull();
  });
});

describe('checking what AI read', () => {
  const page = (values, answers = {}) =>
    // Wrapped in data: a reading has an error field of its own.
    openAs(withAi, '/staff/documents/reading/r1', { 'GET /admin/readings/r1': { data: reading(values) }, ...answers });

  it('marks subjects that are already in the subject list and what AI found hard to read', async () => {
    page();
    expect(await screen.findByRole('heading', { name: 'Check the subjects AI read' })).toBeTruthy();
    expect(screen.getByText('The units on page 2 were blurred.')).toBeTruthy();
    expect(screen.getByText('In the subject list')).toBeTruthy();
    expect(screen.getByText('New subject')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'First Year, First Semester' })).toBeTruthy();
    expect(screen.getByText('Prerequisite: IT 101')).toBeTruthy();
  });

  it('makes the draft curriculum only once every subject is ticked', async () => {
    const { router } = page(undefined, { 'POST /admin/readings/r1/apply': { status: 201, data: { id: 'v1', status: 'draft' } } });
    const make = await screen.findByRole('button', { name: 'Make the draft curriculum' });
    expect(make.disabled).toBe(true);

    fireEvent.click(screen.getByLabelText('IT 101 matches the file'));
    expect(make.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('IT 102 matches the file'));
    expect(screen.getByText('Checked: 2 of 2')).toBeTruthy();
    expect(make.disabled).toBe(false);

    fireEvent.change(screen.getByLabelText('Version name'), { target: { value: '2026 revised curriculum' } });
    fireEvent.change(screen.getByLabelText('Effective school year'), { target: { value: '2026-2027' } });
    click('Make the draft curriculum');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Taken from the subject list: 1')).toBeTruthy();
    expect(within(dialog).getByText('Added to the subject list as drafts: 1')).toBeTruthy();
    await answer('Make the draft');

    await waitFor(() => expect(sent('POST', '/admin/readings/r1/apply')).toHaveLength(1));
    const [{ body }] = sent('POST', '/admin/readings/r1/apply');
    expect(body.version_name).toBe('2026 revised curriculum');
    expect(body.effective_school_year).toBe('2026-2027');
    expect(body.rows).toHaveLength(2);
    expect(body.rows[1]).toEqual(row({ subject_code: 'IT 102', subject_name: 'Computer Programming 1', semester: 'second', prerequisites: ['IT 101'], checked: true }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/staff/curricula/v1'));
  });

  it('points out requisites that are not in the list, and lets them be fixed', async () => {
    page({ rows: [row({ checked: true }), row({ subject_code: 'IT 102', subject_name: 'Computer Programming 1', semester: 'second', prerequisites: ['IT 100'], checked: true })] });
    expect(await screen.findByText('IT 100 is not in this list. Fix the code or remove it.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Make the draft curriculum' }).disabled).toBe(true);

    click('Edit IT 102');
    fireEvent.change(screen.getByLabelText('Prerequisites'), { target: { value: 'IT 101' } });
    click('Done');

    expect(screen.queryByText('IT 100 is not in this list. Fix the code or remove it.')).toBeNull();
    // A changed row has to be compared with the file again.
    expect(screen.getByLabelText('IT 102 matches the file').checked).toBe(false);
  });

  it('asks before a subject is removed from the list', async () => {
    page();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove IT 102' }));
    await answer('Remove it');
    await waitFor(() => expect(screen.queryByLabelText('IT 102 matches the file')).toBeNull());
    expect(screen.getByText('Checked: 0 of 1')).toBeTruthy();
  });

  it('saves the checking for later', async () => {
    page(undefined, { 'PATCH /admin/readings/r1': { id: 'r1', status: 'ready' } });
    fireEvent.click(await screen.findByLabelText('IT 101 matches the file'));
    click('Save for later');
    await waitFor(() => expect(sent('PATCH', '/admin/readings/r1')).toHaveLength(1));
    const [{ body }] = sent('PATCH', '/admin/readings/r1');
    expect(body.rows[0]).toEqual(row({ checked: true }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
  });

  it('says why a reading did not work, and can delete it', async () => {
    page({ status: 'failed', error: 'busy', rows: [], notes: null }, { 'DELETE /admin/readings/r1': { data: null } });
    expect(await screen.findByText(/often because the free limit was reached/)).toBeTruthy();
    click('Delete this reading');
    await answer('Delete it');
    await waitFor(() => expect(sent('DELETE', '/admin/readings/r1')).toHaveLength(1));
  });

  it('links to the draft curriculum that was made', async () => {
    page({ status: 'applied', version: { id: 'v1', version_name: '2026 revised curriculum' }, applied_by_name: 'Rosa Rep', applied_at: '2026-12-12T02:00:00Z' });
    const link = await screen.findByRole('link', { name: 'Open 2026 revised curriculum' });
    expect(link.getAttribute('href')).toBe('/staff/curricula/v1');
  });
});
