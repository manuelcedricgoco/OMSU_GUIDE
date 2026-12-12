import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { SiteHeader } from '../src/components/SiteHeader.jsx';

function openHeader() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <SiteHeader site={{ campus_name: 'Mamburao Campus' }} /> },
      { path: '/programs', element: <SiteHeader site={{ campus_name: 'Mamburao Campus' }} /> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(cleanup);

const menu = () => document.getElementById('mobile-menu');
const isOpen = () => !menu().hasAttribute('inert') && !menu().className.includes('invisible');

describe('the phone menu', () => {
  it('stays out of reach while closed', () => {
    openHeader();
    expect(isOpen()).toBe(false);
    expect(menu().getAttribute('aria-hidden')).toBe('true');
    expect(menu().className).toContain('translate-x-full');
  });

  it('opens as a sidebar, keeps the page still, and gives focus back when closed', () => {
    openHeader();
    const button = screen.getByRole('button', { name: 'Open menu' });
    fireEvent.click(button);

    expect(isOpen()).toBe(true);
    expect(menu().className).toContain('right-0');
    expect(menu().className).toContain('rounded-l-2xl');
    expect(menu().className).toContain('transition-');
    expect(within(menu()).getByRole('link', { name: 'Ask a question' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
    const close = within(menu()).getByRole('button', { name: 'Close menu' });
    expect(document.activeElement).toBe(close);

    fireEvent.click(close);
    expect(isOpen()).toBe(false);
    expect(menu().getAttribute('aria-hidden')).toBe('true');
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(button);
  });

  it('closes with Escape, with a tap beside it, and when a page is chosen', async () => {
    const router = openHeader();
    const button = screen.getByRole('button', { name: 'Open menu' });

    fireEvent.click(button);
    fireEvent.keyDown(menu(), { key: 'Escape' });
    expect(isOpen()).toBe(false);

    fireEvent.click(button);
    fireEvent.click(document.querySelector('[aria-hidden="true"].fixed.inset-0'));
    expect(isOpen()).toBe(false);

    fireEvent.click(button);
    await act(async () => {
      fireEvent.click(within(menu()).getByRole('link', { name: 'Programs' }));
    });
    expect(router.state.location.pathname).toBe('/programs');
    expect(isOpen()).toBe(false);
  });
});
