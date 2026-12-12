import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, fakeSupabase, open, resetStaff, sent, stubApi } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

afterEach(() => {
  cleanup();
  resetStaff();
});

const click = (name) => fireEvent.click(screen.getByRole('button', { name }));
const site = { 'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: false } };

describe('reporting a mistake', () => {
  const report = 'The units of IT 101 are wrong.';
  const start = async () => {
    stubApi({ ...site, 'POST /feedback': { status: 201, data: { received: true } } });
    const view = open('/feedback');
    fireEvent.change(await screen.findByLabelText('What should be corrected?'), { target: { value: report } });
    return view;
  };

  it('is sent only after asking', async () => {
    await start();
    click('Send report');
    await answer('Cancel');
    expect(sent('POST', '/feedback')).toHaveLength(0);
    expect(screen.getByLabelText('What should be corrected?').value).toBe(report);

    click('Send report');
    await answer('Send report');
    expect(await screen.findByRole('heading', { name: 'Report sent' })).toBeTruthy();
    expect(sent('POST', '/feedback')[0].body.message).toBe(report);
  });

  it('says whether staff can reply', async () => {
    await start();
    click('Send report');
    expect((await screen.findByRole('dialog')).textContent).toContain('they cannot reply to you');
    await answer('Cancel');
    fireEvent.change(screen.getByLabelText('Your email (optional)'), { target: { value: 'reader@example.com' } });
    click('Send report');
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('can reply to reader@example.com'));
  });

  it('asks before leaving a report that was not sent', async () => {
    const { router } = await start();
    fireEvent.click(screen.getAllByRole('link', { name: 'Programs' })[0]);
    await screen.findByRole('dialog', { name: 'Leave without sending?' });
    // Escape means no.
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/feedback');
  });
});

describe('the interest check', () => {
  const question = (id, prompt) => ({
    id,
    prompt,
    help_text: null,
    allow_multiple: false,
    max_choices: null,
    options: [
      { id: `${id}-a`, label: `${prompt} A` },
      { id: `${id}-b`, label: `${prompt} B` },
    ],
  });
  const results = { matches: [], interests: [] };

  it('asks before answers are lost', async () => {
    stubApi({
      ...site,
      'GET /assessment': { questions: [question('q1', 'One'), question('q2', 'Two')], note: 'Not an exam.' },
      'POST /assessment/results': results,
    });
    const { router } = open('/interest-check');
    fireEvent.click(await screen.findByRole('button', { name: 'Start the interest check' }));
    fireEvent.click(screen.getByLabelText('One A'));
    fireEvent.click(screen.getAllByRole('link', { name: 'Programs' })[0]);
    await screen.findByRole('dialog', { name: 'Leave the interest check?' });
    await answer('Keep answering');
    expect(router.state.location.pathname).toBe('/interest-check');

    click('Next question');
    click('Skip');
    await screen.findByRole('heading', { name: 'Programs that match your interests' });
    click('Start over');
    await answer('Cancel');
    expect(screen.getByRole('heading', { name: 'Programs that match your interests' })).toBeTruthy();
    click('Start over');
    await answer('Start over');
    expect(await screen.findByRole('button', { name: 'Start the interest check' })).toBeTruthy();
  });
});
