import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, apiError, auth, basics, contentAdmin, fakeSupabase, open, openAs, rep, resetStaff, sent, stubApi, systemAdmin } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

afterEach(() => {
  cleanup();
  resetStaff();
  vi.unstubAllGlobals();
});

function signIn(email, password) {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('signing in', () => {
  it('asks for a sign-in first, then opens the page that was asked for', async () => {
    auth.accounts['carla@example.edu'] = { password: 'right-password-1', token: 'token-carla' };
    stubApi(basics(contentAdmin));
    const { router } = open('/staff/programs?status=active');
    expect(await screen.findByRole('heading', { name: 'Staff sign-in' })).toBeTruthy();

    signIn('carla@example.edu', 'wrong');
    expect((await screen.findByRole('alert')).textContent).toBe('That email and password do not match a staff account.');
    expect(sent('GET', '/admin/me')).toHaveLength(0);

    signIn('carla@example.edu', 'right-password-1');
    expect(await screen.findByRole('heading', { name: 'Programs' })).toBeTruthy();
    expect(`${router.state.location.pathname}${router.state.location.search}`).toBe('/staff/programs?status=active');
    expect(sent('GET', '/admin/me')[0].token).toBe('token-carla');
  });

  it('never returns to an address outside the portal', async () => {
    auth.accounts['carla@example.edu'] = { password: 'right-password-1', token: 'token-carla' };
    stubApi(basics(contentAdmin));
    const { router } = open('/staff/sign-in?next=//evil.example/staff/');
    await screen.findByRole('heading', { name: 'Staff sign-in' });
    signIn('carla@example.edu', 'right-password-1');
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/staff');
  });

  it('needs both fields before it contacts the sign-in service', async () => {
    stubApi({});
    open('/staff/sign-in');
    await screen.findByRole('heading', { name: 'Staff sign-in' });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enter your email address and password.');
    expect(auth.signIns).toHaveLength(0);
  });

  it('goes back to the sign-in page when the session has ended', async () => {
    openAs(contentAdmin, '/staff', { 'GET /admin/me': apiError(401, 'UNAUTHENTICATED', 'Your session has ended. Please sign in again.') });
    expect(await screen.findByRole('heading', { name: 'Staff sign-in' })).toBeTruthy();
    expect(auth.signOuts).toBe(1);
  });

  it('signs out from the menu', async () => {
    openAs(contentAdmin, '/staff');
    await screen.findByRole('heading', { name: 'Overview' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    await answer('Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(auth.signOuts).toBe(0);

    fireEvent.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
    await answer('Sign out');
    expect(await screen.findByRole('heading', { name: 'Staff sign-in' })).toBeTruthy();
  });

  it('explains an account that is not active', async () => {
    openAs(rep, '/staff', { 'GET /admin/me': apiError(403, 'ACCOUNT_INACTIVE', 'This account does not have staff access. Ask the system administrator to activate it.') });
    expect(await screen.findByRole('heading', { name: 'This account has no staff access' })).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Staff' })).toBeNull();
  });

  it('keeps an open page when refreshing the account fails for a moment', async () => {
    let down = false;
    const { queryClient } = openAs(contentAdmin, '/staff/subjects/new', {
      'GET /admin/me': () => (down ? apiError(503, 'UNAVAILABLE', 'Try again later.') : contentAdmin),
    });
    const title = await screen.findByLabelText('Subject title');
    fireEvent.change(title, { target: { value: 'Half-typed title' } });
    down = true;
    await queryClient.invalidateQueries({ queryKey: ['staff', '/me'] });
    await waitFor(() => expect(sent('GET', '/admin/me')).toHaveLength(2));
    expect(screen.getByLabelText('Subject title').value).toBe('Half-typed title');
  });
});

describe('a forgotten password', () => {
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

  it('is replaced through a link in an email', async () => {
    stubApi({ 'POST /password/forgot': { status: 202, data: { received: true } } });
    open('/staff/sign-in');
    fireEvent.click(await screen.findByRole('link', { name: 'Forgot your password?' }));
    await screen.findByRole('heading', { name: 'Forgot your password?' });
    press('Send the link');
    expect(screen.getByText('Enter your email address.')).toBeTruthy();
    expect(sent('POST', '/password/forgot')).toHaveLength(0);

    type('Email', ' rosa@example.edu ');
    press('Send the link');
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy();
    expect(screen.getByText(/^If rosa@example\.edu belongs to a staff account/)).toBeTruthy();
    expect(sent('POST', '/password/forgot')[0].body).toEqual({ email: 'rosa@example.edu', language: 'en' });
  });

  it('can be asked for even when emails are not set up, and says what to do instead', async () => {
    const message = 'Password emails are not set up yet. Ask the system administrator to set a temporary password for you.';
    stubApi({ 'POST /password/forgot': apiError(503, 'SERVICE_UNAVAILABLE', message) });
    open('/staff/forgot-password');
    await screen.findByRole('heading', { name: 'Forgot your password?' });
    type('Email', 'rosa@example.edu');
    press('Send the link');
    expect((await screen.findByRole('alert')).textContent).toBe(message);
  });

  it('is chosen on the page the link opens, which forgets the link right away', async () => {
    let first = true;
    stubApi({
      'POST /password/reset': () => {
        if (!first) return { changed: true };
        first = false;
        return apiError(503, 'SERVICE_UNAVAILABLE', 'The link could not be checked right now. Please try again in a moment.');
      },
    });
    const { router } = open('/staff/reset-password#token=one-time-token-for-tests-00');
    await screen.findByRole('heading', { name: 'Choose a new password' });
    await waitFor(() => expect(router.state.location.hash).toBe(''));
    type('New password', 'MyOwnPassword2026');
    type('New password again', 'MyOwnPassword2026');
    press('Save password');
    expect((await screen.findByRole('alert')).textContent).toMatch(/^The link could not be checked/);
    press('Save password');
    expect(await screen.findByRole('heading', { name: 'Password changed' })).toBeTruthy();
    expect(sent('POST', '/password/reset')[1].body).toEqual({ token: 'one-time-token-for-tests-00', password: 'MyOwnPassword2026' });
    fireEvent.click(screen.getByRole('link', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Staff sign-in' })).toBeTruthy();
  });

  it('offers a new link when this one expired or was cut off', async () => {
    stubApi({ 'POST /password/reset': apiError(410, 'LINK_EXPIRED', 'This link has expired or was already used. Ask for a new one.') });
    const { router } = open('/staff/reset-password#token=one-time-token-for-tests-00');
    await screen.findByRole('heading', { name: 'Choose a new password' });
    type('New password', 'MyOwnPassword2026');
    type('New password again', 'MyOwnPassword2026');
    press('Save password');
    expect(await screen.findByRole('link', { name: 'Ask for a new link' })).toBeTruthy();

    await act(() => router.navigate('/staff/sign-in'));
    await act(() => router.navigate('/staff/reset-password'));
    expect(await screen.findByRole('heading', { name: 'This link is not complete' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ask for a new link' }).getAttribute('href')).toBe('/staff/forgot-password');
  });
});

describe('a temporary password', () => {
  it('is replaced before anything else, and the person stays signed in', async () => {
    let temporary = true;
    auth.accounts[rep.email] = { password: 'MyOwnPassword2026', token: 'token-after-change' };
    const { router } = openAs(rep, '/staff/programs', {
      'GET /admin/me': () => ({ ...rep, must_change_password: temporary }),
      'POST /admin/me/password': () => {
        temporary = false;
        return { changed: true };
      },
    });
    expect(await screen.findByRole('heading', { name: 'Choose a new password' })).toBeTruthy();

    const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save password and continue' }));
    const type = (first, second) => {
      fireEvent.change(screen.getByLabelText('New password'), { target: { value: first } });
      fireEvent.change(screen.getByLabelText('New password again'), { target: { value: second } });
    };
    type('short1', 'short1');
    save();
    expect(screen.getByText('Use at least 10 characters.')).toBeTruthy();
    type('onlyletterslong', 'onlyletterslong');
    save();
    expect(screen.getByText('Include at least one number.')).toBeTruthy();
    type('MyOwnPassword2026', 'MyOwnPassword2025');
    save();
    expect(screen.getByText('The two passwords are different.')).toBeTruthy();
    expect(sent('POST', '/admin/me/password')).toHaveLength(0);

    type('MyOwnPassword2026', 'MyOwnPassword2026');
    save();
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/staff');
    expect(sent('POST', '/admin/me/password')[0].body).toEqual({ password: 'MyOwnPassword2026' });
    // Changing the password ended the old session, so a new one was started with it.
    expect(auth.signIns).toEqual([{ email: rep.email, password: 'MyOwnPassword2026' }]);
    expect(sent('GET', '/admin/me').at(-1).token).toBe('token-after-change');
  });
});

describe('what each role can open', () => {
  const menu = async () => {
    const nav = await screen.findByRole('navigation', { name: 'Staff' });
    return within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent.trim());
  };

  it('department representatives: academic content only', async () => {
    openAs(rep, '/staff');
    expect(await menu()).toEqual(['Overview', 'Staff guide', 'Programs', 'Curricula', 'Subjects', 'Careers', 'Documents', 'Submissions', 'Your account', 'View site (opens in a new tab)']);
  });

  it('content administrators: academic content, public information and the audit log, but no accounts', async () => {
    openAs(contentAdmin, '/staff', {}, { pending_submissions: 2 });
    const labels = await menu();
    await waitFor(async () => expect(await menu()).toContain('Submissions 2 waiting'));
    expect(labels).toContain('Announcements');
    expect(labels).toContain('Audit log');
    expect(labels).not.toContain('Staff accounts');
    expect(labels).not.toContain('Site settings');
  });

  it('system administrators: accounts and settings, but no academic content', async () => {
    openAs(systemAdmin, '/staff');
    const labels = await menu();
    expect(labels).toContain('Staff accounts');
    expect(labels).toContain('Site settings');
    for (const hidden of ['Programs', 'Curricula', 'Submissions', 'Announcements', 'Sample content']) expect(labels).not.toContain(hidden);
  });

  it('explains a page of another role instead of loading it', async () => {
    openAs(rep, '/staff/accounts');
    expect(await screen.findByRole('heading', { name: 'Your account cannot open this page' })).toBeTruthy();
    expect(sent('GET', '/admin/users')).toHaveLength(0);
  });

  it('closes the phone menu whenever the page changes', async () => {
    const { router } = openAs(rep, '/staff');
    const button = await screen.findByRole('button', { name: 'Open menu' });
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await act(() => router.navigate('/staff/account'));
    await screen.findByRole('heading', { name: 'Your account' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('on a phone, opens the menu as a sidebar and gives focus back when it closes', async () => {
    vi.stubGlobal('matchMedia', (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    openAs(rep, '/staff');
    const button = await screen.findByRole('button', { name: 'Open menu' });
    const menu = document.getElementById('staff-menu');
    expect(menu.hasAttribute('inert')).toBe(true);
    expect(menu.getAttribute('aria-hidden')).toBe('true');

    fireEvent.click(button);
    expect(menu.hasAttribute('inert')).toBe(false);
    expect(menu.className).toContain('rounded-l-2xl');
    expect(document.body.style.overflow).toBe('hidden');
    const close = within(menu).getByRole('button', { name: 'Close menu' });
    expect(document.activeElement).toBe(close);

    fireEvent.click(close);
    expect(menu.hasAttribute('inert')).toBe(true);
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(button);
  });

  it('shows what needs attention', async () => {
    openAs(contentAdmin, '/staff', {}, { pending_submissions: 1, pending_feedback: 3 });
    expect(await screen.findByRole('link', { name: '1 submission to review or publish' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '3 new reports from visitors' })).toBeTruthy();
  });
});
