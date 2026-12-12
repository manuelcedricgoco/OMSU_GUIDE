import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { AiError, EMBEDDING_SIZE, createAi } from '../../src/services/gemini.js';
import { ENV } from '../helpers/fakeSupabase.js';

const config = (env = {}) => loadConfig({ ...ENV, GEMINI_API_KEY: 'a-test-key', ...env });
const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const wrote = (json, extra = {}) =>
  reply(200, { candidates: [{ content: { parts: [{ text: typeof json === 'string' ? json : JSON.stringify(json) }] }, finishReason: 'STOP', ...extra }] });
const refused = (status, name) => reply(status, { error: { status: name, message: 'Not now' } });

const ask = (ai, models = ['first', 'second']) =>
  ai.generate({ models, system: 'Be kind.', parts: [{ text: 'Hello' }], schema: { type: 'object' } });

describe('Gemini settings', () => {
  it('needs a key', () => {
    expect(createAi(loadConfig(ENV)).ready).toBe(false);
    expect(createAi(config()).ready).toBe(true);
  });

  it('can be given models to try in order', () => {
    expect(config({ GEMINI_MODEL: ' one , two ' }).ai.models).toEqual(['one', 'two']);
    expect(config().ai.models.length).toBeGreaterThan(0);
  });
});

describe('asking Gemini', () => {
  it('sends the key in a header, not in the address, and reads the JSON it wrote', async () => {
    const request = vi.fn(async () => wrote({ answer: 'Yes' }));
    expect(await ask(createAi(config(), request))).toEqual({ answer: 'Yes' });

    const [url, { headers, body }] = request.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/first:generateContent');
    expect(url).not.toContain('a-test-key');
    expect(headers['x-goog-api-key']).toBe('a-test-key');
    const sent = JSON.parse(body);
    expect(sent.systemInstruction.parts[0].text).toBe('Be kind.');
    expect(sent.contents).toEqual([{ role: 'user', parts: [{ text: 'Hello' }] }]);
    expect(sent.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: { type: 'object' } });
  });

  it('leaves out what the model was thinking', async () => {
    const request = async () =>
      reply(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Hmm', thought: true }, { text: '{"a":' }, { text: '1}' }] } }] });
    expect(await ask(createAi(config(), request))).toEqual({ a: 1 });
  });

  it.each([
    ['over its free limit', () => refused(429, 'RESOURCE_EXHAUSTED')],
    ['overloaded', () => refused(503, 'UNAVAILABLE')],
    ['retired', () => refused(404, 'NOT_FOUND')],
    ['not answering', () => Promise.reject(new TypeError('fetch failed'))],
    ['stopping halfway', () => wrote('{"answer": "Ye', { finishReason: 'MAX_TOKENS' })],
    ['refusing the topic', () => reply(200, { promptFeedback: { blockReason: 'SAFETY' } })],
    ['answering without JSON', () => wrote('Hello!')],
  ])('asks the next model when one is %s', async (_, failure) => {
    const request = vi.fn(async (url) => (url.includes('/first:') ? failure() : wrote({ answer: 'Second' })));
    expect(await ask(createAi(config(), request))).toEqual({ answer: 'Second' });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('says when every model is busy', async () => {
    const error = await ask(createAi(config(), async () => refused(429, 'RESOURCE_EXHAUSTED'))).catch((problem) => problem);
    expect(error).toBeInstanceOf(AiError);
    expect(error.busy).toBe(true);
  });

  it('does not try again with a wrong key, and never repeats the key', async () => {
    const request = vi.fn(async () => refused(403, 'PERMISSION_DENIED'));
    const error = await ask(createAi(config(), request)).catch((problem) => problem);
    expect(error.busy).toBe(false);
    expect(error.message).not.toContain('a-test-key');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('embeddings', () => {
  const vector = (value) => ({ values: Array(EMBEDDING_SIZE).fill(value) });

  it('returns one list of numbers for each text, in order', async () => {
    const request = vi.fn(async () => reply(200, { embeddings: [vector(1), vector(2)] }));
    const result = await createAi(config({ GEMINI_EMBEDDING_MODEL: 'meaning' }), request).embed(['a', 'b']);
    expect(result.map(([first]) => first)).toEqual([1, 2]);
    const [url, { body }] = request.mock.calls[0];
    expect(url).toMatch(/\/meaning:batchEmbedContents$/);
    expect(JSON.parse(body).requests[1]).toEqual({
      model: 'models/meaning',
      content: { parts: [{ text: 'b' }] },
      output_dimensionality: EMBEDDING_SIZE,
    });
  });

  it('refuses lists of the wrong length, which the database could not compare', async () => {
    const short = async () => reply(200, { embeddings: [{ values: [1, 2, 3] }] });
    await expect(createAi(config(), short).embed(['a'])).rejects.toBeInstanceOf(AiError);
    const fewer = async () => reply(200, { embeddings: [] });
    await expect(createAi(config(), fewer).embed(['a'])).rejects.toBeInstanceOf(AiError);
  });
});
