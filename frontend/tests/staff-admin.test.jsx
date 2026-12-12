import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, apiError, contentAdmin, fakeSupabase, openAs, rep, resetStaff, sent, systemAdmin } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetStaff();
});

const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('staff accounts', () => {
  const account = (person) => ({
    id: person.id,
    full_name: person.full_name,
    email: person.email,
    role: person.role,
    department_id: person.department_id,
    department: person.department,
    is_active: true,
    must_change_password: false,
  });
  const accounts = [account(contentAdmin), account(rep), account(systemAdmin)];
  // The list has a filter called "Role" as well.
  const changeRole = (role) => fireEvent.change(document.getElementById('account-role'), { target: { value: role } });
  const panelOf = (name) => {
    click(`Manage ${name}`);
    return within(screen.getByRole('button', { name: `Close ${name}` }).closest('tbody'));
  };

  it('creates an account and shows its temporary password once', async () => {
    openAs(systemAdmin, '/staff/accounts', {
      'GET /admin/users': { data: accounts },
      'POST /admin/users': ({ body }) => ({ status: 201, data: { ...account(rep), id: 'new-1', full_name: body.full_name, email: body.email } }),
    });
    await screen.findByRole('button', { name: 'Manage Rosa Rep' });
    click('Add an account');
    change('Full name', 'Nina New');
    change('Email', 'nina@example.edu');
    changeRole('department_rep');
    click('Create account');
    // Representatives belong to a department.
    expect(screen.getByText('Choose the department.')).toBeTruthy();
    expect(sent('POST', '/admin/users')).toHaveLength(0);

    await screen.findByRole('option', { name: 'Computer Studies Department' });
    change('Department', 'dep-a');
    click('Create account');
    expect((await screen.findByRole('dialog')).textContent).toContain('Nina New (nina@example.edu) will be able to sign in as Department representative.');
    expect(sent('POST', '/admin/users')).toHaveLength(0);
    await answer('Create account');
    expect(await screen.findByRole('heading', { name: 'Temporary password for Nina New' })).toBeTruthy();
    const [{ body }] = sent('POST', '/admin/users');
    expect(body).toMatchObject({ full_name: 'Nina New', email: 'nina@example.edu', role: 'department_rep', department_id: 'dep-a' });
    expect(body.temporary_password).toMatch(/^[a-hjkmnp-z]{4}-[a-hjkmnp-z]{4}-[2-9]{4}$/);
    expect(screen.getByText(body.temporary_password)).toBeTruthy();

    click('Done');
    expect(screen.queryByText(body.temporary_password)).toBeNull();
  });

  it('keeps what was typed when the email is already used', async () => {
    openAs(systemAdmin, '/staff/accounts', {
      'GET /admin/users': { data: accounts },
      'POST /admin/users': apiError(409, 'DUPLICATE', 'An account with this email address already exists.'),
    });
    await screen.findByRole('button', { name: 'Manage Rosa Rep' });
    click('Add an account');
    change('Full name', 'Nina New');
    change('Email', 'rosa@example.edu');
    changeRole('content_admin');
    click('Create account');
    await answer('Create account');
    expect((await screen.findByRole('alert')).textContent).toBe('An account with this email address already exists.');
    expect(screen.getByLabelText('Full name').value).toBe('Nina New');
  });

  it('clears the department when someone stops representing it', async () => {
    openAs(systemAdmin, '/staff/accounts', { 'GET /admin/users': { data: accounts }, [`PATCH /admin/users/${rep.id}`]: {} });
    await screen.findByRole('button', { name: 'Manage Rosa Rep' });
    const panel = panelOf('Rosa Rep');
    fireEvent.change(panel.getByLabelText('Role'), { target: { value: 'content_admin' } });
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    await answer('Change it');
    await waitFor(() => expect(sent('PATCH', `/admin/users/${rep.id}`)[0]?.body).toEqual({ role: 'content_admin', department_id: null }));
  });

  it('asks before it turns someone off, and not before it fixes a name', async () => {
    const path = `/admin/users/${rep.id}`;
    openAs(systemAdmin, '/staff/accounts', { 'GET /admin/users': { data: accounts }, [`PATCH ${path}`]: {} });
    await screen.findByRole('button', { name: 'Manage Rosa Rep' });
    const panel = panelOf('Rosa Rep');
    fireEvent.click(panel.getByLabelText('Can sign in'));
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('dialog')).textContent).toContain('Rosa Rep cannot sign in until it is turned on again.');
    await answer('Cancel');
    expect(sent('PATCH', path)).toHaveLength(0);

    fireEvent.click(panel.getByLabelText('Can sign in'));
    fireEvent.change(panel.getByLabelText('Full name'), { target: { value: 'Rosa R. Rep' } });
    fireEvent.click(panel.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(sent('PATCH', path)[0]?.body).toEqual({ full_name: 'Rosa R. Rep' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never offers to change one’s own role or access', async () => {
    openAs(systemAdmin, '/staff/accounts', { 'GET /admin/users': { data: accounts } });
    await screen.findByRole('button', { name: 'Manage Sam System' });
    const panel = panelOf('Sam System');
    expect(panel.getByLabelText('Full name')).toBeTruthy();
    expect(panel.queryByLabelText('Role')).toBeNull();
    expect(panel.queryByLabelText('Can sign in')).toBeNull();
    expect(panel.queryByRole('button', { name: 'Set a temporary password' })).toBeNull();
  });

  it('resets a password only after asking', async () => {
    const path = `/admin/users/${rep.id}/reset-password`;
    openAs(systemAdmin, '/staff/accounts', { 'GET /admin/users': { data: accounts }, [`POST ${path}`]: { reset: true } });
    await screen.findByRole('button', { name: 'Manage Rosa Rep' });
    panelOf('Rosa Rep');
    click('Set a temporary password');
    expect(sent('POST', path)).toHaveLength(0);
    click('Set it');
    expect(await screen.findByRole('heading', { name: 'Temporary password for Rosa Rep' })).toBeTruthy();
    expect(screen.getByText(sent('POST', path)[0].body.temporary_password)).toBeTruthy();
  });
});

describe('public information', () => {
  const faq = {
    id: 'faq-1',
    question: 'What is a unit?',
    answer: 'A measure of subject load.',
    category: 'general',
    display_order: 1,
    is_published: true,
    is_sample: true,
  };

  it('adds an entry and returns to the list', async () => {
    let rows = [];
    const { router } = openAs(contentAdmin, '/staff/content/questions', {
      'GET /admin/faqs': () => ({ data: rows }),
      'POST /admin/faqs': ({ body }) => {
        rows = [{ ...faq, ...body, is_sample: false }];
        return { status: 201, data: rows[0] };
      },
    });
    expect(await screen.findByRole('heading', { name: 'No common questions yet' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Add a question' }));
    await screen.findByRole('heading', { name: 'New question' });
    click('Save');
    expect(screen.getByText('Question is required.')).toBeTruthy();
    change('Question', 'What is a unit?');
    change('Answer', 'A measure of subject load.');
    click('Save');
    expect(await screen.findByRole('link', { name: 'What is a unit?' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/staff/content/questions');
    expect(screen.getByText(/^Saved\. The public site shows it now/)).toBeTruthy();
    expect(sent('POST', '/admin/faqs')[0].body).toMatchObject({ question: 'What is a unit?', category: 'general', is_published: false });
  });

  it('sends only what changed, and can mark sample content as official', async () => {
    openAs(contentAdmin, '/staff/content/questions/faq-1', {
      'GET /admin/faqs/faq-1': faq,
      'GET /admin/faqs': { data: [faq] },
      'PATCH /admin/faqs/faq-1': faq,
      'POST /admin/sample-data/verify': {},
    });
    await screen.findByRole('heading', { name: 'What is a unit?' });
    click('Mark as official');
    await answer('Mark as official');
    await waitFor(() => expect(sent('POST', '/admin/sample-data/verify')[0]?.body).toEqual({ table: 'faqs', id: 'faq-1' }));
    fireEvent.click(screen.getByLabelText('Show on the public site'));
    click('Save');
    await answer('Save and hide');
    await screen.findByRole('heading', { name: 'Common questions' });
    expect(sent('PATCH', '/admin/faqs/faq-1')[0].body).toEqual({ is_published: false });
  });

  it('explains why a department in use cannot be deleted', async () => {
    const department = { id: 'dep-a', code: 'CSD', name: 'Computer Studies Department', is_active: true, is_sample: false };
    const { router } = openAs(systemAdmin, '/staff/content/departments/dep-a', {
      'GET /admin/departments/dep-a': department,
      'DELETE /admin/departments/dep-a': apiError(409, 'IN_USE', 'This department still has programs.'),
    });
    await screen.findByRole('heading', { name: 'Computer Studies Department' });
    click('Delete');
    click('Delete it');
    expect((await screen.findByRole('alert')).textContent).toBe('This department still has programs.');
    expect(router.state.location.pathname).toBe('/staff/content/departments/dep-a');
  });

  it('says "not found" for an unknown kind of content', async () => {
    openAs(contentAdmin, '/staff/content/constructor');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeTruthy();
  });
});

describe('visitor reports', () => {
  const report = {
    id: 'fb-1',
    target_type: 'subject',
    target_id: 's1',
    target_label: 'IT 101',
    page_url: '/subjects/s1',
    message: 'The units are wrong.',
    email: 'reader@example.com',
    status: 'pending',
    admin_notes: null,
    reviewed_by_name: null,
    created_at: '2026-12-10T02:00:00Z',
  };
  const page = (rows) => ({ data: rows, meta: { page: 1, total: rows.length, total_pages: 1 } });

  it('saves a status and says where the report went', async () => {
    let status = 'pending';
    openAs(contentAdmin, '/staff/reports', {
      'GET /admin/feedback': ({ query }) => page(query.status === status ? [report] : []),
      'PATCH /admin/feedback/fb-1': ({ body }) => {
        status = body.status;
        return { data: { ...report, ...body } };
      },
    });
    expect(await screen.findByText('The units are wrong.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open the page it is about/ }).getAttribute('href')).toBe('/subjects/s1');
    change('Status', 'resolved');
    change('Staff notes', ' Fixed today. ');
    click('Save');
    await answer('Change it');
    expect(await screen.findByText('Saved. The report is now under “Corrected”.')).toBeTruthy();
    expect(sent('PATCH', '/admin/feedback/fb-1')[0].body).toEqual({ status: 'resolved', admin_notes: 'Fixed today.' });
    expect(screen.queryByText('The units are wrong.')).toBeNull();
  });

  it('never links to an address outside the site', async () => {
    const addresses = ['https://evil.example/', '//evil.example', 'javascript:alert(1)', null];
    const rows = addresses.map((address, index) => ({ ...report, id: `fb-${index}`, page_url: address }));
    openAs(contentAdmin, '/staff/reports', { 'GET /admin/feedback': page(rows) });
    expect(await screen.findAllByText('The units are wrong.')).toHaveLength(4);
    expect(screen.queryByRole('link', { name: /Open the page it is about/ })).toBeNull();
  });
});

describe('documents', () => {
  const doc = {
    id: 'doc-1',
    title: 'BSIT Curriculum',
    document_type: 'curriculum',
    original_filename: 'bsit.pdf',
    file_size: 1024,
    created_at: '2026-12-01T02:00:00Z',
    uploaded_by_name: 'Rosa Rep',
    verification_status: 'pending',
    is_public: false,
    program_id: 'prog-1',
    program: { program_code: 'BSIT' },
    department: rep.department,
    review_notes: null,
  };
  const choose = (file) => fireEvent.change(screen.getByLabelText('File'), { target: { files: [file] } });

  it('uploads a file with its details', async () => {
    openAs(rep, '/staff/documents', { 'GET /admin/documents': { data: [] }, 'POST /admin/documents': { status: 201, data: doc } });
    await screen.findByRole('heading', { name: 'No documents yet' });
    click('Upload a document');
    click('Upload');
    expect(screen.getByText('Choose a file.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('File'));

    choose(new File(['%PDF-1.4'], 'bsit.pdf', { type: 'application/pdf' }));
    change('Title', 'BSIT Curriculum');
    click('Upload');
    expect(await screen.findByText('Uploaded. A content administrator verifies it before visitors can open it.')).toBeTruthy();
    const [{ body }] = sent('POST', '/admin/documents');
    expect(body.get('title')).toBe('BSIT Curriculum');
    expect(body.get('document_type')).toBe('curriculum');
    expect(body.has('program_id')).toBe(false);
    expect(body.get('file').name).toBe('bsit.pdf');
  });

  it('refuses files over 10 MB before uploading them', async () => {
    openAs(rep, '/staff/documents', { 'GET /admin/documents': { data: [] } });
    await screen.findByRole('heading', { name: 'No documents yet' });
    click('Upload a document');
    const file = new File(['x'], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(file, 'size', { value: 11 * 1024 * 1024 });
    choose(file);
    change('Title', 'Too big');
    click('Upload');
    expect(screen.getByText(/^The file is larger than 10 MB/)).toBeTruthy();
    expect(sent('POST', '/admin/documents')).toHaveLength(0);
  });

  it('is verified without becoming public unless that is chosen', async () => {
    openAs(contentAdmin, '/staff/documents', { 'GET /admin/documents': { data: [doc] }, 'POST /admin/documents/doc-1/verify': {} });
    await screen.findByRole('button', { name: 'BSIT Curriculum (opens in a new tab)' });
    click('Manage BSIT Curriculum');
    click('Verify');
    await answer('Verify');
    await waitFor(() => expect(sent('POST', '/admin/documents/doc-1/verify')[0]?.body).toEqual({ is_public: false }));
  });

  it('says so after a document is deleted', async () => {
    let rows = [doc];
    openAs(rep, '/staff/documents', {
      'GET /admin/documents': () => ({ data: rows }),
      'DELETE /admin/documents/doc-1': () => {
        rows = [];
        return { data: { deleted: true } };
      },
    });
    await screen.findByRole('button', { name: 'BSIT Curriculum (opens in a new tab)' });
    click('Manage BSIT Curriculum');
    click('Delete');
    click('Delete it');
    expect(await screen.findByText('Document deleted.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'No documents yet' })).toBeTruthy();
  });
});

describe('the interest check', () => {
  const area = (id, name, position) => ({ id, slug: name.toLowerCase(), name, description: null, display_order: position, is_active: true });
  const weight = (optionId, categoryId, value) => ({ option_id: optionId, category_id: categoryId, weight: value });
  const setup = {
    categories: [area('cat-1', 'Technology', 1), area('cat-2', 'Business', 2)],
    questions: [
      {
        id: 'q-1',
        prompt: 'What do you enjoy?',
        help_text: null,
        allow_multiple: true,
        max_choices: 3,
        display_order: 1,
        is_active: true,
        options: [
          { id: 'o-1', label: 'Fixing computers', display_order: 1, weights: [weight('o-1', 'cat-2', 1), weight('o-1', 'cat-1', 5)] },
          { id: 'o-2', label: 'Reading', display_order: 4, weights: [] },
        ],
      },
    ],
    programs: [
      {
        id: 'prog-1',
        program_code: 'BSIT',
        program_name: 'Information Technology',
        status: 'active',
        categories: [{ program_id: 'prog-1', category_id: 'cat-1', weight: 5 }],
      },
    ],
  };

  it('shows what each answer counts toward, and which count toward nothing', async () => {
    openAs(contentAdmin, '/staff/interest-check', { 'GET /admin/assessment': setup });
    expect(await screen.findByText('Technology 5, Business 1')).toBeTruthy();
    expect(screen.getByText('Does not count toward any interest area yet')).toBeTruthy();
  });

  it('clears the answer limit when a question takes one answer only', async () => {
    openAs(contentAdmin, '/staff/interest-check', { 'GET /admin/assessment': setup, 'PATCH /admin/assessment/questions/q-1': {} });
    await screen.findByRole('heading', { name: 'What do you enjoy?' });
    click('Edit question');
    fireEvent.click(screen.getByLabelText('Visitors may choose several answers'));
    click('Save');
    await waitFor(() =>
      expect(sent('PATCH', '/admin/assessment/questions/q-1')[0]?.body).toEqual({ allow_multiple: false, max_choices: null }),
    );
  });

  it('adds an answer with its interest areas, and never twice', async () => {
    let failing = true;
    openAs(contentAdmin, '/staff/interest-check', {
      'GET /admin/assessment': setup,
      'POST /admin/assessment/options': { status: 201, data: { id: 'o-9' } },
      'PATCH /admin/assessment/options/o-9': {},
      'PUT /admin/assessment/options/o-9/weights': () => (failing ? apiError(503, 'UNAVAILABLE', 'Try again later.') : { data: [] }),
    });
    await screen.findByRole('heading', { name: 'What do you enjoy?' });
    click('Add an answer to: What do you enjoy?');
    change('Answer', 'Selling things');
    change('Business', '4');
    click('Save');
    expect((await screen.findByRole('alert')).textContent).toBe('Try again later.');
    expect(sent('POST', '/admin/assessment/options')[0].body).toEqual({ question_id: 'q-1', label: 'Selling things', display_order: 5 });

    failing = false;
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save' }).disabled).toBe(false));
    click('Save');
    await waitFor(() => expect(sent('PUT', '/admin/assessment/options/o-9/weights')).toHaveLength(2));
    expect(sent('PUT', '/admin/assessment/options/o-9/weights')[1].body).toEqual({ weights: [{ category_id: 'cat-2', weight: 4 }] });
    expect(sent('POST', '/admin/assessment/options')).toHaveLength(1);
  });

  it('relates a program to interest areas', async () => {
    const path = '/admin/assessment/programs/prog-1/categories';
    openAs(contentAdmin, '/staff/interest-check?show=programs', { 'GET /admin/assessment': setup, [`PUT ${path}`]: { data: [] } });
    await screen.findByRole('heading', { name: 'BSIT, Information Technology' });
    click('Edit BSIT');
    change('Technology', '0');
    change('Business', '2');
    click('Save');
    await waitFor(() => expect(sent('PUT', path)[0]?.body).toEqual({ categories: [{ category_id: 'cat-2', weight: 2 }] }));
  });
});

describe('administration', () => {
  it('saves only the site settings that changed', async () => {
    const settings = {
      platform_name: 'OMSU-GUIDE',
      campus_name: 'Mamburao Campus',
      university_name: 'OMSU',
      tagline: 'Know Your Course.',
      disclaimer: 'For information only.',
      contact_email: null,
      contact_number: null,
      address: null,
      website_url: null,
      facebook_url: null,
    };
    openAs(systemAdmin, '/staff/settings', { 'GET /admin/settings': settings, 'PATCH /admin/settings': settings });
    await screen.findByLabelText('Tagline');
    change('Tagline', 'Know Your Course. Understand Your Future.');
    click('Save settings');
    await answer('Save settings');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(sent('PATCH', '/admin/settings')[0].body).toEqual({ tagline: 'Know Your Course. Understand Your Future.' });
  });

  it('lists sample content and confirms a record as official', async () => {
    const group = (table, label, items) => ({ table, label, count: items.length, items });
    openAs(contentAdmin, '/staff/sample-data', {
      'GET /admin/sample-data': {
        has_sample_data: true,
        tables: [
          group('programs', 'Programs', [{ id: 'prog-1', label: 'BSIT · Information Technology', status: 'active' }]),
          group('faqs', 'Frequently asked questions', [{ id: 'faq-1', label: 'What is a unit?', status: 'published' }]),
          group('external_links', 'Links', []),
        ],
      },
      'POST /admin/sample-data/verify': {},
    });
    const link = (name) => screen.getByRole('link', { name, hidden: true }).getAttribute('href');
    await screen.findByText('Frequently asked questions');
    expect(link('BSIT Information Technology')).toBe('/staff/programs/prog-1');
    expect(link('What is a unit?')).toBe('/staff/content/questions/faq-1');
    expect(document.querySelectorAll('summary')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Mark as official: What is a unit/, hidden: true }));
    await answer('Mark as official');
    await waitFor(() => expect(sent('POST', '/admin/sample-data/verify')[0]?.body).toEqual({ table: 'faqs', id: 'faq-1' }));
  });

  it('reads the audit log in plain words, with the values on request', async () => {
    const entry = (id, values) => ({
      id,
      user_name: 'Carla Admin',
      entity_type: 'programs',
      entity_id: 'prog-1',
      label: 'BSIT',
      changed_fields: [],
      created_at: '2026-12-10T02:00:00Z',
      ...values,
    });
    openAs(contentAdmin, '/staff/audit-log', {
      'GET /admin/audit-logs': {
        data: [entry('a1', { action: 'update', changed_fields: ['overview', 'duration_years'] }), entry('a2', { action: 'status:active' })],
        meta: { page: 1, total: 2, total_pages: 1 },
      },
      'GET /admin/audit-logs/a1': entry('a1', {
        action: 'update',
        old_values: { overview: 'Old', duration_years: null, updated_by: 'x' },
        new_values: { overview: 'New', duration_years: 4, updated_by: 'y' },
      }),
    });
    expect(await screen.findByText('Edited program', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText('Program set to “Published”', { selector: 'p' })).toBeTruthy();
    expect(screen.getByText('overview, duration years')).toBeTruthy();
    click('Details Edited program');
    const table = await screen.findByRole('table', { name: 'Recorded values' });
    const rows = within(table)
      .getAllByRole('row')
      .map((row) => within(row).queryAllByRole('cell').map((cell) => cell.textContent));
    expect(rows).toEqual([[], ['Overview', 'Old', 'New'], ['Duration years', '—', '4']]);
  });

  it('filters the audit log by day in local time', async () => {
    openAs(contentAdmin, '/staff/audit-log?from=2026-12-01&to=2026-12-01', {
      'GET /admin/audit-logs': { data: [], meta: { page: 1, total: 0, total_pages: 0 } },
    });
    await screen.findByRole('heading', { name: 'No entries match' });
    const [{ query }] = sent('GET', '/admin/audit-logs');
    expect(query.from).toBe(new Date(2026, 11, 1).toISOString());
    expect(query.to).toBe(new Date(2026, 11, 1, 23, 59, 59, 999).toISOString());
  });

  it('lets people change their own name', async () => {
    openAs(rep, '/staff/account', { 'PATCH /admin/me': rep });
    await screen.findByRole('heading', { name: 'Your account' });
    expect(screen.getByText('Department representative, Computer Studies Department')).toBeTruthy();
    change('Full name', 'Rosa Maria Rep');
    click('Save name');
    expect(await screen.findByText('Saved.')).toBeTruthy();
    expect(sent('PATCH', '/admin/me')[0].body).toEqual({ full_name: 'Rosa Maria Rep' });
  });
});
