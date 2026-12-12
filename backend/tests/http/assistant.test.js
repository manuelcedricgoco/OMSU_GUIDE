import pino from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { AiError, EMBEDDING_SIZE } from '../../src/services/gemini.js';
import { buildTestApp, staffProfile } from '../helpers/fakeSupabase.js';
import { makePdf } from '../helpers/pdf.js';

const DOCUMENT = { id: '55555555-5555-4555-8555-555555555555', title: 'Student handbook', program_id: null, file_path: 'a/b.pdf', mime_type: 'application/pdf' };
const FAQ = { id: 'f1', question: 'When is enrollment?', answer: 'Ask the registrar about enrollment.' };

/** AI that answers with `written`, or fails with it when it is an error. */
function fakeAi(written = { answer: 'In **June**.', found: true, sources: [1] }) {
  return {
    ready: true,
    generate: vi.fn(async () => {
      if (written instanceof Error) throw written;
      return written;
    }),
    embed: vi.fn(async (texts) => texts.map(() => Array(EMBEDDING_SIZE).fill(0.5))),
  };
}

function build({ ai, enabled = true, documents = [], saved = [], texts = [], ...options } = {}) {
  const test = buildTestApp({ ai, ...options });
  test.publicDb.on('site_settings', () => ({ data: [{ assistant_enabled: enabled, university_name: 'Test University' }] }));
  test.publicDb.on('faqs', () => ({ data: [FAQ] }));
  test.publicDb.on('academic_documents', () => ({ data: documents }));
  test.publicDb.onRpc('site_has_sample_data', () => ({ data: false }));
  test.serviceDb.on('knowledge_chunks', (query) => ({ data: query.op === 'select' ? saved : null }));
  test.serviceDb.on('document_texts', (query) => ({ data: query.op === 'select' ? texts : null }));
  test.serviceDb.onRpc('match_knowledge', () => ({ data: [{ source_key: 'faq:f1', score: 1 }] }));
  const ask = (body) => request(test.app).post('/api/v1/assistant/ask').send(body);
  return { ...test, ask };
}

const question = 'When can I enroll?';

describe('asking without AI', () => {
  it('answers with what the site says about it', async () => {
    const { ask } = build();
    const res = await ask({ question });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.data).toEqual({
      mode: 'search',
      found: true,
      answer: null,
      sources: [],
      results: [{ title: FAQ.question, url: '/info#faq-f1', is_sample: false, text: FAQ.answer }],
      busy: false,
    });
  });

  it('says when the site has nothing about it', async () => {
    const { ask, serviceDb } = build();
    serviceDb.onRpc('match_knowledge', () => ({ data: [] }));
    expect((await ask({ question: 'Who won the game?' })).body.data).toMatchObject({ mode: 'search', found: false, results: [] });
  });

  it.each([
    ['the visitor did not agree to it', { enabled: true }, {}],
    ['the administrator turned it off', { enabled: false }, { ai: true }],
  ])('sends nothing to Google when %s', async (_, options, body) => {
    const ai = fakeAi();
    const { ask } = build({ ai, ...options });
    expect((await ask({ question, ...body })).body.data.mode).toBe('search');
    expect(ai.generate).not.toHaveBeenCalled();
    const embedded = ai.embed.mock.calls.flat(2).join(' ');
    expect(embedded).not.toContain(question);
  });

  it('checks the question', async () => {
    const { ask } = build();
    expect((await ask({})).status).toBe(400);
    expect((await ask({ question: ' a ' })).status).toBe(400);
    expect((await ask({ question: 'a'.repeat(501) })).status).toBe(400);
    expect((await ask({ question, history: Array(4).fill({ question: 'a', answer: 'b' }) })).status).toBe(400);
  });

  it('is unavailable until the server has its secret key', async () => {
    const { ask } = build({ env: { SUPABASE_SECRET_KEY: '' } });
    expect((await ask({ question })).status).toBe(503);
  });

  it('keeps questions out of the server log', async () => {
    const written = [];
    const logger = pino({ level: 'info' }, { write: (line) => written.push(line) });
    const { ask } = build({ logger, ai: fakeAi(new AiError('Busy.', { busy: true })) });
    await ask({ question: 'My name is Juan and I failed', ai: true });
    expect(written.length).toBeGreaterThan(0);
    expect(written.join()).not.toContain('Juan');
  });

  it('limits how many questions one address can ask', async () => {
    const { ask } = build({ rateLimits: { assistant: 2 } });
    await ask({ question });
    await ask({ question });
    const res = await ask({ question });
    expect(res.status).toBe(429);
    expect(res.body.error.message).toMatch(/too many questions/i);
  });
});

describe('asking with AI', () => {
  it('gives AI the question and what the site says, and returns its answer with the sources', async () => {
    const ai = fakeAi();
    const { ask } = build({ ai });
    const res = await ask({ question, ai: true, program: 'BSIT', language: 'fil', history: [{ question: 'What is BSIT?', answer: 'A program.' }] });
    expect(res.body.data).toMatchObject({
      mode: 'ai',
      found: true,
      answer: 'In **June**.',
      sources: [{ title: FAQ.question, url: '/info#faq-f1', is_sample: false }],
    });
    const { system, parts, models } = ai.generate.mock.calls[0][0];
    expect(models.length).toBeGreaterThan(0);
    expect(system).toMatch(/Use only the numbered sources/);
    expect(system).toMatch(/answer in Tagalog/);
    expect(parts[0].text).toContain(`Question: ${question}`);
    expect(parts[0].text).toContain(`[1] ${FAQ.question}\n${FAQ.answer}`);
    expect(parts[0].text).toContain('Earlier question: What is BSIT?');
    expect(parts[0].text).toContain('BSIT');
  });

  it('searches by meaning too', async () => {
    const { ask, serviceDb } = build({ ai: fakeAi() });
    await ask({ question, ai: true });
    const { params } = serviceDb.rpcCalls.find(({ name }) => name === 'match_knowledge');
    expect(params.p_words).toContain('enroll');
    expect(JSON.parse(params.p_embedding)).toHaveLength(EMBEDDING_SIZE);
  });

  it('drops sources that AI made up', async () => {
    const { ask } = build({ ai: fakeAi({ answer: 'Yes.', found: true, sources: [99, 1, 1, 'x', -1] }) });
    expect((await ask({ question, ai: true })).body.data.sources).toEqual([expect.objectContaining({ title: FAQ.question })]);
  });

  it('does not ask AI the same thing twice', async () => {
    const ai = fakeAi();
    const { ask } = build({ ai });
    await ask({ question, ai: true });
    const res = await ask({ question: question.toUpperCase(), ai: true });
    expect(res.body.data.answer).toBe('In **June**.');
    expect(ai.generate).toHaveBeenCalledTimes(1);
    await ask({ question, ai: true, program: 'BSIT' });
    expect(ai.generate).toHaveBeenCalledTimes(2);
  });

  it('shows search results while AI is busy, and gives it a rest', async () => {
    const ai = fakeAi(new AiError('Over the limit.', { busy: true }));
    const { ask } = build({ ai });
    expect((await ask({ question, ai: true })).body.data).toMatchObject({ mode: 'search', busy: true, found: true });
    expect((await ask({ question, ai: true })).body.data).toMatchObject({ mode: 'search', busy: true });
    expect(ai.generate).toHaveBeenCalledTimes(1);
  });

  it('still answers when only the search by meaning fails', async () => {
    const ai = fakeAi();
    ai.embed = vi.fn(async () => {
      throw new AiError('Over the limit.', { busy: true });
    });
    const { ask } = build({ ai });
    expect((await ask({ question, ai: true })).body.data.mode).toBe('ai');
  });
});

describe('what the assistant knows', () => {
  const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

  it('saves only what changed, and removes what is gone', async () => {
    const { ask, serviceDb } = build();
    await ask({ question });
    const first = serviceDb.queries('knowledge_chunks', 'upsert').flatMap((query) => query.values);
    expect(first.map((row) => row.source_key)).toContain('faq:f1');
    expect(first.every((row) => row.embedding === null)).toBe(true);

    const again = build({ saved: [...first.map(({ source_key, content_hash }) => ({ source_key, content_hash })), { source_key: 'faq:old', content_hash: 'x' }] });
    await again.ask({ question });
    expect(again.serviceDb.queries('knowledge_chunks', 'upsert')).toHaveLength(0);
    expect(again.serviceDb.queries('knowledge_chunks', 'delete')[0].filters).toEqual([['in', 'source_key', ['faq:old']]]);
  });

  it('reads the site again only after staff changed something', async () => {
    const staff = staffProfile({ role: 'system_admin' });
    const { app, ask, publicDb, serviceDb } = build({ staff: { token: staff } });
    const reads = () => publicDb.queries('faqs').length;
    await ask({ question });
    await ask({ question });
    expect(reads()).toBe(1);

    serviceDb.on('site_settings', () => ({ data: [{ id: 1 }] }));
    await request(app).patch('/api/v1/admin/settings').set('Authorization', 'Bearer token').send({ tagline: 'A new one' }).expect(200);
    await ask({ question });
    expect(reads()).toBe(2);
  });

  it('works out the meaning of each piece, with AI on', async () => {
    const ai = fakeAi();
    const { ask, serviceDb } = build({ ai, saved: [{ source_key: 'faq:f1', content_hash: 'old' }] });
    await ask({ question });
    await settled();
    const row = serviceDb.queries('knowledge_chunks', 'upsert').flatMap((query) => query.values).find((item) => item.embedding);
    expect(row).toMatchObject({ source_key: 'faq:f1', content: FAQ.answer, embedding_model: 'gemini-embedding-2' });
    expect(JSON.parse(row.embedding)).toHaveLength(EMBEDDING_SIZE);
  });

  it('does not use AI for any of it while AI is off', async () => {
    const ai = fakeAi();
    const { ask, serviceDb } = build({ ai, enabled: false, documents: [DOCUMENT], saved: [{ source_key: 'faq:f1', content_hash: 'old' }] });
    await ask({ question });
    await settled();
    expect(ai.embed).not.toHaveBeenCalled();
    expect(ai.generate).not.toHaveBeenCalled();
    expect(serviceDb.storageCalls).toHaveLength(0);
  });

  it('takes the text out of a typed PDF without AI', async () => {
    const ai = fakeAi();
    const { ask, serviceDb } = build({ ai, documents: [DOCUMENT] });
    const rule = 'Students must wear their identification cards inside the campus at all times.';
    serviceDb.onAuth('storage.download', () => ({ data: new Blob([makePdf([rule, rule, rule, rule])]), error: null }));
    await ask({ question });
    await settled();
    const [{ values }] = serviceDb.queries('document_texts', 'upsert');
    expect(values).toMatchObject({ document_id: DOCUMENT.id, method: 'text' });
    expect(values.content).toContain(rule);
    expect(ai.generate).not.toHaveBeenCalled();
  });

  it('has AI read a scanned PDF', async () => {
    const ai = fakeAi({ text: 'What the scan says.' });
    const { ask, serviceDb } = build({ ai, documents: [DOCUMENT] });
    serviceDb.onAuth('storage.download', () => ({ data: new Blob([makePdf([''])]), error: null }));
    await ask({ question });
    await settled();
    expect(ai.generate.mock.calls[0][0].parts[0].inlineData.mimeType).toBe('application/pdf');
    expect(serviceDb.queries('document_texts', 'upsert')[0].values).toMatchObject({ method: 'ai', content: 'What the scan says.' });
  });

  it('knows what documents say once they have been read', async () => {
    const { ask, serviceDb } = build({ documents: [DOCUMENT], texts: [{ document_id: DOCUMENT.id, content: 'No slippers in class.' }] });
    serviceDb.onRpc('match_knowledge', () => ({ data: [{ source_key: `document:${DOCUMENT.id}:1`, score: 1 }] }));
    expect((await ask({ question: 'Can I wear slippers?' })).body.data.results).toEqual([
      { title: 'Student handbook', url: null, is_sample: false, text: 'No slippers in class.' },
    ]);
  });
});

describe('GET /site', () => {
  const answers = async (options) => {
    const { app } = build(options);
    const { data } = (await request(app).get('/api/v1/site')).body;
    expect(data).not.toHaveProperty('assistant_enabled');
    return data.ai_answers;
  };

  it('offers AI answers only when they are turned on and set up', async () => {
    expect(await answers({ ai: fakeAi() })).toBe(true);
    expect(await answers({ ai: fakeAi(), enabled: false })).toBe(false);
    expect(await answers({})).toBe(false);
    expect(await answers({ ai: fakeAi(), env: { SUPABASE_SECRET_KEY: '' } })).toBe(false);
  });
});
