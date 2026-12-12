import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLanguage } from '../src/lib/i18n.js';
import { contentAdmin, fakeSupabase, openAs, rep, resetStaff, systemAdmin } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  resetStaff();
  await act(() => setLanguage('en'));
  localStorage.clear();
});

describe('staff guide', () => {
  it.each([
    ['a department representative', rep],
    ['a content administrator', contentAdmin],
    ['a system administrator', systemAdmin],
  ])('opens from the menu for %s, with a part for every role', async (_, person) => {
    openAs(person, '/staff');
    fireEvent.click(await screen.findByRole('link', { name: 'Staff guide' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Staff guide' })).toBeTruthy();
    for (const part of ['Getting started', 'Department representative', 'Content administrator', 'System administrator', 'Privacy rules']) {
      expect(screen.getByRole('heading', { level: 2, name: part })).toBeTruthy();
    }
    // Links inside the guide go to the portal's pages and to its own parts.
    expect(screen.getAllByRole('link', { name: 'Submissions' })[0].getAttribute('href')).toBe('/staff/reviews');
    expect(screen.getByRole('link', { name: 'Privacy rules' }).getAttribute('href')).toBe('#privacy-rules');
  });

  it('is in Tagalog when the portal is in Tagalog', async () => {
    await act(() => setLanguage('fil'));
    openAs(rep, '/staff/guide');

    expect(await screen.findByRole('heading', { level: 1, name: 'Gabay para sa staff' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Pagsisimula' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Mga patakaran sa privacy' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Getting started' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Gabay para sa staff' })).toBeTruthy();
  });

  it('follows a language change while it is open', async () => {
    openAs(contentAdmin, '/staff/guide');
    await screen.findByRole('heading', { level: 2, name: 'Getting started' });

    await act(() => setLanguage('fil'));

    expect(await screen.findByRole('heading', { level: 2, name: 'Pagsisimula' })).toBeTruthy();
  });

  it('prints', async () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    openAs(systemAdmin, '/staff/guide');

    fireEvent.click(await screen.findByRole('button', { name: 'Print or save as PDF' }));

    expect(print).toHaveBeenCalledTimes(1);
  });
});
