import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseAi, forgetConversation } from '../src/lib/assistant.js';
import { answer, apiError, fakeSupabase, open, openAs, resetStaff, sent, stubApi, systemAdmin } from './helpers/staff.jsx';

vi.mock('../src/staff/supabase.js', () => ({ isSupabaseConfigured: true, supabase: () => fakeSupabase }));

beforeEach(() => {
  forgetConversation();
  chooseAi('');
});
afterEach(() => {
  cleanup();
  resetStaff();
});

const ASK = 'POST /assistant/ask';
const found = {
  mode: 'search',
  found: true,
  answer: null,
  sources: [],
  busy: false,
  results: [
    { title: 'BSIT curriculum at a glance', url: '/programs/BSIT/curriculum', is_sample: true, text: 'It has 146 units.\n- First Year: 43 units' },
    { title: 'Careers after BSIT', url: '/careers?program=BSIT', is_sample: false, text: 'Developer.' },
  ],
};
const written = {
  mode: 'ai',
  found: true,
  answer: 'BSIT has **146 units**:\n- First Year: 43\n- Second Year: 40',
  sources: [{ title: 'BSIT curriculum at a glance', url: '/programs/BSIT/curriculum', is_sample: true }],
  results: [],
};

function openPanel(path, { ai = false, reply = found } = {}) {
  stubApi({ 'GET /site': { platform_name: 'OMSU-GUIDE', has_sample_data: false, ai_answers: ai }, [ASK]: reply });
  const view = open(path);
  return { ...view, reply };
}
const askButton = () => screen.findByRole('button', { name: 'Ask' });
const panel = () => screen.findByRole('dialog', { name: 'Ask a question' });
async function ask(question) {
  fireEvent.change(await screen.findByLabelText('Your question'), { target: { value: question } });
  fireEvent.click(within(screen.getByLabelText('Your question').closest('form')).getByRole('button', { name: 'Ask' }));
}
const asked = () => sent('POST', '/assistant/ask').map((request) => request.body);

describe('asking a question', () => {
  it('works beside any page, and knows which program the visitor reads about', async () => {
    openPanel('/programs/BSIT');
    fireEvent.click(await askButton());
    await panel();
    await ask('  How many units is this? ');
    const result = await screen.findByText('BSIT curriculum at a glance');
    expect(asked()).toEqual([{ question: 'How many units is this?', program: 'BSIT', ai: false, history: [], language: 'en' }]);
    expect(result.textContent).toContain('Sample');
    expect(screen.getByText('It has 146 units.')).toBeTruthy();
    expect(screen.getByText('First Year: 43 units').closest('li')).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Open this page' })[0].getAttribute('href')).toBe('/programs/BSIT/curriculum');
  });

  it('has a page of its own', async () => {
    openPanel('/ask');
    await ask('How many units is BSIT?');
    await screen.findByText('It has 146 units.');
    expect(asked()[0].program).toBeNull();
    // No second Ask button on top of the page.
    expect(screen.getAllByRole('button', { name: 'Ask' })).toHaveLength(1);
  });

  it('closes when the visitor follows an answer, and keeps the answers', async () => {
    const { router } = openPanel('/about');
    fireEvent.click(await askButton());
    await ask('How many units is BSIT?');
    fireEvent.click((await screen.findAllByRole('link', { name: 'Open this page' }))[1]);
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/careers?program=BSIT'));
    // The router moves on before the new page is drawn; a click before that lands on the old page.
    await screen.findByRole('heading', { level: 1, name: 'Careers' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(await askButton());
    expect(within(await panel()).getByText('How many units is BSIT?')).toBeTruthy();
  });

  it('can start from an example', async () => {
    openPanel('/programs/BSIT');
    fireEvent.click(await askButton());
    fireEvent.click(await screen.findByRole('button', { name: 'What jobs can BSIT lead to?' }));
    await screen.findByText('Here is what OMSU-GUIDE says about it.');
    expect(asked()[0].question).toBe('What jobs can BSIT lead to?');
  });

  it('asks for a question first', async () => {
    openPanel('/ask');
    await ask('  ');
    expect(screen.getByText('Type your question first.')).toBeTruthy();
    expect(asked()).toEqual([]);
  });

  it('sends along the questions before, so that they can be followed up', async () => {
    openPanel('/ask');
    for (const question of ['One?', 'Two?', 'Three?', 'Four?', 'Five?']) {
      await ask(question);
      await waitFor(() => expect(screen.queryByText('Looking for the answer…')).toBeNull());
    }
    expect(asked()[4].history.map((turn) => turn.question)).toEqual(['Two?', 'Three?', 'Four?']);
  });

  it('says when OMSU-GUIDE has nothing about it', async () => {
    openPanel('/ask', { reply: { ...found, found: false, results: [] } });
    await ask('Who won the game?');
    expect(await screen.findByText(/has nothing about that yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ask an office of the campus' }).getAttribute('href')).toBe('/directory');
  });

  it('can be tried again after a problem', async () => {
    let working = false;
    openPanel('/ask', { reply: () => (working ? found : apiError(503, 'UNAVAILABLE', 'Questions cannot be answered right now. Please try again later.')) });
    await ask('How many units is BSIT?');
    await screen.findByText(/cannot be answered right now/);
    working = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('It has 146 units.');
    expect(screen.getAllByText('How many units is BSIT?')).toHaveLength(1);
  });

  it('asks before the questions are cleared', async () => {
    openPanel('/ask');
    await ask('How many units is BSIT?');
    await screen.findByText('It has 146 units.');
    fireEvent.click(screen.getByRole('button', { name: 'Clear questions' }));
    await answer('Cancel');
    expect(screen.getByText('It has 146 units.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear questions' }));
    await answer('Clear');
    await waitFor(() => expect(screen.queryByText('It has 146 units.')).toBeNull());
  });
});

describe('answers written by AI', () => {
  const USE_AI = 'I am 18 or older, use AI';
  const ONLY_SEARCH = 'No, only search OMSU-GUIDE';

  it('are never offered while they are off', async () => {
    openPanel('/ask', { ai: false });
    await ask('How many units is BSIT?');
    await screen.findByText('It has 146 units.');
    expect(asked()[0].ai).toBe(false);
    expect(screen.queryByText(/AI answers/)).toBeNull();
  });

  it('start only after the visitor agrees', async () => {
    openPanel('/ask', { ai: true, reply: written });
    await screen.findByText(/Ask about programs/);
    await waitFor(() => expect(sent('GET', '/site')).toHaveLength(1));
    await ask('How many units is BSIT?');
    const question = await screen.findByRole('dialog');
    expect(question.textContent).toContain('sent to Google');
    expect(question.textContent).toContain('18 or older');
    expect(asked()).toEqual([]);

    await answer(USE_AI);
    expect((await screen.findByText('146 units')).tagName).toBe('STRONG');
    expect(asked()[0].ai).toBe(true);
    expect(screen.getByText(/Written by AI/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'BSIT curriculum at a glance' }).getAttribute('href')).toBe('/programs/BSIT/curriculum');

    // Only asked once.
    await ask('And BEEd?');
    await waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1].ai).toBe(true);
  });

  it('stay off when the visitor says no, until they turn them on', async () => {
    openPanel('/ask', { ai: true });
    await screen.findByText(/Ask about programs/);
    await ask('How many units is BSIT?');
    await answer(ONLY_SEARCH);
    await screen.findByText('It has 146 units.');
    expect(asked()[0].ai).toBe(false);
    expect(screen.getByText(/AI answers are off/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await answer(USE_AI);
    await screen.findByText(/AI answers are on/);
    await ask('And BEEd?');
    await waitFor(() => expect(asked()).toHaveLength(2));
    expect(asked()[1].ai).toBe(true);
  });

  it('show nothing AI could use to mislead: no links, pictures or code', async () => {
    const sneaky = 'Pay [here](https://evil.example) <img src=x onerror="alert(1)"> ![x](https://evil.example/x.png)';
    openPanel('/ask', { ai: true, reply: { ...written, answer: sneaky, sources: [] } });
    await screen.findByText(/Ask about programs/);
    await ask('How do I pay?');
    await answer(USE_AI);
    const text = await screen.findByText(/Pay here/);
    expect(text.querySelector('a, img')).toBeNull();
    expect(text.textContent).toContain('<img src=x');
    expect(screen.getByText(/check with the university/)).toBeTruthy();
  });

  it('say so when AI is busy', async () => {
    openPanel('/ask', { ai: true, reply: { ...found, busy: true } });
    await screen.findByText(/Ask about programs/);
    await ask('How many units is BSIT?');
    await answer(USE_AI);
    expect(await screen.findByText(/AI cannot answer right now/)).toBeTruthy();
    expect(screen.getByText('It has 146 units.')).toBeTruthy();
  });

  it('are explained on the privacy page only when they are on', async () => {
    openPanel('/about', { ai: true });
    expect(await screen.findByText(/also sent to Google’s Gemini/)).toBeTruthy();
    cleanup();
    openPanel('/about', { ai: false });
    expect(await screen.findByText(/Questions you ask are used once/)).toBeTruthy();
    expect(screen.queryByText(/Google’s Gemini/)).toBeNull();
  });
});

describe('turning AI answers on', () => {
  const settings = (enabled) => ({ platform_name: 'OMSU-GUIDE', campus_name: 'Campus', university_name: 'University', tagline: 'Tagline', disclaimer: 'Disclaimer', assistant_enabled: enabled });
  const start = (enabled, hasKey = true) =>
    openAs({ ...systemAdmin, features: { ai: hasKey } }, '/staff/settings', {
      'GET /admin/settings': settings(enabled),
      'PATCH /admin/settings': settings(!enabled),
    });

  it('asks first, and says what Google’s rules are', async () => {
    start(false);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    expect((await screen.findByRole('dialog')).textContent).toContain('18 or older');
    await answer('Cancel');
    expect(sent('PATCH', '/admin/settings')).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await answer('Turn on');
    await waitFor(() => expect(sent('PATCH', '/admin/settings')).toHaveLength(1));
    expect(sent('PATCH', '/admin/settings')[0].body).toEqual({ assistant_enabled: true });
  });

  it('can be undone', async () => {
    start(true);
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    await answer('Turn off');
    await waitFor(() => expect(sent('PATCH', '/admin/settings')).toHaveLength(1));
    expect(sent('PATCH', '/admin/settings')[0].body).toEqual({ assistant_enabled: false });
  });

  it('says when the server has no key', async () => {
    start(false, false);
    expect(await screen.findByText(/no key for Gemini yet/)).toBeTruthy();
  });
});
